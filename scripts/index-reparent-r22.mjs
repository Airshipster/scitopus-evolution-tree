import fs from "node:fs";

import { createHash } from "node:crypto";

const from = "work/full-expanded-r21", dir = "work/full-expanded-r22";

const hash = f => createHash("sha256").update(fs.readFileSync(f)).digest("hex");

const policyFile = "data/taxon-review-r22.json", policy = JSON.parse(fs.readFileSync(policyFile));

const previous = JSON.parse(fs.readFileSync(from + "/manifest.json"));

const reviewInputHash = hash(from + "/manifest.json") + hash(policyFile) + hash("scripts/index-reparent-r22.mjs");

if (fs.existsSync(dir + "/manifest.json")) {
    const existing = JSON.parse(fs.readFileSync(dir + "/manifest.json"));
    if (existing.reviewInputHash === reviewInputHash) {
        console.log("R22 index current");
        process.exit(0);
    }
    throw Error("Preserve the existing R22 output before rebuilding changed inputs");
}

const ints = f => {
    const b = fs.readFileSync(f);
    return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};

const parents = ints(from + "/parents.bin"), oldRows = ints(from + "/rows.bin"), supp = ints(from + "/supp-ott.bin"), aliases = new Map((previous.reviewedSynonyms || []).map(a => [ a.code, a ]));

const changes = [];

for (let code = 1; code < parents.length; code++) {
    const alias = aliases.get(parents[code]);
    if (alias && code !== alias.code) {
        changes.push({
            code: code,
            from: alias.code,
            to: alias.targetCode,
            why: "Parent is reviewed synonym " + alias.name + "; attach directly to " + alias.accepted
        });
        parents[code] = alias.targetCode;
    }
}

const named = new Uint8Array(previous.maxCode + 1);

for (const code of oldRows) named[code] = 1;

const colors = new Uint8Array(previous.maxCode + 1);

for (let start = 1; start <= previous.maxCode; start++) {
    if (colors[start]) continue;
    let parent = start;
    const chain = [];
    while (parent && !colors[parent]) {
        colors[parent] = 1;
        chain.push(parent);
        parent = parents[parent];
    }
    if (parent && colors[parent] === 1) throw Error("R22 introduced a parent cycle " + JSON.stringify(chain.slice(chain.indexOf(parent))));
    for (const code of chain) colors[code] = 2;
}

const first = new Uint32Array(previous.maxCode + 1), next = new Uint32Array(previous.maxCode + 1);

for (let code = previous.maxCode; code >= 1; code--) {
    const parent = parents[code];
    if (parent) {
        next[code] = first[parent];
        first[parent] = code;
    }
}

const starts = new Uint32Array(previous.maxCode + 1), ends = new Uint32Array(previous.maxCode + 1), rows = new Uint32Array(previous.namedRows);

let size = 0, visited = 0;

function visit(code) {
    starts[code] = size;
    visited++;
    if (named[code]) rows[size++] = code;
    for (let child = first[code]; child; child = next[child]) visit(child);
    ends[code] = size;
}

visit(previous.root);

if (size !== oldRows.length) throw Error("R22 changed the number of named records " + size + " != " + oldRows.length);

if (visited !== previous.reachableNodes) throw Error("R22 changed reachable nodes " + visited + " != " + previous.reachableNodes);

for (const alias of aliases.values()) {
    if (parents[alias.code] !== alias.targetCode) throw Error("Synonym parent not attached to accepted node " + alias.name);
    for (const {code: code, from: from} of changes.filter(c => c.from === alias.code)) if (starts[code] < starts[alias.targetCode] || ends[code] > ends[alias.targetCode]) throw Error("Reparented child escaped accepted node " + alias.name);
}

fs.mkdirSync(dir, {
    recursive: true
});

const arrays = {
    "parents.bin": parents,
    "starts.bin": starts,
    "ends.bin": ends,
    "rows.bin": rows,
    "supp-ott.bin": supp
};

for (const [file, array] of Object.entries(arrays)) fs.writeFileSync(dir + "/" + file, Buffer.from(array.buffer, array.byteOffset, array.byteLength));

const meta = {
    ...previous,
    revision: 22,
    builtAt: (new Date).toISOString(),
    reviewInputHash: reviewInputHash,
    reviewChanges: changes.length + previous.reviewChanges,
    reviewedParents: {
        ...previous.reviewedParents,
        ...Object.fromEntries(changes.map(c => [ c.code, c.to ]))
    },
    source: previous.source + "; R22 descendants of reviewed synonyms attached to accepted taxa",
    taxonomicView: 22,
    hashes: Object.fromEntries(Object.keys(arrays).map(file => [ file, hash(dir + "/" + file) ]))
};

fs.writeFileSync(dir + "/manifest.json", JSON.stringify(meta));

fs.writeFileSync("work/index-reparent-r22.json", JSON.stringify({
    revision: policy.revision,
    reviewInputHash: reviewInputHash,
    sourceIndex: from,
    changedParents: changes.length,
    cycles: 0,
    lostNamedRecords: 0,
    changes: changes
}, null, 2));

console.log(JSON.stringify({
    revision: meta.revision,
    namedRows: size,
    reachableNodes: visited,
    changedParents: changes.length,
    reviewedSynonyms: aliases.size,
    lostNamedRecords: 0,
    cycles: 0
}));