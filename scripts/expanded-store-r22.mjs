import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

import { ExpandedStore as PreviousStore } from "./expanded-store-r21.mjs";

import { reviewPrimateName } from "./primate-taxonomy-review-r29.mjs";

import { MammalStatusReview } from "./mdd-status-r32.mjs";

import { BirdStatusReview } from "./avilist-status-r33.mjs";

import { IucnStatusReview } from "./iucn-status-r33.mjs";

import { LivingAnchors } from "./living-anchors-r33.mjs";

import { applyTopologyOverlay, topologyReviewNode } from "./topology-overlay-r58.mjs";

export class ExpandedStore extends PreviousStore {
    constructor(root, trees, references, {auditOnly: auditOnly = false} = {}) {
        super(root, trees, references);
        this.auditOnly = auditOnly;
    }
    load() {
        if (this.r22Loaded) return;
        super.load({
            indexDirectory: "work/full-expanded-r22"
        });
        const meta = this.meta, hash = f => createHash("sha256").update(fs.readFileSync(path.join(this.root, f))).digest("hex"), expected = hash("work/full-expanded-r21/manifest.json") + hash("data/taxon-review-r22.json") + hash("scripts/index-reparent-r22.mjs");
        if (meta.reviewInputHash !== expected) throw Error("R22 reviewed index needs a guarded rebuild");
        applyTopologyOverlay(this, this.root, {
            auditOnly: this.auditOnly
        });
        this.review = JSON.parse(fs.readFileSync(path.join(this.root, "data/taxon-review-r22.json"), "utf8"));
        this.mammalStatus = new MammalStatusReview(this.root);
        this.birdStatus = new BirdStatusReview(this.root);
        this.iucnStatus = new IucnStatusReview(this.root);
        this.r22Loaded = true;
        this.livingAnchors = new LivingAnchors(this.root, this);
        this.mammalAncestors = new Set;
        const mammal = this.meta.coreCodes.mammals;
        for (const r of this.mammalStatus.records.values()) if (!r.extinct) {
            let c = this.validCode("ott" + r.ott), guard = 0;
            if (!c || !this.within(c, mammal)) throw Error("MDD living record is outside the indexed mammals: " + r.name);
            while (c && guard++ < 160) {
                this.mammalAncestors.add(c);
                if (c === this.meta.root) break;
                c = this.parents[c];
            }
            if (c !== this.meta.root) throw Error("MDD ancestry does not reach cellular life: " + r.name);
        }
    }
    reviewNode(input, code) {
        let n = reviewPrimateName(super.reviewNode(input, code));
        n.statusReviewRevision = 22;
        delete n.statusProvisional;
        const c = code || this.validCode(n.id);
        n = this.iucnStatus.apply(n, c, this);
        n = this.mammalStatus.apply(n);
        n = this.birdStatus.apply(n, c, this);
        n = this.livingAnchors.apply(n, c);
        if (this.stemCodes.has(c) || this.livingAncestorCodes.has(c)) n.statusEvidenceReviewed = true;
        if (n.rank !== "species" && this.mammalAncestors.has(c) && (!n.statusEvidenceReviewed || n.extinct || n.statusUnknown)) {
            const conflict = !!n.extinct || !!n.referenceExtinct || /(?:^|,)extinct(?:,|$)/.test(n.sourceFlags || "") || this.rawByCode.get(c)?.ext === "0";
            n = {
                ...n,
                extinct: false,
                statusUnknown: false,
                statusEvidenceReviewed: true,
                statusReviewRevision: 34,
                statusSourceConflict: conflict,
                mddUrl: "https://www.mammaldiversity.org/releases/",
                statusSource: "https://www.mammaldiversity.org/releases/",
                statusExplanation: "В выбранном древе группа включает современные виды млекопитающих из MDD. Это не означает, что все её ветви сохранились." + (conflict ? " Другой источник помечает группу вымершей; расхождение требует проверки." : "")
            };
        }
        if (!n.hidden && !n.extinct && !n.statusUnknown && !n.statusEvidenceReviewed && !n.confirmedExtantFromMDD) {
            n.statusProvisional = true;
            const old = "Отсутствие отметки о вымирании в OpenTree не подтверждает современный статус этой записи. Продолжение линии до настоящего времени показано условно.", note = "Отсутствие отметки о вымирании в OpenTree не подтверждает современный статус. Это ограничение источников карты, а не утверждение, что таксон вымер.";
            const explanation = String(n.statusExplanation || "").replace(old, "").trim();
            n.statusExplanation = explanation.includes(note) ? explanation : [ explanation, note ].filter(Boolean).join(" ");
        }
        return topologyReviewNode(n, c, this.topologyReview);
    }
    node(code) {
        const n = super.node(code), core = this.trees.coreMap.get(this.meta.coreByCode[code]);
        return n && core?.hidden && core.ott && n.ott === core.ott ? {
            ...n,
            id: core.id
        } : n;
    }
    overviewPriorityAnchors(root) {
        return this.trees.core.nodes.filter(n => !n.hidden && !n.extinct && !n.statusUnknown && n.rank === "species" && (n.directVideoCount ?? n.videoCount) > 0).map(n => ({
            n: n,
            c: this.validCode(n.id)
        })).filter(({c: c}) => c && c !== root && this.within(c, root)).filter(({c: c}) => {
            const n = this.node(c);
            return n && !n.extinct && !n.statusUnknown && !n.statusProvisional;
        }).sort((a, b) => (b.n.directVideoCount ?? b.n.videoCount ?? 0) - (a.n.directVideoCount ?? a.n.videoCount ?? 0) || a.c - b.c).slice(0, 24).map(x => x.c);
    }
    metadata() {
        return {
            ...super.metadata(),
            revision: 22
        };
    }
    catalogView(catalog) {
        const view = super.catalogView(catalog);
        view.meta = {
            ...view.meta,
            taxonomicView: 22
        };
        return view;
    }
}