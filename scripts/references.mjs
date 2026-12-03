import { allowsNamedMatch, taxonEvidenceText } from "./video-context-r16.mjs";

import { localizeBatch } from "./wiki-localizer.mjs";

import fs from "node:fs";

import path from "node:path";

const normal = s => String(s || "").normalize("NFKD").replace(/([A-Za-z])[\u0300-\u036f]+/g, "$1").normalize("NFC").toLowerCase().replaceAll("ё", "е");

const primary = n => normal(n.scientific || "");

class RevisionMap extends Map {
    constructor(entries = []) {
        super();
        this.version = 0;
        for (const [key, value] of entries) Map.prototype.set.call(this, key, value);
    }
    set(key, value) {
        if (!this.has(key) || this.get(key) !== value) this.version++;
        return super.set(key, value);
    }
    delete(key) {
        const deleted = super.delete(key);
        if (deleted) this.version++;
        return deleted;
    }
    clear() {
        if (this.size) this.version++;
        super.clear();
    }
}

async function wiki(params) {
    const url = new URL("https://ru.wikipedia.org/w/api.php");
    for (const [k, v] of Object.entries({
        action: "query",
        format: "json",
        formatversion: "2",
        ...params
    })) url.searchParams.set(k, v);
    const r = await fetch(url, {
        signal: AbortSignal.timeout(9e3),
        headers: {
            "User-Agent": "SciTopusEvolutionAtlas/0.2 (local educational references)"
        }
    });
    if (!r.ok) throw Error("Wikipedia " + r.status);
    return r.json();
}

export class References {
    constructor(root) {
        this.file = process.env.REFERENCE_CACHE_FILE || path.join(root, "work/reference-cache.json");
        this.cache = new RevisionMap;
        this.pending = new Map;
        this.searchCache = new Map;
        try {
            this.cache = new RevisionMap(Object.entries(JSON.parse(fs.readFileSync(this.file, "utf8"))));
        } catch {}
    }
    remember(node, page) {
        if (!page?.fullurl?.startsWith("https://ru.wikipedia.org/")) return node;
        const value = {
            name: node.summary && /[А-Яа-я]/.test(node.name) ? node.name : page.title.replace(/\s*\([^)]*\)\s*$/, ""),
            scientific: node.scientific,
            wiki: page.fullurl,
            summary: page.extract?.replace(/\([^)]{0,160}\)/g, "").replace(/\s+/g, " ").trim().slice(0, 800) || "",
            referenceReady: true,
            referenceFetchedAt: (new Date).toISOString()
        };
        this.cache.set(node.id, value);
        if (this.cache.size > 2e4) this.cache.delete(this.cache.keys().next().value);
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
            try {
                fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.cache)));
            } catch {}
        }, 300);
        return {
            ...node,
            ...value
        };
    }
    cached(node) {
        const ref = this.cache.get(node.id), reviewed = node.confirmedExtantFromMDD || node.statusEvidenceReviewed;
        return {
            ...node,
            ...ref,
            ...reviewed ? {
                statusUnknown: node.statusUnknown
            } : {},
            extinct: node.confirmedExtantFromMDD ? false : node.statusEvidenceReviewed ? !!node.extinct : node.extinct || !!ref?.referenceExtinct
        };
    }
    async enrichMany(nodes) {
        const fresh = nodes.filter(n => !this.pending.has(n.id) && !this.cache.has(n.id));
        if (fresh.length) {
            const task = localizeBatch(fresh, this.cache).then(() => {
                fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.cache)));
            }).catch(() => {}).finally(() => {
                for (const n of fresh) this.pending.delete(n.id);
            });
            for (const n of fresh) this.pending.set(n.id, task);
        }
        const jobs = [ ...new Set(nodes.map(n => this.pending.get(n.id)).filter(Boolean)) ];
        if (jobs.length) {
            let timer;
            await Promise.race([ Promise.all(jobs), new Promise(resolve => {
                timer = setTimeout(resolve, 12e3);
            }) ]);
            clearTimeout(timer);
        }
        return nodes.map(n => ({
            ...this.cached(n),
            referencePending: this.pending.has(n.id)
        }));
    }
    async enrich(node) {
        return (await this.enrichMany([ node ]))[0];
    }
    async search(query, tree) {
        if (!/[А-Яа-яЁё]/.test(query) || query.length < 3) return [];
        if (this.searchCache.has(query)) return this.searchCache.get(query);
        try {
            const j = await wiki({
                generator: "search",
                gsrsearch: query,
                gsrnamespace: "0",
                gsrlimit: "5",
                prop: "pageprops|extracts|info",
                ppprop: "wikibase_item",
                exintro: "1",
                explaintext: "1",
                exsentences: "2",
                inprop: "url"
            }), pages = j.query?.pages || [], ids = pages.map(p => p.pageprops?.wikibase_item).filter(Boolean);
            if (!ids.length) return [];
            const q = new URLSearchParams({
                action: "wbgetentities",
                format: "json",
                ids: ids.join("|"),
                props: "claims"
            }), r = await fetch("https://www.wikidata.org/w/api.php?" + q, {
                signal: AbortSignal.timeout(9e3),
                headers: {
                    "User-Agent": "SciTopusEvolutionAtlas/0.2"
                }
            }), w = await r.json(), nodes = [];
            for (const page of pages) {
                const entity = w.entities?.[page.pageprops?.wikibase_item], science = entity?.claims?.P225?.find(c => c.mainsnak?.datavalue?.value)?.mainsnak.datavalue.value;
                if (typeof science !== "string") continue;
                let n = tree.core.nodes.find(n => normal(n.scientific) === normal(science));
                if (!n) {
                    const ncbi = entity?.claims?.P685?.find(c => c.mainsnak?.datavalue?.value)?.mainsnak.datavalue.value, o = (ncbi ? tree.db.prepare("SELECT id FROM taxa WHERE ncbi=? LIMIT 1").get(Number(ncbi))?.id : null) || tree.byName.get(science)?.id;
                    if (o) n = tree.taxon("ott" + o);
                }
                if (n) nodes.push(this.remember(n, page));
            }
            if (this.searchCache.size > 100) this.searchCache.clear();
            this.searchCache.set(query, nodes);
            return nodes;
        } catch {
            return [];
        }
    }
}

