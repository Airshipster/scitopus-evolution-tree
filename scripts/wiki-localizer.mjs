const norm = s => String(s || "").normalize("NFKC").toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ").trim();

const cyr = s => /[А-Яа-яЁё]/.test(s || "");

const titleOf = url => {
    try {
        const u = new URL(url);
        return u.hostname === "ru.wikipedia.org" && u.pathname.startsWith("/wiki/") ? decodeURIComponent(u.pathname.slice(6)).replaceAll("_", " ") : null;
    } catch {
        return null;
    }
};

const nextRequest = new Map, pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function api(host, params) {
    const url = new URL("https://" + host + "/w/api.php");
    for (const [k, v] of Object.entries({
        format: "json",
        formatversion: "2",
        maxlag: "10",
        ...params
    })) url.searchParams.set(k, v);
    for (let attempt = 0; attempt < 3; attempt++) {
        const slot = Math.max(Date.now(), nextRequest.get(host) || 0);
        nextRequest.set(host, slot + 2400);
        await pause(Math.max(0, slot - Date.now()));
        const r = await fetch(url, {
            signal: AbortSignal.timeout(25e3),
            headers: {
                "User-Agent": "SciTopusEvolutionAtlas/0.3 (https://scitopus.com/; taxonomy references)"
            }
        });
        if (r.status === 429) {
            const retry = Math.max(60, Number(r.headers.get("retry-after")) || 0);
            nextRequest.set(host, Date.now() + retry * 1e3);
            if (attempt < 2) continue;
            throw Error(host + " 429; retry after " + retry + " seconds");
        }
        if (!r.ok) throw Error(host + " " + r.status);
        const j = await r.json();
        if (j.error) {
            if (j.error.code === "maxlag" && attempt < 2) {
                await pause(12e3);
                continue;
            }
            throw Error(j.error.info);
        }
        return j;
    }
    throw Error(host + " unavailable");
}

async function pages(lang, titles) {
    const unique = [ ...new Set(titles.filter(s => s && s !== "undefined").map(s => String(s).replaceAll("|", " "))) ], result = new Map;
    for (let i = 0; i < unique.length; i += 45) {
        const chunk = unique.slice(i, i + 45), j = await api(lang + ".wikipedia.org", {
            action: "query",
            titles: chunk.join("|"),
            redirects: "1",
            prop: "info|extracts|pageprops|langlinks",
            inprop: "url",
            exintro: "1",
            explaintext: "1",
            exsentences: "2",
            lllang: "ru",
            lllimit: "max"
        }), byTitle = new Map((j.query?.pages || []).filter(p => !p.missing).map(p => [ p.title, p ])), aliases = new Map([ ...j.query?.normalized || [], ...j.query?.redirects || [] ].map(p => [ p.from, p.to ]));
        for (const original of chunk) {
            let title = original, seen = new Set;
            while (aliases.has(title) && !seen.has(title)) {
                seen.add(title);
                title = aliases.get(title);
            }
            const p = byTitle.get(title);
            if (p) result.set(original, p);
        }
    }
    return result;
}

async function entities(ids) {
    const result = {};
    const unique = [ ...new Set(ids.filter(Boolean)) ];
    for (let i = 0; i < unique.length; i += 45) {
        const j = await api("www.wikidata.org", {
            action: "wbgetentities",
            ids: unique.slice(i, i + 45).join("|"),
            props: "labels|claims",
            languages: "ru"
        });
        Object.assign(result, j.entities || {});
    }
    return result;
}

function biological(page, node, entity) {
    if (!page || page.pageprops?.disambiguation !== undefined) return false;
    const scientific = norm(node.scientific), names = (entity?.claims?.P225 || []).map(c => norm(c.mainsnak?.datavalue?.value));
    if (names.includes(scientific)) return true;
    const text = norm(page.extract);
    if (scientific.length < 4 || !text.includes(scientific)) return false;
    if (node.rank === "genus" && !/(?<!\p{L})(?:род|genus)(?!\p{L})/u.test(text)) return false;
    return /вид|род|семейств|отряд|царств|клада|таксон|групп|тип\s|species|genus|family|order|phylum|clade|taxon|dinosaur|mammal|fung|plant|alga|bacter|archae/.test(text);
}

