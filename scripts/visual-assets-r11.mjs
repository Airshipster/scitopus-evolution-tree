import fs from "node:fs";

import path from "node:path";

import { gunzipSync } from "node:zlib";

import { createHash } from "node:crypto";

const representatives = {
    Bacteria: "Desulfobacter postgatei",
    Eukaryota: "Parabodo caudatus",
    Viridiplantae: "Quercus robur",
    Fungi: "Boletus edulis",
    Chordata: "Danio rerio",
    Vertebrata: "Danio rerio",
    Gnathostomata: "Danio rerio",
    Euteleostomi: "Danio rerio",
    Osteichthyes: "Danio rerio",
    Actinopterygii: "Danio rerio",
    Sarcopterygii: "Latimeria chalumnae",
    Mollusca: "Bothropoma pilula",
    Primates: "Pan troglodytes",
    Simiiformes: "Pan troglodytes",
    Hominoidea: "Pan troglodytes",
    Hominidae: "Pan troglodytes",
    Catarrhini: "Pan troglodytes",
    Haplorhini: "Pan troglodytes"
};

const fragments = new Set([ "fossil-4946055.svg", "fossil-4127427.svg", "fossil-4126387.svg" ]);

const norm = s => String(s || "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");

function validIndexedAsset(a) {
    try {
        const u = new URL(a.file), m = u.pathname.match(/^\/images\/([0-9a-f-]{36})\/raster\/\d+x\d+\.png$/i);
        return u.protocol === "https:" && u.hostname === "images.phylopic.org" && !u.port && !u.username && !u.password && m?.[1].toLowerCase() === String(a.uuid || "").toLowerCase() && /^https:\/\/creativecommons\.org\/(?:publicdomain\/(?:zero|mark)\/1\.0|licenses\/by\/(?:3|4)\.0|licenses\/by-sa\/3\.0)\/?$/.test(a.license || "") && !!a.author && Number.isFinite(a.width) && a.width > 0 && Number.isFinite(a.height) && a.height > 0;
    } catch {
        return false;
    }
}

