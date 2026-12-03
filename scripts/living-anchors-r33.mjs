import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

const hash = f => createHash("sha256").update(fs.readFileSync(f)).digest("hex");

const norm = s => String(s || "").normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

const specific = new Set([ "species", "subspecies", "variety", "varietas", "forma", "form", "infraspecificname" ]);

export class LivingAnchors {
    constructor(root, store) {
        const d = JSON.parse(fs.readFileSync(path.join(root, "data/living-anchors-r33.json"), "utf8"));
        if (d.schema !== 1 || d.taxonomyManifestSha256 !== hash(path.join(root, "work/full-tree/index-manifest.json")) || d.indexManifestSha256 !== hash(path.join(root, "work/full-expanded-r22/manifest.json")) || !Array.isArray(d.records)) throw Error("Living anchors do not match the pinned index");
        this.records = new Map;
        this.ancestors = new Map;
        for (const r of d.records) {
            if (!Number.isSafeInteger(r.ott) || !r.name || !r.rank || !r.basis || !/^https:\/\//.test(r.source) || this.records.has(r.ott)) throw Error("Invalid living anchor");
            const raw = store.trees.byOtt.get(r.ott), code = store.validCode("ott" + r.ott);
            if (!code || norm(raw?.name) !== norm(r.name) || raw.rank !== r.rank) throw Error("Living anchor taxonomy mismatch: " + r.name);
            this.records.set(r.ott, r);
            let c = code, guard = 0;
            while (c && guard++ < 160) {
                if (!this.ancestors.has(c)) this.ancestors.set(c, r);
                if (c === store.meta.root) break;
                c = store.parents[c];
            }
            if (c !== store.meta.root) throw Error("Living anchor ancestry is incomplete: " + r.name);
        }
    }
    apply(node, code) {
        if (!node || !code) return node;
        const item = this.records.get(node.ott), matched = item && norm(item.name) === norm(node.scientific) && item.rank === node.rank ? item : null;
        if (item && !matched) return node;
        const evidence = matched || (!specific.has(node.rank) ? this.ancestors.get(code) : null);
        if (!evidence) return node;
        const conflict = /(?:^|,)extinct(?:,|$)/.test(node.sourceFlags || "") || !!node.referenceExtinct;
        const explanation = (matched ? evidence.basis : `В выбранном древе группа включает современный вид ${evidence.name}. ${evidence.basis} Это не означает, что сохранились все потомки.`) + (conflict ? " Другой источник помечает запись вымершей; расхождение требует проверки." : "");
        return {
            ...node,
            extinct: false,
            statusUnknown: false,
            statusEvidenceReviewed: true,
            confirmedExtantFromAnchor: !!matched,
            statusSourceConflict: conflict,
            statusReviewRevision: 33,
            statusSource: evidence.source,
            statusExplanation: explanation
        };
    }
}