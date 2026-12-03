import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

import { ExpandedStore as PreviousStore } from "./expanded-store-r7.mjs";

import { balancedOverview } from "./overview-selection-r13.mjs";

import { PbdbOccurrenceMatcher, sourceOnlyForCollision } from "./pbdb-occurrences-r35.mjs";

export class ExpandedStore extends PreviousStore {
    load({indexDirectory: indexDirectory = "work/full-expanded-r21"} = {}) {
        if (this.review) return;
        this.indexDirectory = indexDirectory;
        super.load();
        const reviewMeta = indexDirectory === "work/full-expanded-r21" ? this.meta : JSON.parse(fs.readFileSync(path.join(this.root, "work/full-expanded-r21/manifest.json"), "utf8"));
        if (reviewMeta !== this.meta) this.validateInputs(reviewMeta);
        const hash = f => createHash("sha256").update(fs.readFileSync(path.join(this.root, f))).digest("hex");
        if (reviewMeta.reviewInputHash !== hash("work/full-expanded-r7/manifest.json") + hash("data/taxon-review-r21.json") + hash("scripts/index-review-r21.mjs")) throw Error("Reviewed index needs a guarded rebuild");
        this.review = JSON.parse(fs.readFileSync(path.join(this.root, "data/taxon-review-r21.json"), "utf8"));
        this.stemCodes = new Set(reviewMeta.reviewedStem.map(n => n.code));
        this.livingAncestorCodes = new Set(reviewMeta.reviewedLivingAncestors.map(n => n.code));
        this.extinctCodes = reviewMeta.reviewedExtinctClades.map(n => n.code);
        this.synonymByCode = new Map((reviewMeta.reviewedSynonyms || []).map(n => [ n.code, n ]));
        this.birdCode = reviewMeta.coreCodes.birds;
        this.dinosaurCode = reviewMeta.coreCodes.dinosaurs;
        this.rawByCode = new Map(Object.entries(reviewMeta.paleoRecordByCode || {}).map(([code, id]) => [ Number(code), this.trees.paleoById.get("pbdb" + String(id).split(":").at(-1)) ]).filter(([, row]) => row));
        this.reviewBounds = new Map;
        let oldest = 0;
        for (const {scientific: scientific, code: code} of [ ...reviewMeta.reviewedStem ].reverse()) {
            const raw = this.rawByCode.get(code), core = this.trees.coreMap.get(reviewMeta.coreByCode[code]);
            oldest = Math.max(oldest, core?.age || 0, raw?.fea || 0);
            this.reviewBounds.set(code, oldest);
        }
    }
    within(code, root) {
        return !!code && !!root && this.ends[code] > this.starts[code] && this.starts[code] >= this.starts[root] && this.ends[code] <= this.ends[root];
    }
    reviewNode(input, code) {
        this.load();
        const c = code || this.validCode(input.id);
        if (!c) return input;
        let n = {
            ...input
        }, raw = this.rawByCode.get(c), alias = this.synonymByCode.get(c);
        n = sourceOnlyForCollision(n, raw, c, this.trees, this.meta, alias);
        const stem = this.stemCodes.has(c), extinctAnchor = this.extinctCodes.some(a => this.within(c, a)), inDinosaurs = this.within(c, this.dinosaurCode), inBirds = this.within(c, this.birdCode), canonicalModern = (n.confirmedExtantFromMDD || c <= this.meta.maxSynth) && !n.extinct && !n.statusUnknown, recognizedLivingBird = inBirds && Number.isInteger(n.ott) && raw?.ext !== "0" && !n.extinct && !this.trees.taxPolicy.unconfirmed[n.ott] && !/(?:^|,)extinct(?:,|$)/.test(n.sourceFlags || "");
        if (alias) {
            n.hidden = true;
            n.extinct = false;
            n.statusUnknown = false;
            n.aliasOf = alias.accepted;
            n.note = alias.note || "Синонимическая запись PBDB; отдельная эволюционная ветвь не показана.";
        } else if (n.confirmedExtantFromMDD) {
            n.extinct = false;
            n.statusUnknown = false;
        } else if (stem) {
            n.extinct = false;
            n.statusUnknown = false;
            n.topologySource = this.review.sources.avianStem;
            n.topologyNote = "Родство показано в трактовке исследования Cau (2018). Группа включает современных птиц; это не сохранение одного мезозойского вида.";
            if (n.age == null) {
                n.layoutAge = Math.max(n.layoutAge || 0, this.reviewBounds.get(c) || 0);
                n.positionEstimated = true;
            }
        } else if (this.livingAncestorCodes.has(c)) {
            n.extinct = false;
            n.statusUnknown = false;
            n.statusSource = this.review.sources.avianStem;
            n.topologySource = this.review.sources.avianStem;
            n.topologyNote = "Эта более крупная клада включает линию современных птиц, поэтому она продолжается до настоящего времени. Положение птиц внутри теропод показано по исследованию Cau (2018).";
        } else if (recognizedLivingBird) {
            n.extinct = false;
            n.statusUnknown = false;
            delete n.statusExplanation;
            if (n.note?.startsWith("В полной таксономии нет подтверждённого")) n.note = "";
            n.statusSource = "https://tree.opentreeoflife.org/taxonomy/browse?id=" + n.ott;
        } else if (extinctAnchor) {
            n.extinct = true;
            n.statusUnknown = false;
            n.statusSource = this.review.sources.nonAvianExtinction;
            n.statusExplanation = "Вымершая ветвь нептичьих динозавров. Современные птицы находятся на другой ветви внутри теропод.";
            if (raw) {
                n.fossilOlder = Number.isFinite(raw.fea) ? raw.fea : n.fossilOlder;
                n.fossilYounger = Number.isFinite(raw.lla) && raw.lla > 0 ? raw.lla : n.fossilYounger;
            }
            n.displayEndAge = Math.max(66, n.fossilYounger || 0);
            n.displayPositionMinAge = n.displayEndAge;
            n.layoutAge = Math.max(n.layoutAge || 0, n.fossilOlder || 0, n.displayPositionMinAge);
            if (n.fossilYounger != null && n.fossilYounger < 66) {
                n.statusDateConflict = true;
                n.statusExplanation = "В источнике есть датировка моложе 66 млн лет. Для этой нептичьей ветви она требует проверки и не используется для продления линии после рубежа мела и палеогена.";
            }
        } else if (raw && raw.ext === "0" || n.extinct && /(?:^|,)extinct(?:,|$)/.test(n.sourceFlags || "")) {
            n.extinct = true;
            n.statusUnknown = false;
            n.fossilOlder = raw?.fea ?? n.fossilOlder;
            n.fossilYounger = raw?.lla ?? n.fossilYounger;
        } else if (raw && (raw.ext !== "1" || !canonicalModern && !inBirds || inDinosaurs && !inBirds)) {
            n.extinct = false;
            n.statusUnknown = true;
            n.statusExplanation = raw.ext === "1" ? "В палеонтологическом источнике есть отметка о существовании группы, но она не подтверждена согласованным положением современных потомков в нашей базе. Это не подтверждение живого мезозойского животного." : "В записи PBDB нет подтверждённого современного статуса. Отсутствие признака вымирания не означает, что таксон живёт сейчас.";
            if (!raw.noc) n.statusExplanation += " В этой записи также нет зарегистрированных находок; она учитывается как таксономическая запись.";
        }
        const placementGap = this.meta.unresolvedPaleoParents?.find(item => item.code === c);
        if (placementGap) n.placementNote = "В используемом снимке PBDB отсутствует родительская запись «" + (placementGap.parentName || "без названия") + "» (" + (placementGap.parentId || "без ID") + "). На карте эта запись временно показана у корня динозавров; точное место внутри группы не подтверждено.";
        if (n.extinct || n.statusUnknown) {
            if (!(n.age > 0)) n.age = null;
            if (!(n.layoutAge > 0)) n.layoutAge = null;
            if (n.extinct && !(n.fossilYounger > 0)) n.fossilYounger = null;
            if (n.extinct && !(n.fossilOlder > 0)) n.fossilOlder = null;
        }
        const acceptedAliases = (this.meta.reviewedSynonyms || []).filter(item => item.targetCode === c);
        if (acceptedAliases.length) {
            n.synonymSource = acceptedAliases[0].source;
            const aliasNote = "«" + acceptedAliases.map(item => item.name).join("», «") + "» — исторические названия, которые в использованной классификации сведены к «" + n.name + "»; отдельные линии для них не рисуются." + (acceptedAliases.some(item => item.name === "Dinoaves") ? " Употребление «Dinoaves» менялось; эта связь отражает выбранный источник." : "");
            n.topologyNote = [ n.topologyNote, aliasNote ].filter(Boolean).join(" ");
        }
        n = (this.pbdbOccurrenceMatcher ??= new PbdbOccurrenceMatcher(this.trees, this.meta.paleoCodes)).apply(n, raw, c);
        const ru = this.review.ruNames[n.scientific];
        if (ru) n.name = ru;
        n.statusReviewRevision = 21;
        return n;
    }
    node(code) {
        const n = super.node(code);
        return n ? this.reviewNode(n, code) : null;
    }
    metadata() {
        return {
            ...super.metadata(),
            revision: 21,
            reviewedStemRecords: this.stemCodes.size
        };
    }
    children(id, {offset: offset = 0, limit: limit = 60} = {}) {
        const code = this.validCode(id);
        if (!code) return null;
        const all = [], pending = [ ...this.childrenCodes(code) ], seen = new Set;
        for (let i = 0; i < pending.length; i++) {
            const c = pending[i];
            if (seen.has(c)) continue;
            seen.add(c);
            if (this.rows[this.starts[c]] === c) all.push(c); else pending.push(...this.childrenCodes(c));
        }
        return {
            id: id,
            nodes: all.slice(offset, offset + limit).map(c => ({
                ...this.node(c),
                parent: id
            })),
            total: all.length,
            offset: offset,
            nextOffset: offset + Math.min(limit, Math.max(0, all.length - offset)),
            hasMore: offset + limit < all.length,
            source: "reviewed-index-r21"
        };
    }
    overview(id, {limit: limit = 600, section: section = "", videosOnly: videosOnly = false} = {}) {
        this.load();
        if (videosOnly) return super.overview(id, {
            limit: limit,
            section: section,
            videosOnly: videosOnly
        });
        const root = this.validCode(id);
        if (!root) return null;
        const wanted = this.trees.core.nodes.filter(n => !n.hidden && [ "domain", "kingdom", "phylum", "class", "order" ].includes(n.rank)).map(n => ({
            n: n,
            c: this.validCode(n.id)
        })).filter(({c: c}) => c !== root && this.within(c, root)).sort((a, b) => [ "domain", "kingdom", "phylum", "class", "order" ].indexOf(a.n.rank) - [ "domain", "kingdom", "phylum", "class", "order" ].indexOf(b.n.rank) || this.starts[a.c] - this.starts[b.c]);
        const seeds = new Set([ root ]), cap = Math.max(20, Math.min(160, Math.floor(limit * .3)));
        for (const {c: c} of wanted) {
            const chain = [];
            let p = c;
            while (p && !seeds.has(p) && p !== root) {
                chain.push(p);
                p = this.parents[p];
            }
            const cost = chain.filter(c => this.rows[this.starts[c]] === c).length;
            if ([ ...seeds ].filter(c => this.rows[this.starts[c]] === c).length + cost > cap) continue;
            for (const c of chain.reverse()) seeds.add(c);
        }
        const priorityBudget = Math.max(0, Math.min(90, Math.floor(limit * .14)));
        let priorityUsed = 0;
        for (const c of this.overviewPriorityAnchors?.(root) || []) {
            const chain = [];
            let p = c, guard = 0;
            while (p && !seeds.has(p) && p !== root && guard++ < 160) {
                chain.push(p);
                p = this.parents[p];
            }
            if (!p || guard >= 160) continue;
            const cost = chain.filter(x => this.rows[this.starts[x]] === x).length;
            if (priorityUsed + cost > priorityBudget) continue;
            for (const x of chain.reverse()) seeds.add(x);
            priorityUsed += cost;
        }
        const anchors = new Set(Object.values(this.meta.coreCodes)), {codes: codes, named: named} = balancedOverview(root, {
            limit: limit,
            children: c => this.childrenCodes(c),
            isNamed: c => this.rows[this.starts[c]] === c,
            size: c => this.ends[c] - this.starts[c],
            preferred: c => anchors.has(c),
            seeds: [ ...seeds ]
        });
        const coverage = this.coverageCodes(codes), complete = named === this.ends[root] - this.starts[root];
        return this.batch(root, codes, {
            overview: true,
            overviewComplete: complete,
            overviewShown: named,
            nodesFor: c => ({
                ...coverage.get(c),
                virtualComplete: complete
            })
        });
    }
    catalogView(catalog) {
        this.load();
        const nodes = new Map(catalog.nodes.map(n => [ n.id, this.reviewNode({
            ...n,
            children: [ ...n.children ]
        }) ])), done = new Map, pending = new Set, changed = new Set(Object.keys(this.meta.reviewedParents || {}).map(Number)), ensure = code => {
            if (!code) return null;
            if (done.has(code)) return done.get(code);
            if (pending.has(code)) throw Error("Runtime catalogue cycle");
            const n = this.node(code);
            if (!n) return null;
            if (nodes.has(n.id) && !changed.has(code) && !this.stemCodes.has(code)) {
                done.set(code, n.id);
                return n.id;
            }
            pending.add(code);
            const parent = ensure(this.parents[code]);
            nodes.set(n.id, {
                ...nodes.get(n.id),
                ...n,
                parent: parent,
                children: []
            });
            pending.delete(code);
            done.set(code, n.id);
            return n.id;
        };
        for (const {code: code} of this.meta.reviewedStem) ensure(code);
        for (const n of catalog.nodes) {
            const code = this.validCode(n.id);
            if (code && changed.has(code)) ensure(code);
        }
        for (const n of nodes.values()) n.children = [];
        for (const n of nodes.values()) if (n.parent && nodes.has(n.parent)) nodes.get(n.parent).children.push(n.id);
        return {
            ...catalog,
            meta: {
                ...catalog.meta,
                taxonomicView: 21,
                sourcePreparedNamed: catalog.nodes.filter(n => !n.hidden).length
            },
            nodes: [ ...nodes.values() ]
        };
    }
}