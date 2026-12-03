import fs from "node:fs";

import path from "node:path";

import { DatabaseSync } from "node:sqlite";

import { directOccurrence } from "./pbdb-occurrences-r35.mjs";

const excluded = /(?:^|,)(?:hidden|barren|environmental|not_otu|viral|merged|was_container|major_rank_conflict|major_rank_conflict_inherited|hybrid|inconsistent)(?:,|$)/;

export class TreeStore {
    constructor(root) {
        this.root = root;
        const policy = path.join(root, "work/taxon-corrections-r4.json");
        this.taxPolicy = fs.existsSync(policy) ? JSON.parse(fs.readFileSync(policy, "utf8")) : {
            aliases: {},
            excluded: {},
            unconfirmed: {}
        };
        const ageFile = path.join(root, "work/full-tree/age-sources.json");
        this.ageSources = fs.existsSync(ageFile) ? JSON.parse(fs.readFileSync(ageFile, "utf8")) : {};
        this.db = new DatabaseSync(path.join(root, "work/full-tree/taxonomy.sqlite"), {
            readOnly: true
        });
        this.meta = JSON.parse(fs.readFileSync(path.join(root, "work/full-tree/index-manifest.json"), "utf8"));
        const paleoFile = path.join(root, "work/pbdb-dinosauria.json");
        const paleo = fs.existsSync(paleoFile) ? JSON.parse(fs.readFileSync(paleoFile, "utf8")).records : [];
        this.paleoByName = new Map(paleo.map(r => [ r.nam, r ]));
        this.paleoById = new Map(paleo.map(r => [ "pbdb" + r.oid.split(":").at(-1), r ]));
        this.paleoChildren = new Map;
        for (const r of paleo) {
            if (!this.paleoChildren.has(r.par)) this.paleoChildren.set(r.par, []);
            this.paleoChildren.get(r.par).push(r);
        }
        this.byOtt = this.db.prepare("SELECT t.*,s.id sid,s.parent sp,s.source,s.tips,s.last,s.age,s.age_min,s.age_max,s.studies,coalesce(cc.n,0) childCount FROM taxa t LEFT JOIN synth s ON s.ott=t.id LEFT JOIN child_counts cc ON cc.parent=t.id WHERE t.id=?");
        this.byName = this.db.prepare("SELECT id FROM taxa WHERE name=? COLLATE NOCASE ORDER BY CASE WHEN flags LIKE '%hidden%' THEN 1 ELSE 0 END,id LIMIT 1");
        this.taxChildren = this.db.prepare("SELECT t.*,coalesce(cc.n,0) childCount FROM taxa t LEFT JOIN child_counts cc ON cc.parent=t.id WHERE t.parent=? ORDER BY CASE WHEN t.rank IN ('species','subspecies') THEN 1 ELSE 0 END,t.name COLLATE NOCASE");
        this.synChildren = this.db.prepare("SELECT s.*,t.name,t.rank,t.flags,t.extinct,t.ncbi FROM synth s LEFT JOIN taxa t ON t.id=s.ott WHERE s.parent=? ORDER BY s.tips DESC,s.id");
        this.synById = this.db.prepare("SELECT s.*,t.name,t.rank,t.flags,t.extinct,t.ncbi FROM synth s LEFT JOIN taxa t ON t.id=s.ott WHERE s.id=?");
        this.parent = this.db.prepare("SELECT id,parent,flags FROM taxa WHERE id=?");
        this.searchQuery = this.db.prepare("SELECT id,name,rank,flags FROM taxa WHERE name>=? COLLATE NOCASE AND name<? COLLATE NOCASE ORDER BY name COLLATE NOCASE LIMIT 70");
    }
    bind(catalog) {
        this.imageCache = new Map;
        this.groupCache = new Map;
        this.statusCache = new Map;
        this.extinctionCache = new Map;
        this.core = catalog;
        this.coreMap = new Map(catalog.nodes.map(n => [ n.id, n ]));
        this.coreOtt = new Map;
        this.ottCore = new Map;
        for (const n of catalog.nodes) {
            let ott = n.ott;
            if (!ott && !n.hidden) {
                ott = this.byName.get(n.scientific)?.id;
                if (!ott && n.scientific === "Homo neanderthalensis") ott = this.byName.get("Homo sapiens neanderthalensis")?.id;
            }
            if (ott) {
                this.coreOtt.set(n.id, ott);
                if (!this.ottCore.has(ott) || !n.hidden) this.ottCore.set(ott, n);
            }
        }
        const extra = path.join(this.root, "work/pbdb-hominoidea.json");
        if (fs.existsSync(extra)) for (const raw of JSON.parse(fs.readFileSync(extra, "utf8")).records) {
            const r = {
                ...raw,
                _atlasGroup: "humans"
            };
            this.paleoByName.set(r.nam, r);
            this.paleoById.set("pbdb" + r.oid.split(":").at(-1), r);
            if (!this.paleoChildren.has(r.par)) this.paleoChildren.set(r.par, []);
            if (!this.paleoChildren.get(r.par).some(p => p.oid === r.oid)) this.paleoChildren.get(r.par).push(r);
        }
    }
    imageFor(ott) {
        this.imageCache ??= new Map;
        if (this.imageCache.has(ott)) return this.imageCache.get(ott);
        const genus = (this.byOtt.get(ott)?.name || "").split(" ")[0];
        let p = this.parent.get(ott), guard = 0, image = null;
        while (p && guard++ < 12) {
            const n = this.ottCore.get(p.id);
            if (n) {
                if ((n.scientific || "").split(" ")[0] !== genus) break;
                if (n.image) {
                    image = {
                        ...n.image,
                        representative: true,
                        representativeTaxon: n.image.name
                    };
                    break;
                }
            }
            if (!p.parent || p.parent === p.id) break;
            p = this.parent.get(p.parent);
        }
        this.imageCache.set(ott, image);
        return image;
    }
    info(id) {
        if (this.paleoById.has(id)) return {
            paleo: this.paleoById.get(id)
        };
        const core = this.coreMap.get(id);
        let ott = core ? this.coreOtt.get(id) : /^ott\d+$/.test(id) ? Number(id.slice(3)) : null;
        if (ott) return {
            row: this.byOtt.get(ott),
            core: core,
            ott: ott
        };
        if (/^s\d+$/.test(id)) {
            const row = this.synById.get(Number(id.slice(1)));
            return row ? {
                row: row,
                ott: row.ott
            } : null;
        }
        return null;
    }
    resolveGroup(ott, preferred) {
        if (preferred) return preferred;
        this.groupCache ??= new Map;
        let p = this.parent.get(ott), guard = 0, result = "microbes";
        const chain = [];
        while (p && guard++ < 80) {
            if (this.groupCache.has(p.id)) {
                result = this.groupCache.get(p.id);
                break;
            }
            chain.push(p.id);
            const known = this.ottCore.get(p.id);
            if (known) {
                result = known.group;
                break;
            }
            if (!p.parent || p.parent === p.id) break;
            p = this.parent.get(p.parent);
        }
        for (const id of chain) this.groupCache.set(id, result);
        return result;
    }
    paleoMatches(p, ott, group = this.resolveGroup(ott)) {
        const classification = group || this.resolveGroup(ott);
        return p?._atlasGroup === "humans" ? [ "humans", "hominids", "primates" ].includes(classification) : [ "dinosaurs", "birds" ].includes(classification);
    }
    unknownHominidStatus(ott) {
        this.statusCache ??= new Map;
        if (this.statusCache.has(ott)) return this.statusCache.get(ott);
        let p = this.parent.get(ott), guard = 0, result = false;
        const chain = [];
        while (p && guard++ < 80) {
            if (this.statusCache.has(p.id)) {
                result = this.statusCache.get(p.id);
                break;
            }
            chain.push(p.id);
            const known = this.ottCore.get(p.id);
            if (known && [ "sapiens", "chimpanzees", "gorillas", "orangutans" ].includes(known.id)) break;
            if (known?.id === "hominids") {
                result = true;
                break;
            }
            if (!p.parent || p.parent === p.id) break;
            p = this.parent.get(p.parent);
        }
        for (const id of chain) this.statusCache.set(id, result);
        return result;
    }
    extinction(ott, row, core) {
        if (core) return !!core.extinct;
        this.extinctionCache ??= new Map;
        if (String(row.flags || "").split(",").includes("extinct")) {
            this.extinctionCache.set(ott, true);
            return true;
        }
        if (this.extinctionCache.has(ott)) return this.extinctionCache.get(ott);
        let p = this.parent.get(ott), guard = 0, result = false;
        const chain = [ ott ];
        while (p?.parent && guard++ < 80) {
            if (p.parent === p.id) break;
            p = this.parent.get(p.parent);
            if (!p) break;
            const known = this.ottCore.get(p.id);
            if (known) {
                if (known.extinct || known.id === "dinosaurs") {
                    result = true;
                    break;
                }
                if (known.id === "birds" || known.group !== "dinosaurs") break;
            }
            if (this.extinctionCache.has(p.id)) {
                result = this.extinctionCache.get(p.id);
                break;
            }
            if (!known) chain.push(p.id);
            if (String(p.flags || "").split(",").includes("extinct")) {
                result = true;
                break;
            }
        }
        for (const id of chain) this.extinctionCache.set(id, result);
        return result;
    }
    decorate(row, kind, group) {
        const ott = row.ott ?? row.id, core = this.ottCore.get(ott), name = row.name || "Развилка", scientific = core?.scientific || name;
        const sourceId = kind === "synthetic" ? row.source : null, taxonGroup = this.resolveGroup(ott, core?.group || group), candidate = this.paleoByName.get(scientific), p = this.paleoMatches(candidate, ott, taxonGroup) ? candidate : null, isFossil = p?.ext === "0", extinct = core ? !!core.extinct : isFossil || this.extinction(ott, row, core);
        const statusUnknown = core ? !!core.statusUnknown : !!this.taxPolicy.unconfirmed[ott] || !p && !extinct && (this.unknownHominidStatus(ott) || kind !== "synthetic" && !row.sid && !this.byOtt.get(ott)?.sid);
        return {
            ...core,
            id: core?.id || (kind === "synthetic" && !row.ott ? "s" + row.id : "ott" + ott),
            name: core?.name || name,
            scientific: scientific,
            ott: kind === "synthetic" && !row.ott ? null : ott,
            rank: core?.rank || row.rank || "no rank",
            ncbi: core?.ncbi || row.ncbi || null,
            parent: null,
            children: [],
            hidden: !row.name,
            group: taxonGroup,
            sourceNode: sourceId,
            sourceKind: kind,
            sourceFlags: row.flags || "",
            extinct: extinct,
            statusUnknown: statusUnknown,
            uncertain: core?.uncertain || false,
            age: core ? core.age : row.age ?? null,
            ageMin: core ? core.ageMin : row.age_min ?? null,
            ageMax: core ? core.ageMax : row.age_max ?? null,
            ageStudyCount: core ? core.ageStudyCount : row.studies || 0,
            ageSources: core?.ageSources || this.ageSources[sourceId] || this.ageSources["ott" + ott] || [],
            positionEstimated: core?.positionEstimated ?? row.age == null,
            layoutAge: core?.layoutAge ?? row.age ?? null,
            fossilOlder: core?.fossilOlder ?? (isFossil ? p.fea ?? null : null),
            fossilYounger: core?.fossilYounger ?? (isFossil ? p.lla ?? null : null),
            source: core?.source || (p ? "https://paleobiodb.org/classic/basicTaxonInfo?taxon_no=" + p.oid.split(":").at(-1) : null),
            pbdbId: core?.pbdbId || p?.oid || null,
            childCount: kind === "synthetic" ? Math.max(0, (row.tips || 1) - 1) : row.childCount || 0,
            sourceTipCount: row.tips || null,
            videoCount: core?.videoCount || 0,
            directVideoCount: core?.directVideoCount || 0,
            authorCount: core?.authorCount || 0,
            wiki: core?.wiki || "https://ru.wikipedia.org/w/index.php?search=" + encodeURIComponent(scientific),
            summary: core?.summary || "",
            image: core?.image || this.imageFor(ott),
            note: core?.note || (statusUnknown ? "В полной таксономии нет подтверждённого современного статуса или дат находок. Ветка не продлена до настоящего времени; знак ? обозначает недостаток сведений." : extinct && !p ? "Вымерший таксон в справочнике; датировки находок не заданы. Положение точки условное." : "")
        };
    }
    children(id, {offset: offset = 0, limit: limit = 60} = {}) {
        const found = this.info(id);
        if (found?.paleo) {
            const all = (this.paleoChildren.get(found.paleo.oid) || []).map(r => this.paleoNode(r)), nodes = all.slice(offset, offset + limit).map(n => ({
                ...n,
                parent: id
            }));
            return {
                id: id,
                nodes: nodes,
                total: all.length,
                offset: offset,
                nextOffset: offset + nodes.length,
                hasMore: offset + nodes.length < all.length,
                source: "paleontology"
            };
        }
        if (!found?.row) return null;
        const {row: row, core: core, ott: ott} = found, existing = new Set, existingScientific = new Set, blocked = new Set;
        const descendants = n => {
            for (const ch of n?.children || []) {
                const q = this.coreMap.get(ch), o = this.coreOtt.get(ch);
                if (o) existing.add(o);
                if (q?.scientific) existingScientific.add(q.scientific.toLowerCase());
                descendants(q);
            }
        };
        if (core) descendants(core);
        for (const o of existing) {
            let a = this.parent.get(o), guard = 0;
            while (a && guard++ < 100) {
                blocked.add(a.id);
                if (a.id === ott) break;
                a = this.parent.get(a.parent);
            }
        }
        const candidates = [], seen = new Set;
        let visited = 0;
        const walk = (r, kind, level) => {
            visited++;
            const key = kind + ":" + r.id;
            if (seen.has(key)) return;
            seen.add(key);
            const o = kind === "synthetic" ? r.ott : r.id;
            if (this.taxPolicy.aliases[o] || this.taxPolicy.excluded[o] || this.taxPolicy.unconfirmed[o]) return;
            if (existing.has(o)) return;
            if (excluded.test(r.flags || "")) return;
            if (!r.name || blocked.has(o)) {
                const cs = kind === "synthetic" ? this.synChildren.all(r.id) : this.taxChildren.all(r.id);
                for (const ch of cs) walk(ch, kind, level + 1);
                return;
            }
            candidates.push(this.decorate(r, kind, core?.group));
        };
        const kind = /^s\d+$/.test(id) || row.sid && !core?.extinct && id !== "dinosaurs" && id !== "humans" && id !== "hominids" ? "synthetic" : "taxonomy";
        const rows = kind === "synthetic" ? this.synChildren.all(row.sid || row.id) : this.taxChildren.all(ott || row.id);
        for (const child of rows) walk(child, kind, 0);
        const candidate = this.paleoByName.get(core?.scientific || row.name), p = candidate && this.paleoMatches(candidate, ott, core?.group || group) ? candidate : null;
        if (p && p.rnk === "genus") for (const child of this.paleoChildren.get(p.oid) || []) candidates.push(this.paleoNode(child));
        const unique = [ ...new Map(candidates.filter(n => n.id !== id && !this.coreMap.has(n.id) && !existingScientific.has(n.scientific.toLowerCase())).map(n => [ n.id, n ])).values() ].sort((a, b) => Number(!!b.sourceTipCount) - Number(!!a.sourceTipCount) || (b.sourceTipCount || 0) - (a.sourceTipCount || 0) || a.scientific.localeCompare(b.scientific));
        const nodes = unique.slice(offset, offset + limit).map(n => ({
            ...n,
            parent: id
        }));
        return {
            id: id,
            nodes: nodes,
            total: unique.length,
            offset: offset,
            nextOffset: offset + nodes.length,
            hasMore: offset + nodes.length < unique.length,
            source: kind
        };
    }
    summary() {
        const nodes = {};
        for (const n of this.core.nodes) {
            if (n.hidden) continue;
            const f = this.info(n.id);
            nodes[n.id] = {
                ott: f?.ott || n.ott || null,
                childCount: f?.row?.childCount || 0,
                sourceTipCount: f?.row?.tips || null
            };
        }
        return {
            ...this.meta,
            nodes: nodes
        };
    }
    search(q) {
        if (q.length < 2) return [];
        const rows = this.searchQuery.all(q, q + "￿"), found = rows.filter(r => !excluded.test(r.flags || "") && !this.taxPolicy.excluded[r.id]).slice(0, 12).map(r => this.taxPolicy.aliases[r.id] ? this.taxon(this.taxPolicy.aliases[r.id].id) : this.decorate(this.byOtt.get(r.id), "taxonomy")).filter(Boolean);
        for (const r of this.paleoByName.values()) if (r.nam.toLowerCase().startsWith(q.toLowerCase())) found.push(this.paleoNode(r));
        return [ ...new Map(found.map(n => [ n.id, n ])).values() ].slice(0, 12);
    }
    paleoNode(p, forceSource = false) {
        return directOccurrence(this.paleoNodeBase(p, forceSource), p);
    }
    paleoNodeBase(p, forceSource = false) {
        const candidate = forceSource ? null : this.db.prepare("SELECT id FROM taxa WHERE name=? COLLATE NOCASE ORDER BY id").all(p.nam).find(row => this.paleoMatches(p, row.id, this.resolveGroup(row.id))), ott = candidate?.id;
        if (ott) return this.decorate(this.byOtt.get(ott), "taxonomy", this.resolveGroup(ott));
        const statusKnown = p.ext === "0" || p.ext === "1", extinct = p.ext === "0", statusUnknown = !statusKnown;
        return {
            id: "pbdb" + p.oid.split(":").at(-1),
            name: p.nam,
            scientific: p.nam,
            ott: null,
            rank: p.rnk,
            parent: null,
            children: [],
            hidden: false,
            group: p._atlasGroup || "dinosaurs",
            sourceKind: "paleontology",
            extinct: extinct,
            statusUnknown: statusUnknown,
            statusExplanation: statusUnknown ? "В снимке PBDB не указана отметка о современном статусе. Это не подтверждение, что группа существует сейчас." : null,
            age: null,
            ageSources: [],
            ageStudyCount: 0,
            layoutAge: p.fea ?? null,
            positionEstimated: !Number.isFinite(p.fea),
            fossilOlder: p.fea ?? null,
            fossilYounger: p.lla ?? null,
            childCount: (this.paleoChildren.get(p.oid) || []).length,
            videoCount: 0,
            wiki: "https://ru.wikipedia.org/w/index.php?search=" + encodeURIComponent(p.nam),
            source: "https://paleobiodb.org/classic/basicTaxonInfo?taxon_no=" + p.oid.split(":").at(-1),
            pbdbId: p.oid,
            note: "Диапазон зарегистрированных находок PBDB по границам геологических интервалов. Это не точная дата происхождения или исчезновения." + (statusUnknown ? " В источнике не указан современный статус, поэтому эта ветвь не продлена до линии настоящего." : "")
        };
    }
    taxon(id) {
        const numeric = /^ott\d+$/.test(id) ? id.slice(3) : id, alias = this.taxPolicy.aliases[numeric];
        if (alias) return this.taxon(alias.id);
        if (this.taxPolicy.excluded[numeric]) return null;
        const stored = this.coreMap.get(id);
        if (stored && !this.coreOtt.has(id)) return {
            ...stored
        };
        const f = this.info(id);
        if (f?.paleo) return this.paleoNode(f.paleo);
        if (!f?.row) return null;
        const r = f.row, synthetic = !!r.sid || /^s\d+$/.test(id);
        return this.decorate(r.sid ? {
            ...r,
            id: r.sid,
            ott: r.id,
            parent: r.sp
        } : r, synthetic ? "synthetic" : "taxonomy", f.core?.group);
    }
}