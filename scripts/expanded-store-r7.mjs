import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

import { ExpandedStore as BaseStore } from "./expanded-store-r6.mjs";

import { buildTopicIndex } from "./ranking.mjs";

import { balancedOverview } from "./overview-selection-r13.mjs";

const ints = f => {
    const b = fs.readFileSync(f);
    return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};

export class ExpandedStore extends BaseStore {
    validateInputs(m) {
        const hash = f => createHash("sha256").update(fs.readFileSync(path.join(this.root, f))).digest("hex");
        if (m.inputHash !== hash("work/catalog.json") + hash("work/taxon-corrections-r4.json") + hash("work/full-tree/index-manifest.json")) throw Error("Full index needs a rebuild after source change");
        if (m.taxonomyInputHash !== hash("work/full-expanded-r6/manifest.json") + hash("work/catalog.json") + hash("work/taxon-corrections-r4.json")) throw Error("Taxonomic index needs a rebuild");
        if (m.paleoInputHash !== [ "work/pbdb-dinosauria.json", "work/pbdb-hominoidea.json" ].map(hash).join(":")) throw Error("Fossil index source mismatch");
    }
    load() {
        if (this.meta) return;
        const dir = path.join(this.root, this.indexDirectory || "work/full-expanded-r7"), m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"))), hash = f => createHash("sha256").update(fs.readFileSync(path.join(this.root, f))).digest("hex");
        this.validateInputs(m);
        this.meta = m;
        for (const k of [ "parents", "starts", "ends", "rows" ]) this[k] = ints(path.join(dir, k + ".bin"));
        this.supp = ints(path.join(dir, "supp-ott.bin"));
        this.videoViews = new Map;
        this.discoveredMatches = new Set;
        const bindingFile = path.join(this.root, "work/video-bindings-r7.json");
        if (fs.existsSync(bindingFile)) {
            const bindings = JSON.parse(fs.readFileSync(bindingFile));
            if (bindings.catalogHash === hash("work/catalog.json")) this.bindings = bindings.records;
        }
    }
    coverageCodes(codes) {
        const named = [ ...new Set(codes) ].filter(c => this.rows[this.starts[c]] === c), positions = named.map(c => this.starts[c]).sort((a, b) => a - b), lower = value => {
            let a = 0, b = positions.length;
            while (a < b) {
                const m = a + b >>> 1;
                if (positions[m] < value) a = m + 1; else b = m;
            }
            return a;
        }, out = new Map;
        for (const c of codes) {
            const total = this.ends[c] - this.starts[c], shown = lower(this.ends[c]) - lower(this.starts[c]), remaining = Math.max(0, total - shown);
            out.set(c, {
                indexStart: this.starts[c],
                indexEnd: this.ends[c],
                descendantTotal: Math.max(0, total - 1),
                overviewRemaining: remaining,
                overviewHasMore: remaining > 0
            });
        }
        return out;
    }
    coverage(ids) {
        this.load();
        const pairs = ids.map(id => [ id, this.validCode(id) ]).filter(([, c]) => c), values = this.coverageCodes(pairs.map(([, c]) => c));
        return Object.fromEntries(pairs.map(([id, c]) => [ id, values.get(c) ]));
    }
    metadata() {
        this.load();
        return {
            namedRecords: this.meta.namedRows,
            source: this.meta.source,
            revision: 7
        };
    }
    childrenCodes(code) {
        const result = [];
        let row = this.starts[code] + Number(this.rows[this.starts[code]] === code), end = this.ends[code];
        while (row < end) {
            let c = this.rows[row], guard = 0;
            while (this.parents[c] !== code && this.parents[c] && guard++ < 160) c = this.parents[c];
            if (!c || this.parents[c] !== code) break;
            result.push(c);
            row = Math.max(row + 1, this.ends[c]);
        }
        return result;
    }
    batch(code, selected, {offset: offset = 0, start: start = this.starts[code], end: end = this.ends[code], total: total = end - start, nodesFor: nodesFor = null, ...extra} = {}) {
        const codes = new Set([ code ]);
        for (const selectedCode of selected) {
            if (!selectedCode || this.starts[selectedCode] < this.starts[code] || this.ends[selectedCode] > this.ends[code] || this.ends[selectedCode] <= this.starts[selectedCode]) throw Error("Record outside requested branch");
            let p = selectedCode, guard = 0, reached = false;
            while (p && guard++ < 160) {
                codes.add(p);
                if (p === code) {
                    reached = true;
                    break;
                }
                p = this.parents[p];
            }
            if (!reached) throw Error("Record ancestry does not reach requested branch");
        }
        const nodes = [];
        for (const c of codes) {
            const n = this.node(c);
            if (!n) continue;
            const parent = c === code ? 0 : this.parents[c], p = parent ? this.node(parent) : null;
            nodes.push({
                ...n,
                parent: p?.id || null,
                ...nodesFor?.(c, n)
            });
        }
        const root = this.node(code);
        return {
            scopeId: root.id,
            scopeCode: code,
            start: start,
            end: end,
            total: total,
            globalTotal: this.meta.namedRows,
            offset: offset,
            nextOffset: Math.min(total, offset + selected.length),
            nodes: nodes,
            source: this.meta.source,
            complete: true,
            ...extra
        };
    }
    validCode(id) {
        const c = this.code(id);
        return Number.isInteger(c) && c > 0 && c <= this.meta.maxCode && this.ends[c] > this.starts[c] ? c : 0;
    }
    lineage(id) {
        const code = this.validCode(id), root = this.validCode("life");
        if (!code) return null;
        const codes = [], seen = new Set;
        let p = code;
        while (p && !seen.has(p)) {
            seen.add(p);
            codes.push(p);
            if (p === root) break;
            p = this.parents[p];
        }
        if (codes.at(-1) !== root) return null;
        const nodes = codes.reverse().map(c => ({
            ...this.node(c),
            children: []
        }));
        for (let i = 0; i < nodes.length; i++) nodes[i].parent = i ? nodes[i - 1].id : null;
        return {
            scopeId: nodes.at(-1).id,
            rootId: nodes[0].id,
            complete: true,
            source: this.meta.source,
            nodes: nodes
        };
    }
    overview(id, {limit: limit = 600, section: section = "", videosOnly: videosOnly = false} = {}) {
        const code = this.validCode(id);
        if (!code) return null;
        if (videosOnly) {
            const v = this.videoView(section), rows = v.rows.filter(c => this.starts[c] >= this.starts[code] && this.starts[c] < this.ends[code]);
            return this.filteredBatch(code, rows, 0, Math.min(1200, limit), v, {
                overview: true
            });
        }
        this.overviewAnchors ??= Object.keys(this.meta.coreByCode).map(Number).filter(c => this.rows[this.starts[c]] === c).map(c => this.starts[c]).sort((a, b) => a - b);
        const lower = value => {
            let a = 0, b = this.overviewAnchors.length;
            while (a < b) {
                const m = a + b >>> 1;
                if (this.overviewAnchors[m] < value) a = m + 1; else b = m;
            }
            return a;
        };
        const {codes: chosen, named: named} = balancedOverview(code, {
            limit: limit,
            children: c => this.childrenCodes(c),
            isNamed: c => this.rows[this.starts[c]] === c,
            size: c => this.ends[c] - this.starts[c],
            preferred: c => lower(this.ends[c]) > lower(this.starts[c])
        });
        const complete = named === this.ends[code] - this.starts[code], coverage = this.coverageCodes(chosen);
        return this.batch(code, chosen, {
            overview: true,
            overviewComplete: complete,
            overviewShown: named,
            nodesFor: (c, n) => ({
                ...coverage.get(c),
                virtualComplete: complete
            })
        });
    }
    videoView(section = "") {
        this.load();
        const stamp = (this.references.cache.version ?? this.references.cache.size) + ":" + this.discoveredMatches.size, key = section + "|" + stamp;
        if (this.videoViews.has(key)) return this.videoViews.get(key);
        const catalog = this.trees.core, videos = catalog.videos.filter(v => !section || v.section === section), eligible = new Set(videos.map(v => v.id)), byVideo = new Map(videos.map(v => [ v.id, v ])), index = !section && catalog.topicIndex ? catalog.topicIndex : buildTopicIndex(videos, this.trees.coreMap), counts = new Map, keep = new Set;
        for (const n of catalog.nodes) {
            if (n.hidden) continue;
            const count = index.get(n.id)?.length || 0;
            if (count) {
                const c = this.validCode(n.id);
                if (c) counts.set(c, count);
            }
        }
        const extra = new Set([ ...this.references.cache.keys(), ...this.discoveredMatches ]);
        for (const id of extra) {
            if (this.trees.coreMap.has(id)) continue;
            const ref = this.references.cache.get(id), binding = this.bindings?.[id], signature = ref ? ref.scientific + "|" + ref.name : "";
            let count;
            if (binding && binding.signature === signature) count = binding.videos.filter(videoId => eligible.has(videoId) && this.titleMatches(byVideo.get(videoId), {
                ...ref,
                id: id
            })).length; else {
                const n = ref ? {
                    ...ref,
                    id: id
                } : this.cache.get(this.code(id));
                if (!n) continue;
                count = this.videoList(n, section).length;
            }
            if (!count) continue;
            const c = this.validCode(id);
            if (c) counts.set(c, count);
        }
        for (const c of counts.keys()) {
            let p = c, guard = 0;
            while (p && guard++ < 160) {
                keep.add(p);
                p = this.parents[p];
            }
        }
        const rows = [ ...keep ].filter(c => this.rows[this.starts[c]] === c).sort((a, b) => this.starts[a] - this.starts[b]);
        const result = {
            rows: rows,
            counts: counts,
            keep: keep
        };
        this.videoViews.set(section + "|" + (this.references.cache.version ?? this.references.cache.size) + ":" + this.discoveredMatches.size, result);
        if (this.videoViews.size > 8) this.videoViews.delete(this.videoViews.keys().next().value);
        return result;
    }
    titleMatches(video, n) {
        return this._matches(video, n);
    }
    node(code) {
        let n = super.node(code);
        const structural = this.trees.coreMap.get(this.meta.coreByCode[code]);
        if (n && !n.hidden && structural?.hidden) {
            const row = code <= this.meta.maxSynth ? this.trees.synById.get(code) : this.trees.byOtt.get(this.supp[code - this.meta.maxSynth - 1]);
            if (row?.name) {
                const ott = code <= this.meta.maxSynth ? row.ott : row.id, id = ott ? "ott" + ott : "s" + code, ref = this.references.cache.get(id);
                n = {
                    ...n,
                    id: id,
                    ott: ott,
                    rank: row.rank || "no rank",
                    name: ref?.name || row.name,
                    scientific: row.name,
                    image: null,
                    symbol: null,
                    videoCount: 0,
                    directVideoCount: 0,
                    authorCount: 0,
                    ...ref
                };
                const v = this.titleVideos(n);
                n.videoCount = v.count;
                n.directVideoCount = v.count;
                n.authorCount = v.authors;
                this.cache.set(code, n);
            }
        }
        if (n?.videoCount > 0 && !this.trees.coreMap.has(n.id)) this.discoveredMatches?.add(n.id);
        return n;
    }
    videoList(n, section = "") {
        this.titleVideos(n);
        const candidates = new Map;
        for (const name of [ n.name, n.scientific ]) for (const word of String(name || "").toLowerCase().replaceAll("ё", "е").match(/[\p{L}]{3,}/gu) || []) {
            const key = word.slice(0, /[а-я]/.test(word) ? 3 : 5);
            for (const v of this.videoWords.get(key) || []) if (!section || v.section === section) candidates.set(v.id, v);
        }
        return [ ...candidates.values() ].filter(v => this.titleMatches(v, n));
    }
    filteredBatch(code, rows, offset, limit, view, extra = {}) {
        const total = rows.length;
        offset = Math.max(0, Math.min(Math.max(0, total - 1), Math.floor(offset)));
        const selected = rows.slice(offset, offset + limit), rank = new Map(rows.map((c, i) => [ c, i ]));
        const lower = value => {
            let a = 0, b = rows.length;
            while (a < b) {
                const m = a + b >>> 1;
                if (this.starts[rows[m]] < value) a = m + 1; else b = m;
            }
            return a;
        };
        return this.batch(code, selected, {
            start: 0,
            end: total,
            total: total,
            offset: offset,
            videosOnly: true,
            matchedBranches: rows.filter(c => view.counts.has(c)).length,
            empty: !total,
            ...extra,
            nodesFor: (c, n) => ({
                virtualStart: lower(this.starts[c]),
                virtualEnd: lower(this.ends[c]),
                virtualRow: rank.get(c) ?? lower(this.starts[c]),
                videoCount: view.counts.get(c) || 0,
                videoConnector: !view.counts.has(c),
                overviewHasMore: false
            })
        });
    }
    window(id, offset = 0, limit = 120, {videosOnly: videosOnly = false, section: section = ""} = {}) {
        const code = this.validCode(id);
        if (!code) return null;
        limit = Math.min(180, Math.max(1, Math.floor(limit)));
        if (videosOnly) {
            const view = this.videoView(section), rows = view.rows.filter(c => this.starts[c] >= this.starts[code] && this.starts[c] < this.ends[code]);
            return this.filteredBatch(code, rows, offset, limit, view);
        }
        const start = this.starts[code], end = this.ends[code], total = end - start;
        offset = Math.max(0, Math.min(Math.max(0, total - 1), Math.floor(offset)));
        return this.batch(code, this.rows.subarray(start + offset, Math.min(end, start + offset + limit)), {
            offset: offset
        });
    }
}

import { matchesNamedTaxon } from "./references.mjs";

ExpandedStore.prototype._matches = matchesNamedTaxon;