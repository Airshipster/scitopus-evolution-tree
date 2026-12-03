const uncertain = new Set([ "unplaced", "unplaced_inherited", "incertae_sedis", "incertae_sedis_inherited", "major_rank_conflict", "major_rank_conflict_inherited", "unclassified", "unclassified_inherited", "inconsistent" ]);

const direct = new Set([ "unplaced", "incertae_sedis", "major_rank_conflict", "unclassified", "inconsistent" ]);

const flags = n => String(n?.sourceFlags || "").split(",").map(s => s.trim());

export const sourcePlacementUncertain = n => flags(n).some(f => uncertain.has(f));

export const sourcePlacementDirectlyUncertain = n => flags(n).some(f => direct.has(f));

export const placementWarning = "Источник помечает положение этой записи или её предка как неопределённое. Показанная привязка к группе требует проверки и не доказывает точное родство.";

const reviews = new Map([ [ "ott100735", {
    scientific: "Mesozoa",
    note: "Положение мезозой в исходной иерархии требует пересмотра: исследования относят их представителей к двусторонне-симметричным, но их точное родство и единство группы обсуждаются."
} ] ]);

const review = n => {
    const r = reviews.get(n?.id);
    return r && n.scientific === r.scientific ? r : null;
};

export const overviewShouldDefer = n => sourcePlacementDirectlyUncertain(n) || !!review(n);

export const placementWarningFor = n => review(n)?.note || (sourcePlacementUncertain(n) ? placementWarning : "");