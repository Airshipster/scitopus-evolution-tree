const norm = s => String(s ?? "").normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

const keys = [ "lastOccurrenceOlderMa", "lastOccurrenceYoungerMa", "lastOccurrenceCount", "lastOccurrenceSource" ];

const unsafeFlags = /(?:^|,)(?:hidden|barren|merged|not_otu|was_container|major_rank_conflict|major_rank_conflict_inherited|hybrid|inconsistent)(?:,|$)/;

export function lastOccurrenceFromRecord(raw) {
    if (!/^txn:\d+$/.test(raw?.oid || "") || !Number.isSafeInteger(raw.noc) || raw.noc <= 0 || !Number.isFinite(raw.lea) || !Number.isFinite(raw.lla) || raw.lea < raw.lla || raw.lla < 0) return null;
    return {
        lastOccurrenceOlderMa: raw.lea,
        lastOccurrenceYoungerMa: raw.lla,
        lastOccurrenceCount: raw.noc,
        lastOccurrenceSource: "https://paleobiodb.org/data1.2/taxa/single.json?id=" + raw.oid + "&show=app&vocab=pbdb"
    };
}

const clean = node => {
    const n = {
        ...node
    };
    for (const key of keys) delete n[key];
    return n;
};

const exactSource = (n, raw) => n?.sourceKind === "paleontology" && n.id === "pbdb" + String(raw?.oid || "").slice(4) && n.pbdbId === raw?.oid && norm(n.scientific) === norm(raw.nam) && norm(n.rank) === norm(raw.rnk);

export function directOccurrence(node, raw) {
    const n = clean(node), evidence = lastOccurrenceFromRecord(raw);
    return evidence && exactSource(n, raw) && !n.hidden && !n.aliasOf ? {
        ...n,
        ...evidence
    } : n;
}

export function sourceOnlyForCollision(node, raw, code, trees, meta, reviewedAlias) {
    if (!node || !raw || reviewedAlias || meta.coreByCode?.[code] || !/^txn:\d+$/.test(raw.oid || "") || !node.pbdbId || node.pbdbId === raw.oid || meta.paleoCodes?.["pbdb" + raw.oid.slice(4)] !== code) return node;
    const direct = trees.paleoNode(raw, true), n = {
        ...direct,
        hidden: node.hidden,
        uncertain: true,
        positionEstimated: true,
        placementNote: "Запись PBDB показана отдельно: совпадение названия с другой записью не подтверждает их тождество. Положение этой ветви в выбранном индексе условно."
    };
    for (const key of [ "parent", "children", "virtualCode", "virtualStart", "virtualEnd", "virtualRow", "virtualComplete" ]) if (key in node) n[key] = node[key];
    return n;
}

export function unresolvedPbdbRequest(id, store) {
    if (!/^pbdb\d+$/.test(id)) return null;
    const raw = store.trees.paleoById.get(id);
    if (!raw) return null;
    const code = store.validCode(id);
    if (code && (store.meta.reviewedSynonyms || []).some(x => x.sourceId === id)) return null;
    const node = code ? store.node(code) : null;
    if (node && node.pbdbId === raw.oid && norm(node.scientific) === norm(raw.nam)) return null;
    return {
        error: "Эта запись PBDB неоднозначно сопоставлена с другим узлом древа. Откройте исходную запись: её положение на карте пока не подтверждено.",
        requestedTaxonId: id,
        source: "https://paleobiodb.org/classic/basicTaxonInfo?taxon_no=" + raw.oid.slice(4)
    };
}

export function partitionPbdbRequests(ids, store) {
    const safeIds = [], issues = [];
    for (const id of ids) {
        const issue = unresolvedPbdbRequest(id, store);
        if (issue) issues.push(issue); else safeIds.push(id);
    }
    return {
        safeIds: safeIds,
        issues: issues
    };
}

