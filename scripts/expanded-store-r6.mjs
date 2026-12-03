import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

import { matchesNamedTaxon } from "./references.mjs";

function ints(file) {
    const b = fs.readFileSync(file);
    return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}

export class ExpandedStore {
    constructor(root, trees, references) {
        this.root = root;
        this.trees = trees;
        this.references = references;
        this.cache = new Map;
    }
    titleVideos(n) {
        const catalog = this.trees.core;
        if (this.videoStamp !== catalog) {
            this.videoStamp = catalog;
            this.videoWords = new Map;
            for (const v of catalog.videos) {
                const words = new Set(String(v.title).toLowerCase().replaceAll("ё", "е").match(/[\p{L}]{3,}/gu) || []);
                for (const word of words) {
                    const key = word.slice(0, /[а-я]/.test(word) ? 3 : 5);
                    if (!this.videoWords.has(key)) this.videoWords.set(key, []);
                    this.videoWords.get(key).push(v);
                }
            }
        }
        const candidates = new Map;
        for (const name of [ n.name, n.scientific ]) for (const word of String(name || "").toLowerCase().replaceAll("ё", "е").match(/[\p{L}]{3,}/gu) || []) {
            const key = word.slice(0, /[а-я]/.test(word) ? 3 : 5);
            for (const v of this.videoWords.get(key) || []) candidates.set(v.id, v);
        }
        const videos = [ ...candidates.values() ].filter(v => matchesNamedTaxon(v, n));
        return {
            count: videos.length,
            authors: new Set(videos.map(v => v.channelId)).size
        };
    }
    load() {
        if (this.meta) return;
        const dir = path.join(this.root, "work/full-expanded-r6"), meta = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"))), hash = f => createHash("sha256").update(fs.readFileSync(path.join(this.root, f))).digest("hex");
        if (meta.inputHash !== hash("work/catalog.json") + hash("work/taxon-corrections-r4.json") + hash("work/full-tree/index-manifest.json")) throw Error("Expanded index needs a rebuild after a source change");
        if (meta.paleoInputHash && meta.paleoInputHash !== [ "work/pbdb-dinosauria.json", "work/pbdb-hominoidea.json" ].map(hash).join(":")) throw Error("Expanded fossil index needs a source refresh");
        this.meta = meta;
        for (const k of [ "parents", "starts", "ends", "rows" ]) this[k] = ints(path.join(dir, k + ".bin"));
        this.supp = ints(path.join(dir, "supp-ott.bin"));
    }
    code(id) {
        this.load();
        if (this.meta.coreCodes[id]) return this.meta.coreCodes[id];
        if (this.meta.paleoCodes?.[id]) return this.meta.paleoCodes[id];
        if (/^s\d+$/.test(id)) return Number(id.slice(1));
        if (/^ott\d+$/.test(id)) {
            const ott = Number(id.slice(3)), alias = this.trees.taxPolicy.aliases[ott];
            if (alias) return this.code(alias.id);
            const sid = this.trees.byOtt.get(ott)?.sid;
            if (sid) return sid;
            let a = 0, b = this.supp.length;
            while (a < b) {
                const m = a + b >>> 1;
                if (this.supp[m] < ott) a = m + 1; else b = m;
            }
            if (this.supp[a] === ott) return this.meta.maxSynth + a + 1;
        }
        return 0;
    }
    node(code) {
        if (this.cache.has(code)) return this.cache.get(code);
        let n;
        if (code <= this.meta.maxSynth) {
            const r = this.trees.synById.get(code);
            if (r) n = this.trees.decorate(r, "synthetic");
        } else if (code <= this.meta.maxSynth + this.supp.length) {
            const ott = this.supp[code - this.meta.maxSynth - 1], r = this.trees.byOtt.get(ott);
            if (r) n = this.trees.decorate(r, "taxonomy");
        } else if (this.meta.paleoByCode?.[code]) {
            const p = this.trees.paleoById.get(this.meta.paleoByCode[code]);
            if (p) n = this.trees.paleoNode(p, this.meta.paleoSourceOnly?.includes(code));
        } else {
            const id = this.meta.coreByCode[code];
            n = this.trees.coreMap.get(id);
            if (n) n = {
                ...n
            };
        }
        if (!n) return null;
        const core = this.trees.coreMap.get(this.meta.coreByCode[code]);
        if (core) n = {
            ...n,
            ...core
        };
        n = this.references.cached(n);
        if (!core && !n.hidden) {
            const videos = this.titleVideos(n);
            n = {
                ...n,
                videoCount: videos.count,
                directVideoCount: videos.count,
                authorCount: videos.authors
            };
        }
        n = {
            ...n,
            children: [],
            hidden: this.rows[this.starts[code]] !== code,
            virtualCode: code,
            virtualStart: this.starts[code],
            virtualEnd: this.ends[code],
            virtualRow: this.starts[code],
            virtualComplete: true,
            referencePending: false
        };
        if (!n.hidden && !n.name) n.name = n.scientific;
        this.cache.set(code, n);
        if (this.cache.size > 6e3) this.cache.delete(this.cache.keys().next().value);
        return n;
    }
    window(id, offset = 0, limit = 120) {
        const code = this.code(id);
        if (!Number.isInteger(code) || code < 1 || code > this.meta.maxCode || this.ends[code] <= this.starts[code]) return null;
        const start = this.starts[code], end = this.ends[code], total = end - start;
        offset = Math.max(0, Math.min(Math.max(0, total - 1), Math.floor(offset)));
        limit = Math.min(180, Math.max(1, Math.floor(limit)));
        const selected = this.rows.subarray(start + offset, Math.min(end, start + offset + limit)), codes = new Set([ code ]);
        for (const selectedCode of selected) {
            let p = selectedCode, guard = 0;
            while (p && guard++ < 160) {
                codes.add(p);
                if (p === code) break;
                p = this.parents[p];
            }
        }
        const result = [];
        for (const c of codes) {
            const base = this.node(c);
            if (!base) continue;
            const parent = c === code ? 0 : this.parents[c], pn = parent ? this.node(parent) : null;
            result.push({
                ...base,
                parent: pn?.id || null,
                virtualCode: c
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
            nextOffset: Math.min(total, offset + limit),
            nodes: result,
            source: this.meta.source,
            complete: true
        };
    }
}