export class VisualAssets {
    constructor(root, trees, expanded = null) {
        this.root = root;
        this.trees = trees;
        this.expanded = expanded;
        this.cache = new Map;
        this.uniqueNameQuery = trees.db?.prepare("SELECT id FROM taxa WHERE name=? COLLATE NOCASE LIMIT 2");
    }
    bind(catalog) {
        this.catalog = catalog;
        this.cache.clear();
        this.statusCache = new Map;
        this.byName = new Map;
        this.byFile = new Map;
        this.coreByScience = new Map;
        for (const n of catalog.nodes) {
            const key = norm(n.scientific);
            if (key) {
                if (!this.coreByScience.has(key)) this.coreByScience.set(key, n); else if (this.coreByScience.get(key)?.id !== n.id) this.coreByScience.set(key, null);
            }
        }
        this.loadPhyloPic();
        for (const n of catalog.nodes) {
            if (!n.image) continue;
            const a = this.byFile.get(n.image.file) || this.normalise(n.image);
            this.byFile.set(a.file, a);
            if (!this.byName.has(norm(a.name)) || this.byName.get(norm(a.name)).partial && !a.partial) this.byName.set(norm(a.name), a);
        }
    }
    loadPhyloPic() {
        if (this.phylopicLoaded) return;
        this.phylopicLoaded = true;
        this.phylopic = null;
        this.featuredSubjects = new Map;
        this.featuredTargets = new Map;
        const file = path.join(this.root, "data/phylopic-index-r28.json.gz");
        if (fs.existsSync(file)) {
            const data = JSON.parse(gunzipSync(fs.readFileSync(file)).toString("utf8"));
            if (data.schema !== 1 || !Array.isArray(data.assets) || !data.exact || !data.representatives || data.assets.some(a => !validIndexedAsset(a))) throw Error("Invalid PhyloPic index");
            const manifest = path.join(this.root, "work/full-tree/index-manifest.json"), hash = createHash("sha256").update(fs.readFileSync(manifest)).digest("hex");
            if (data.taxonomyManifestSha256 !== hash) throw Error("PhyloPic index does not match this taxonomy snapshot");
            this.phylopic = data;
        }
        const featured = path.join(this.root, "data/phylopic-featured-r28.json");
        if (fs.existsSync(featured)) for (const a of JSON.parse(fs.readFileSync(featured, "utf8")).records || []) {
            const f = path.resolve(this.root, "public", "." + a.file);
            if (!f.startsWith(path.join(this.root, "public") + path.sep) || !fs.existsSync(f)) throw Error("Missing featured silhouette " + a.file);
            if (createHash("sha256").update(fs.readFileSync(f)).digest("hex") !== a.sha256) throw Error("Featured silhouette checksum mismatch");
            const asset = {
                ...a,
                file: a.file + "?v=" + a.sha256.slice(0, 12),
                status: "living"
            };
            this.featuredSubjects.set(a.ott, asset);
            for (const t of a.targets || []) this.featuredTargets.set(t.ott, {
                asset: asset,
                scientific: t.scientific
            });
        }
    }
    metadata() {
        return this.phylopic ? {
            build: this.phylopic.build,
            totalImages: this.phylopic.sourceTotal,
            ...this.phylopic.stats
        } : null;
    }
    belongsOtt(subject, n, allowRaw = false) {
        const target = this.targetId(n);
        if (!subject || !target) return false;
        let id = subject, guard = 0, found = false;
        const seen = new Set;
        while (id && !seen.has(id) && guard++ < 160) {
            if (id === target) {
                found = true;
                break;
            }
            seen.add(id);
            id = this.trees.parent.get(id)?.parent;
        }
        if (!found) return false;
        if (!this.expanded) return true;
        const a = this.expanded.validCode("ott" + subject), b = this.expanded.validCode(n.id) || this.expanded.validCode("ott" + target);
        return a && b ? this.expanded.within(a, b) : allowRaw;
    }
    indexedAsset(n) {
        const target = this.targetId(n);
        let a = target ? this.featuredSubjects.get(target) : null, kind = "exact";
        if (a && norm(a.name) !== norm(n.scientific)) a = null;
        if (!a && target) {
            const featured = this.featuredTargets.get(target), human = featured?.asset.ott === 5341349 && norm(featured.asset.name) === "homo sapiens sapiens" && featured.asset.livingSource === "https://www.nhm.ac.uk/discover/modern-humans-homo-sapiens-when-where-how-did-we-evolve.html" && [ "homo", "homo sapiens" ].includes(norm(n.scientific));
            if (featured && !featured.asset.partial && !featured.asset.groupOnly && !n.extinct && norm(featured.scientific) === norm(n.scientific) && this.belongsOtt(featured.asset.ott, n, true) && (human || this.representativeAllowed(featured.asset.name, n))) {
                a = featured.asset;
                kind = "representative";
            }
        }
        if (!a && target && this.phylopic) {
            for (const i of this.phylopic.exact[String(target)] || []) {
                const candidate = this.phylopic.assets[i];
                if (candidate && candidate.ott === target && norm(candidate.name) === norm(n.scientific)) {
                    a = candidate;
                    kind = "exact";
                    break;
                }
            }
        }
        if (!a && this.phylopic) {
            const match = String(n.pbdbId || n.id || "").match(/^(?:txn:|pbdb)(\d+)$/i);
            if (match) for (const i of this.phylopic.exactPbdb?.["pbdb" + match[1]] || []) {
                const candidate = this.phylopic.assets[i];
                if (candidate && norm(candidate.name) === norm(n.scientific)) {
                    a = candidate;
                    kind = "exact";
                    break;
                }
            }
        }
        if (!a && target && this.phylopic && !isSpecific(n)) {
            const candidates = this.phylopic.representatives[String(target)]?.[n.extinct ? "extinct" : "living"] || [];
            for (const i of candidates) {
                const candidate = this.phylopic.assets[i];
                if (candidate && !candidate.partial && !candidate.groupOnly && this.belongsOtt(candidate.ott, n) && this.representativeAllowed(candidate.name, n)) {
                    a = candidate;
                    kind = "representative";
                    break;
                }
            }
        }
        if (!a) return null;
        const displayName = a.displayName || this.coreByScience.get(norm(a.name))?.name || a.name;
        let file = a.file;
        if (file.startsWith("https://images.phylopic.org/")) {
            const u = new URL(file);
            u.searchParams.set("v", String(this.phylopic.build));
            u.searchParams.set("render", "1");
            file = u.href;
        }
        const aliasNote = a.sourceName && norm(a.sourceName) !== norm(a.name) ? " В PhyloPic используется название «" + a.sourceName + "»." : "";
        const partLabel = {
            fruit: "Плод",
            leaf: "Лист",
            branch: "Ветка"
        }[a.part];
        return {
            ...a,
            file: file,
            symbol: false,
            assetKind: kind,
            representative: kind === "representative",
            representativeVerified: kind === "representative",
            representativeIsFossil: a.status === "extinct",
            representedGroup: n.name,
            representativeFor: kind === "representative" ? n.id : undefined,
            displayName: displayName,
            caption: (kind === "exact" ? (a.partial ? partLabel ? partLabel + " (часть организма): " : "Частичное изображение: " : a.groupOnly ? "Силуэт группы: " : "Силуэт: ") + (n.name || displayName) + "." + (a.groupOnly ? " Вид на изображении в источнике не указан." : "") : (a.status === "extinct" ? "Ископаемый представитель" : "Представитель") + " группы «" + n.name + "»: " + displayName + ". Это изображение представителя группы, а не её общего предка.") + aliasNote
        };
    }
    normalise(a) {
        const file = path.resolve(this.root, "public", "." + a.file);
        if (!file.startsWith(path.join(this.root, "public") + path.sep) || !fs.existsSync(file)) throw Error("Missing public asset " + a.file);
        const svg = fs.readFileSync(file, "utf8"), vb = svg.match(/viewBox\s*=\s*["']([^"']+)/i)?.[1]?.trim().split(/[ ,]+/).map(Number);
        return {
            ...a,
            ...vb?.length === 4 && vb[2] > 0 && vb[3] > 0 ? {
                width: vb[2],
                height: vb[3]
            } : {},
            partial: fragments.has(path.basename(a.file))
        };
    }
    targetId(n) {
        return n.ott || this.trees.coreOtt.get(n.id) || null;
    }
    uniqueByName(name) {
        if (!name || !this.uniqueNameQuery) return null;
        const rows = this.uniqueNameQuery.all(name);
        return rows.length === 1 ? rows[0].id : null;
    }
    sourceNode(science) {
        const short = String(science).split(" ").slice(0, 2).join(" ");
        return this.coreByScience.get(norm(science)) || this.coreByScience.get(norm(short)) || {
            id: "source:" + science,
            scientific: science,
            ott: this.uniqueByName(science) || this.uniqueByName(short)
        };
    }
    representativeStatus(science) {
        const key = norm(science);
        if (this.statusCache.has(key)) return this.statusCache.get(key);
        const id = this.uniqueByName(science), raw = this.coreByScience.get(key) || (id ? this.trees.taxon("ott" + id) : null), node = raw && this.expanded ? this.expanded.reviewNode(raw) : raw;
        const status = !node ? "unknown" : node.extinct === true ? "extinct" : node.extinct === false && node.statusUnknown === false && !node.statusProvisional ? "living" : "unknown";
        this.statusCache.set(key, status);
        return status;
    }
    representativeAllowed(science, target) {
        const status = this.representativeStatus(science);
        return target.extinct ? status === "extinct" : status === "living";
    }
    sameTaxon(a, n) {
        const source = this.targetId(this.sourceNode(a.name)), target = this.targetId(n);
        if (source && target) return source === target;
        const core = this.trees.coreMap.get(n.id);
        return !!(core && norm(core.scientific) === norm(a.name) && core.image?.file === a.file);
    }
    belongs(science, n) {
        const short = String(science).split(" ").slice(0, 2).join(" "), core = this.coreByScience.get(norm(science)) || this.coreByScience.get(norm(short)), targetId = this.targetId(n);
        if (core) {
            let p = core, seen = new Set;
            while (p && !seen.has(p.id)) {
                if (p.id === n.id || targetId && this.targetId(p) === targetId) return true;
                seen.add(p.id);
                p = this.trees.coreMap.get(p.parent);
            }
        }
        const target = n.ott || this.trees.coreOtt.get(n.id) || this.uniqueByName(n.scientific);
        let id = this.uniqueByName(science) || this.uniqueByName(short);
        const seen = new Set;
        while (id && !seen.has(id)) {
            if (id === target) return true;
            seen.add(id);
            id = this.trees.parent.get(id)?.parent;
        }
        return false;
    }
    get(n) {
        if (!n || n.hidden) return null;
        const key = [ n.id, n.scientific, n.name, n.ott, n.rank, n.extinct, n.statusUnknown, n.statusProvisional ].join("|");
        if (this.cache.has(key)) return this.cache.get(key);
        const indexed = this.indexedAsset(n);
        if (indexed) {
            this.cache.set(key, indexed);
            if (this.cache.size > 12e3) this.cache.delete(this.cache.keys().next().value);
            return indexed;
        }
        let a, kind;
        const preferred = representatives[n.scientific], candidate = preferred && this.byName.get(norm(preferred));
        if (candidate && !candidate.partial && !candidate.groupOnly && this.belongs(candidate.name, n) && this.representativeAllowed(candidate.name, n)) {
            a = candidate;
            kind = "representative";
        }
        if (!a && n.image) {
            const source = this.byFile.get(n.image.file);
            if (source) {
                const exact = norm(source.name) === norm(n.scientific) && this.sameTaxon(source, n);
                if (exact) {
                    a = source;
                    kind = "exact";
                } else if (!source.partial && !source.groupOnly && !isSpecific(n) && this.belongs(source.name, n) && this.representativeAllowed(source.name, n)) {
                    a = source;
                    kind = "representative";
                }
            }
        }
        if (!a) {
            const own = this.byName.get(norm(n.scientific));
            if (own && this.sameTaxon(own, n)) {
                a = own;
                kind = "exact";
            }
        }
        const representativeStatus = a && kind !== "exact" ? this.representativeStatus(a.name) : null, representativeIsFossil = representativeStatus === "extinct", representativeVerified = kind === "representative" && this.belongs(a.name, n);
        const result = a ? {
            ...a,
            symbol: false,
            assetKind: kind,
            representative: kind !== "exact",
            representativeVerified: representativeVerified,
            representativeIsFossil: representativeIsFossil,
            representedGroup: n.name,
            representativeFor: kind === "representative" ? n.id : undefined,
            displayName: this.coreByScience.get(norm(a.name))?.name || a.name,
            caption: kind === "exact" ? (a.partial ? "Частичное изображение" : "Силуэт") + (n.extinct ? " реконструкции" : "") + ": " + n.name + "." : (representativeIsFossil ? "Ископаемый " : "") + "силуэт представителя группы «" + n.name + "»: " + (this.coreByScience.get(norm(a.name))?.name || a.name) + ". Он не означает, что именно этот таксон дожил до наших дней."
        } : null;
        if (result?.partial && result.assetKind !== "exact") result.caption = "Частичное изображение: " + result.caption;
        this.cache.set(key, result);
        if (this.cache.size > 12e3) this.cache.delete(this.cache.keys().next().value);
        return result;
    }
}

function isSpecific(n) {
    return [ "species", "subspecies", "variety", "varietas", "forma", "form" ].includes(n.rank) || /^[A-Z][a-z]+\s+[a-z]/.test(n.scientific || "");
}