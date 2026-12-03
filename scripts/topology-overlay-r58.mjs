import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

import { gunzipSync } from "node:zlib";

const sha = b => createHash("sha256").update(b).digest("hex");

export function applyTopologyOverlay(store, root, {auditOnly: auditOnly = false} = {}) {
    const policyBytes = fs.readFileSync(path.join(root, "data/topology-review-r58.json"));
    const patchBytes = fs.readFileSync(path.join(root, "data/topology-patch-r58.bin.gz"));
    const policy = JSON.parse(policyBytes), bytes = gunzipSync(patchBytes), audit = auditOnly ? null : JSON.parse(fs.readFileSync(path.join(root, "data/topology-conflicts-r58.json")));
    if (bytes.toString("ascii", 0, 4) !== "AT58") throw Error("Invalid topology overlay");
    const headerLength = bytes.readUInt32LE(4), header = JSON.parse(bytes.subarray(8, 8 + headerLength));
    if (header.schema !== 2 || header.revision !== policy.revision || header.policySha256 !== sha(policyBytes) || header.sourceRevision !== store.meta.revision || JSON.stringify(header.sourceHashes) !== JSON.stringify(store.meta.hashes) || header.namedRows !== store.meta.namedRows || header.reachableNodes !== store.meta.reachableNodes || !auditOnly && (audit.schema !== 1 || audit.revision !== policy.revision || audit.patchSha256 !== sha(patchBytes) || audit.sourceInputHash !== store.meta.inputHash || JSON.stringify(audit.sourceHashes) !== JSON.stringify(store.meta.hashes))) throw Error("Topology overlay source mismatch");
    const names = new Set([ "parents", "starts", "ends", "rows" ]), pending = [];
    let offset = 8 + headerLength;
    for (const section of header.sections) {
        if (!names.delete(section.name) || !Number.isSafeInteger(section.count) || section.count < 0 || section.encoding !== (section.name === "rows" ? "row-runs" : "delta-runs")) throw Error("Invalid topology section");
        const array = store[section.name];
        if (!array || sha(Buffer.from(array.buffer, array.byteOffset, array.byteLength)) !== header.sourceHashes[section.name + ".bin"]) throw Error("Topology source array mismatch: " + section.name);
        const width = section.name === "rows" ? 8 : 12;
        if (offset + section.count * width > bytes.length) throw Error("Truncated topology section");
        const start = offset;
        let lastEnd = 0, output = 0;
        for (let i = 0; i < section.count; i++) {
            const index = bytes.readUInt32LE(offset), length = bytes.readUInt32LE(offset + 4);
            offset += width;
            if (!length || index + length > array.length) throw Error("Invalid topology array run");
            if (section.name === "rows") {
                output += length;
                if (output > array.length) throw Error("Invalid topology row count");
            } else {
                if (index < lastEnd || !bytes.readInt32LE(offset - 4)) throw Error("Invalid topology delta run");
                lastEnd = index + length;
            }
        }
        if (section.name === "rows" && output !== array.length) throw Error("Incomplete topology row runs");
        pending.push({
            array: array,
            start: start,
            count: section.count,
            encoding: section.encoding
        });
    }
    if (names.size || offset !== bytes.length) throw Error("Incomplete topology overlay");
    for (const {array: array, start: start, count: count, encoding: encoding} of pending) {
        if (encoding === "row-runs") {
            const original = Uint32Array.from(array);
            let target = 0;
            for (let i = 0; i < count; i++) {
                const at = start + i * 8, from = bytes.readUInt32LE(at), length = bytes.readUInt32LE(at + 4);
                array.set(original.subarray(from, from + length), target);
                target += length;
            }
        } else for (let i = 0; i < count; i++) {
            const at = start + i * 12, first = bytes.readUInt32LE(at), length = bytes.readUInt32LE(at + 4), delta = bytes.readInt32LE(at + 8);
            for (let j = first; j < first + length; j++) {
                const value = array[j] + delta;
                if (value < 0 || value > 4294967295) throw Error("Topology delta overflow");
                array[j] = value;
            }
        }
    }
    for (const section of header.sections) {
        const a = store[section.name];
        if (sha(Buffer.from(a.buffer, a.byteOffset, a.byteLength)) !== section.sha256) throw Error("Topology output checksum mismatch: " + section.name);
    }
    store.meta = {
        ...store.meta,
        topologyRevision: policy.revision,
        reviewedParents: {
            ...store.meta.reviewedParents,
            ...Object.fromEntries(header.moves.map(m => [ m.code, m.to ]))
        }
    };
    const conflicts = new Map;
    for (const item of audit?.groups || []) {
        if (!Number.isSafeInteger(item.code) || item.code < 1 || item.code > store.meta.maxCode || conflicts.has(item.code)) throw Error("Invalid source-disagreement group");
        conflicts.set(item.code, item);
    }
    store.topologyReview = {
        policy: policy,
        header: header,
        conflicts: conflicts
    };
    return header;
}

export function topologyReviewNode(node, code, review) {
    if (!review) return node;
    const {policy: policy, header: header} = review;
    let out = node;
    if (node.ott === policy.group.ott) {
        out = {
            ...node,
            name: policy.group.name,
            scientific: policy.group.scientific,
            extinct: false,
            statusUnknown: false,
            statusEvidenceReviewed: true,
            topologySource: policy.sources[2],
            topologyNote: policy.group.note
        };
        delete out.statusProvisional;
        delete out.statusExplanation;
    } else if (header.moves.some(move => move.code === code && move.kind === "reviewed-clade")) out = {
        ...node,
        topologySource: policy.sources[2],
        topologyNote: policy.group.note
    }; else if (header.moves.some(move => move.code === code && move.kind === "source-backed-group-containment")) out = {
        ...node,
        topologySource: "https://tree.opentreeoflife.org/about/open-tree-of-life",
        topologyNote: "Положение группы уточнено по согласующимся данным таксономии и синтетического дерева OpenTree; это не оценка точной даты или прямого предка."
    };
    if (review.conflicts.has(code)) {
        const note = "Положение этой записи или её подгрупп расходится с синтетическим деревом OpenTree и требует проверки.";
        out = {
            ...out,
            topologyConflictNote: note,
            topologyNote: [ out.topologyNote, note ].filter(Boolean).join(" ")
        };
    }
    return out;
}