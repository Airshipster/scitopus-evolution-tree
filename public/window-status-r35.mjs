import { mergeReviewedStatus } from "./status-merge-r33.mjs";

const statusMarkers = [ "extinct", "statusUnknown", "statusProvisional", "statusEvidenceReviewed", "statusReviewRevision" ];

const dateFields = [ "age", "ageMin", "ageMax", "ageStudyCount", "ageSources", "ageKind", "layoutAge", "fossilOlder", "fossilYounger", "firstRecord", "positionEstimated", "displayEndAge", "displayPositionMinAge", "lastOccurrenceOlderMa", "lastOccurrenceYoungerMa", "lastOccurrenceCount", "lastOccurrenceSource" ];

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

export function windowWithCurrentEvidence(batch, nodeMap) {
    if (!batch || !Array.isArray(batch.nodes) || typeof nodeMap?.get !== "function") throw new TypeError("Expected a virtual batch and a node map");
    const nodes = batch.nodes.map(windowNode => {
        const current = nodeMap.get(windowNode.id);
        if (!current) return {
            ...windowNode
        };
        const merged = {
            ...windowNode
        };
        const hasStatus = statusMarkers.some(key => has(current, key));
        if (hasStatus) {
            const reviewed = Number.isInteger(current.statusReviewRevision);
            mergeReviewedStatus(merged, reviewed ? current : {
                ...current,
                statusReviewRevision: 0
            });
            if (!reviewed) {
                if (has(current, "statusReviewRevision") && current.statusReviewRevision !== undefined) merged.statusReviewRevision = current.statusReviewRevision; else delete merged.statusReviewRevision;
            }
        }
        if (has(current, "referenceExtinct") && current.referenceExtinct !== undefined) merged.referenceExtinct = current.referenceExtinct; else if (hasStatus || has(current, "referenceExtinct")) delete merged.referenceExtinct;
        for (const key of dateFields) {
            if (has(current, key) && current[key] !== undefined) merged[key] = current[key]; else delete merged[key];
        }
        return merged;
    });
    return {
        ...batch,
        nodes: nodes
    };
}