export function matchesNamedTaxon(video, node) {
    if (!video || !allowsNamedMatch(video, node)) return false;
    const title = normal(taxonEvidenceText(video.title, node.id, node, video)), science = primary(node);
    if (science.length === 3 && new RegExp("(?<![\\p{L}])" + science + "\\s+(?:[a-z]{3,}|[a-z]\\.(?=\\s+[a-z]{3,}))(?![\\p{L}])", "u").test(title)) return true;
    if (science.length >= 4 && new RegExp("(?<![\\p{L}])" + science.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}])", "u").test(title)) return true;
    const name = normal(node.name).replace(/\([^)]*\)/g, "").trim();
    if (!/[а-я]/.test(name)) return false;
    if (science === "panthera leo") {
        if (/лев\s+(толсто|гумил|ландау|яши|никола|владими)|серге(?:й|я|ю|ем)\s+лев(?:а|у|ом|е)?|(?:пещерн|сумчат|морск|американск)[а-я]*\s+(?:лев|льв[а-я]*)|(?:город|во?|из|под|за)\s+львов[а-я]*|львовск[а-я]*|львиная доля/.test(title)) return false;
        return /(?<!\p{L})(?:лев|льв(?:ы|ов|ам|ами|ах|а|у|е|ом|енок|енка|енку|енком|ята|ят)|львиц(?:а|ы|е|у|ей|ам|ами|ах)?)(?!\p{L})/u.test(title);
    }
    if (/танк|бронетехник|шредингер|кот в мешке/.test(title) && /тигр|кош|кот/.test(name)) return false;
    const words = name.split(/[\s-]+/).filter(w => w.length >= 2 && ![ "на", "по", "из", "до", "за", "от", "об", "со", "не" ].includes(w)), positions = [];
    if (!words.length) return false;
    for (const word of words) {
        const safe = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        let form;
        if (word === "лев") form = "(?:лев|льв(?:ы|ов|ам|ами|ах|а|у|е|ом))"; else if (/(?:ая|яя|ый|ий|ой|ое|ее|ые|ие)$/.test(word)) form = safe(word.slice(0, -2)) + "[а-я]*"; else if (/ии$/.test(word)) form = safe(word.slice(0, -1)) + "(?:а|ы|и|е|у|ой|ою|ам|ами|ах|ей|ов|ев|ом|ь|ью|я|ю|ем|ями|ях|й)?"; else if (/[аыи]$/.test(word)) form = safe(word.slice(0, -1)) + "(?:а|ы|и|е|у|ой|ою|ам|ами|ах|ей|ов|ев|ом|ь|ью|я|ю|ем|ями|ях)?"; else if (/я$/.test(word)) form = safe(word.slice(0, -1)) + "(?:я|и|е|ю|ей|ям|ями|ях|ь)?"; else if (/ь$/.test(word)) form = safe(word.slice(0, -1)) + "(?:ь|и|ей|ью|ям|ями|ях|я|ю|ем)?"; else if (/ей$/.test(word)) form = safe(word.slice(0, -2)) + "(?:ей|ья|ьи|ью|ьев|ьям|ьями|ьях|е)"; else form = safe(word) + "(?:а|у|е|ом|ы|и|ов|ев|ам|ами|ах)?";
        const regex = new RegExp("(?<![\\p{L}])" + form + "(?![\\p{L}])", "u"), m = title.match(regex);
        if (!m) return false;
        positions.push(m.index);
    }
    return Math.max(...positions) - Math.min(...positions) < 110;
}