export function sameSearchTaxon(candidate, resolved, reviewedSynonyms = []) {
    if (!candidate || !resolved || resolved.hidden) return false;
    if (reviewedSynonyms.some(a => a.sourceId === candidate.id && a.accepted === resolved.scientific)) return true;
    if (norm(candidate.scientific) !== norm(resolved.scientific)) return false;
    if (candidate.pbdbId && candidate.pbdbId !== resolved.pbdbId) return false;
    if (candidate.id === resolved.id) return true;
    return Number.isSafeInteger(candidate.ott) && candidate.ott === resolved.ott;
}

export function separatePbdbSearchRecord(candidate, resolved, store) {
    if (!candidate || !resolved || /^pbdb\d+$/.test(candidate.id || "") || resolved.hidden || !resolved.uncertain || resolved.sourceKind !== "paleontology" || !/^pbdb\d+$/.test(resolved.id || "") || resolved.pbdbId !== "txn:" + resolved.id.slice(4) || norm(candidate.scientific) !== norm(resolved.scientific)) return false;
    const code = store.validCode(resolved.id), raw = code && store.rawByCode.get(code), byId = store.trees.paleoById.get(resolved.id);
    return !!code && !!raw && !!byId && raw.oid === resolved.pbdbId && byId.oid === raw.oid && norm(byId.nam) === norm(raw.nam) && norm(byId.rnk) === norm(raw.rnk) && norm(raw.nam) === norm(resolved.scientific) && norm(raw.rnk) === norm(resolved.rank) && !unresolvedPbdbRequest(resolved.id, store);
}

export class PbdbOccurrenceMatcher {
    constructor(trees, paleoCodes) {
        this.trees = trees;
        this.idsByName = new Map;
        this.idsByCode = new Map;
        this.taxonomyMatches = new Map;
        for (const raw of trees.paleoById.values()) {
            const key = norm(raw.nam);
            if (!this.idsByName.has(key)) this.idsByName.set(key, new Set);
            this.idsByName.get(key).add(raw.oid);
        }
        for (const [id, code] of Object.entries(paleoCodes || {})) if (/^pbdb\d+$/.test(id)) {
            if (!this.idsByCode.has(code)) this.idsByCode.set(code, new Set);
            this.idsByCode.get(code).add(id);
        }
        this.byName = trees.db.prepare("SELECT id,rank,flags FROM taxa WHERE name=? COLLATE NOCASE ORDER BY id LIMIT 2");
    }
    apply(node, raw, code) {
        const n = clean(node), evidence = lastOccurrenceFromRecord(raw);
        if (!evidence || n.hidden || n.aliasOf || norm(n.scientific) !== norm(raw.nam)) return n;
        if (exactSource(n, raw)) return {
            ...n,
            ...evidence
        };
        const rawId = "pbdb" + raw.oid.slice(4), ids = this.idsByCode.get(code), names = this.idsByName.get(norm(raw.nam));
        const ott = n.ott ?? this.trees.coreOtt?.get(n.id);
        if (!Number.isSafeInteger(ott) || !ids || ids.size !== 1 || !ids.has(rawId) || !names || names.size !== 1 || !names.has(raw.oid) || n.pbdbId && n.pbdbId !== raw.oid || norm(n.rank) !== norm(raw.rnk) || unsafeFlags.test(n.sourceFlags || "") || !this.trees.paleoMatches(raw, ott, n.group)) return n;
        const name = norm(raw.nam);
        let matches = this.taxonomyMatches.get(name);
        if (!matches) {
            matches = this.byName.all(raw.nam);
            this.taxonomyMatches.set(name, matches);
        }
        const taxRank = norm(matches[0]?.rank), unranked = [ "no rank", "no rank - terminal", "unranked" ].includes(taxRank);
        if (matches.length !== 1 || matches[0].id !== ott || !unranked && taxRank !== norm(raw.rnk) || unsafeFlags.test(matches[0].flags || "")) return n;
        return {
            ...n,
            ...evidence
        };
    }
}