const summary = p => (p?.extract || "").replace(/\s+/g, " ").trim().slice(0, 900);

export function russianLead(text) {
    const first = String(text || "").split(/[—–]/)[0].replace(/\([^)]*\)/g, "").replace(/\u0301/g, "").split(/,\s*(?:или|также)/)[0].trim();
    return /^[А-Яа-яЁё][А-Яа-яЁё -]{2,80}$/.test(first) ? first : null;
}

export async function localizeBatch(nodes, cache) {
    const pending = nodes.filter(n => {
        const a = cache.get(n.id);
        return !(a && norm(a.scientific) === norm(n.scientific) && (a.referenceVersion === 3 || a.wiki?.startsWith("https://ru.wikipedia.org/wiki/") && cyr(a.name)));
    });
    if (!pending.length) return nodes.map(n => ({
        ...n,
        ...cache.get(n.id)
    }));
    const ru = await pages("ru", pending.flatMap(n => [ n.scientific, titleOf(n.wiki) ]));
    const missing = pending.filter(n => !ru.get(n.scientific) && !ru.get(titleOf(n.wiki))), en = await pages("en", missing.map(n => n.scientific));
    const qids = [ ...ru.values(), ...en.values() ].map(p => p.pageprops?.wikibase_item), data = await entities(qids);
    const requestedRU = [];
    for (const p of en.values()) {
        const ll = p.langlinks?.find(l => l.lang === "ru");
        if (ll) requestedRU.push(ll.title || ll["*"]);
    }
    const translated = await pages("ru", requestedRU);
    for (const n of pending) {
        let p = ru.get(n.scientific) || ru.get(titleOf(n.wiki)), language = "ru", entity = data[p?.pageprops?.wikibase_item];
        if (p && !biological(p, n, entity)) p = null;
        if (!p) {
            const e = en.get(n.scientific), ed = data[e?.pageprops?.wikibase_item];
            if (biological(e, n, ed)) {
                const ll = e.langlinks?.find(l => l.lang === "ru"), rp = ll && translated.get(ll.title || ll["*"]);
                p = rp || e;
                language = rp ? "ru" : "en";
                entity = ed;
            }
        }
        const label = entity?.labels?.ru?.value;
        let name = n.name;
        if (!cyr(name)) {
            if (language === "ru" && p && cyr(p.title)) name = p.title.replace(/\s*\([^)]*\)\s*$/, ""); else if (language === "ru" && p && russianLead(p.extract)) name = russianLead(p.extract); else if (cyr(label)) name = label;
        }
        if (cyr(name)) name = name.charAt(0).toLocaleUpperCase("ru-RU") + name.slice(1);
        const intro = summary(p).slice(0, 230), referenceExtinct = /(?:вымерш[а-яё]*\s+(?:[а-яё-]+\s+){0,3}(?:род|вид|семейств|отряд)|(?:род|вид|семейство|отряд)\s+вымерш|(?:is|was|are)\s+(?:an?\s+)?extinct\s+(?:[a-z-]+\s+){0,3}(?:genus|species|family|order))/.test(intro.toLowerCase());
        const value = {
            name: name,
            scientific: n.scientific,
            wiki: p?.fullurl || "https://ru.wikipedia.org/w/index.php?search=" + encodeURIComponent(n.scientific),
            wikiLanguage: p ? language : "ru-search",
            summary: language === "ru" && p ? summary(p) : n.summary || "",
            referenceExtinct: referenceExtinct,
            referenceReady: true,
            referenceVersion: 3,
            referenceFetchedAt: (new Date).toISOString()
        };
        cache.set(n.id, value);
    }
    return nodes.map(n => ({
        ...n,
        ...cache.get(n.id)
    }));
}