export function extinctAfterReference(node) {
    if (node.confirmedExtantFromMDD) return false;
    if (node.statusEvidenceReviewed) return !!node.extinct;
    return !!node.extinct || !!node.referenceExtinct;
}

const statusKeys = [ "extinct", "statusUnknown", "statusProvisional", "statusEvidenceReviewed", "statusReviewRevision", "statusSourceConflict", "statusDateConflict", "statusExplanation", "statusSource", "confirmedExtantFromAnchor", "confirmedExtantFromMDD", "confirmedExtinctFromMDD", "mddUrl", "confirmedExtantFromAviList", "confirmedExtinctFromAviList", "birdStatusKind", "avilistUrl", "birdlifeUrl", "confirmedExtantFromIUCN", "confirmedExtinctFromIUCN", "iucnStatusKind", "iucnCategory", "iucnYear", "iucnUrl", "iucnDatasetUrl" ];

export function mergeReviewedStatus(target, source) {
    if (!target || !source || !Number.isInteger(source.statusReviewRevision)) return false;
    let changed = false;
    for (const key of statusKeys) {
        const value = source[key];
        if (target[key] !== value) changed = true;
        if (value === undefined) delete target[key]; else target[key] = value;
    }
    return changed;
}