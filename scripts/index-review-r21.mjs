import fs from "node:fs";

import { createHash } from "node:crypto";

import { TreeStore } from "./tree-store.mjs";

import { References } from "./references.mjs";

import { ExpandedStore } from "./expanded-store-r7.mjs";

const from = "work/full-expanded-r7", dir = "work/full-expanded-r21";

const hash = f => createHash("sha256").update(fs.readFileSync(f)).digest("hex");

const policyFile = "data/taxon-review-r21.json", review = JSON.parse(fs.readFileSync(policyFile));

const base = JSON.parse(fs.readFileSync(from + "/manifest.json"));

const reviewInputHash = hash(from + "/manifest.json") + hash(policyFile) + hash("scripts/index-review-r21.mjs");

if (fs.existsSync(dir + "/manifest.json")) {
    const previous = JSON.parse(fs.readFileSync(dir + "/manifest.json"));
    if (previous.reviewInputHash === reviewInputHash) {
        console.log("R21 index current");
        process.exit(0);
    }
    throw Error("Preserve the existing R21 output before rebuilding changed inputs");
}

const catalog = JSON.parse(fs.readFileSync("work/catalog.json"));

const trees = new TreeStore(process.cwd());

trees.bind(catalog);

const store = new ExpandedStore(process.cwd(), trees, new References(process.cwd()));

store.load();

const ints = f => {
    const b = fs.readFileSync(f);
    return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};

const oldRows = ints(from + "/rows.bin"), oldParents = ints(from + "/parents.bin"), supp = ints(from + "/supp-ott.bin");

const oldNamed = new Uint8Array(base.maxCode + 1);

for (const code of oldRows) oldNamed[code] = 1;

const dinosaur = store.validCode("dinosaurs"), birds = store.validCode("birds"), vertebrates = store.validCode("vertebrates");

const oldWithin = (code, root) => !!code && store.ends[code] > store.starts[code] && store.starts[code] >= store.starts[root] && store.ends[code] <= store.ends[root];

const taxonomyNames = trees.db.prepare("SELECT id FROM taxa WHERE name=? COLLATE NOCASE");

const rawRecords = JSON.parse(fs.readFileSync("work/pbdb-dinosauria.json")).records;

const byPaleoId = new Map(rawRecords.map(row => [ row.oid, row ]));

const byScientific = new Map(rawRecords.map(row => [ row.nam, row ]));

const coreByName = new Map(catalog.nodes.filter(node => !node.hidden).map(node => [ node.scientific, node ]));

const paleoCodes = {
    ...base.paleoCodes
}, paleoByCode = {
    ...base.paleoByCode || {}
}, paleoRecordByCode = {}, paleoSourceOnly = [];

const owners = new Map, identityChoices = [], assignments = new Map;

let nextCode = base.maxCode, sourceOnlyCount = 0, reusedSourceOnly = 0, duplicateSources = 0;

function taxonomyCandidates(name, root) {
    return [ ...new Set(taxonomyNames.all(name).map(row => store.validCode("ott" + row.id))) ].filter(code => oldWithin(code, root) && store.node(code)?.scientific === name);
}

function parentByLabel(name) {
    if (!name) return 0;
    const core = catalog.nodes.find(node => !node.hidden && node.scientific === name && [ "dinosaurs", "birds" ].includes(node.group));
    if (core) return store.validCode(core.id);
    const source = byScientific.get(name);
    if (source) return assignments.get(source.oid) || 0;
    const candidates = taxonomyCandidates(name, dinosaur);
    return candidates.length === 1 ? candidates[0] : 0;
}

function sourceNode(row, reason) {
    const code = ++nextCode, sourceId = "pbdb" + row.oid.split(":").at(-1);
    paleoByCode[code] = sourceId;
    paleoSourceOnly.push(code);
    owners.set(code, row.oid);
    if (reason === "duplicate") duplicateSources++; else sourceOnlyCount++;
    return code;
}

for (const row of rawRecords) {
    const id = "pbdb" + row.oid.split(":").at(-1), oldCode = base.paleoCodes[id] || 0;
    const oldNode = oldCode ? store.node(oldCode) : null;
    const candidates = taxonomyCandidates(row.nam, dinosaur);
    let code = oldWithin(oldCode, dinosaur) && oldNode?.scientific === row.nam ? oldCode : 0;
    if (!code && candidates.length === 1) code = candidates[0];
    if (!code && oldCode && base.paleoByCode?.[oldCode] === id && oldNode?.scientific === row.nam) {
        code = oldCode;
        reusedSourceOnly++;
    }
    if (!code && candidates.length > 1 && candidates.includes(oldCode)) code = oldCode;
    if (code && owners.has(code)) {
        const original = owners.get(code);
        if (original !== row.oid) {
            code = sourceNode(row, "duplicate");
            identityChoices.push({
                id: id,
                name: row.nam,
                from: oldCode,
                to: code,
                reason: "One PBDB record per reviewed node"
            });
        }
    }
    if (!code) {
        code = sourceNode(row, "unmatched");
        identityChoices.push({
            id: id,
            name: row.nam,
            from: oldCode,
            to: code,
            reason: candidates.length ? "Ambiguous or conflicting source identity" : "No matching dinosaur taxon in OTT"
        });
    }
    owners.set(code, row.oid);
    assignments.set(row.oid, code);
    paleoCodes[id] = code;
    paleoRecordByCode[code] = row.oid;
}

const parents = new Uint32Array(nextCode + 1);

parents.set(oldParents);

const named = new Uint8Array(nextCode + 1);

for (const code of oldRows) named[code] = 1;

for (const code of paleoSourceOnly) named[code] = 1;

const changes = [], record = (code, parent, why) => {
    if (!code || !parent || code === parent) throw Error("Invalid reviewed parent " + JSON.stringify({
        code: code,
        parent: parent,
        why: why
    }));
    if (parents[code] !== parent) {
        changes.push({
            code: code,
            from: parents[code],
            to: parent,
            why: why
        });
        parents[code] = parent;
    }
};

let fossilContainerRepairs = 0, modernBirdPlacementsRetained = 0, missingParents = 0;

const unresolvedPaleoParents = [];

for (const row of rawRecords) {
    const code = assignments.get(row.oid), parentRow = byPaleoId.get(row.par), labelCode = parentByLabel(row.prl), parentCode = parentRow ? assignments.get(parentRow.oid) : labelCode || dinosaur;
    if (code === dinosaur) continue;
    const core = coreByName.get(row.nam), ott = trees.byName.get(row.nam)?.id;
    const flags = ott ? trees.byOtt.get(ott)?.flags || "" : "";
    const confirmedBird = row.ext === "1" && oldWithin(code, birds) && code <= base.maxSynth && !core?.extinct && !/(?:^|,)extinct(?:,|$)/.test(flags);
    if (confirmedBird) {
        modernBirdPlacementsRetained++;
        continue;
    }
    if (!parentRow && !labelCode) {
        missingParents++;
        unresolvedPaleoParents.push({
            code: code,
            recordId: row.oid,
            name: row.nam,
            parentId: row.par || null,
            parentName: row.prl || null
        });
    }
    if (parentCode && parentCode !== code) {
        record(code, parentCode, "PBDB parent ID " + (row.par || "root"));
        if (oldWithin(code, dinosaur) && !oldWithin(parentCode, dinosaur)) fossilContainerRepairs++;
    }
}

for (const [name, code] of Object.entries(base.paleoCodes)) {
    if (!paleoCodes[name] && code <= base.maxCode && base.paleoByCode?.[code]) paleoCodes[name] = code;
}

const resolve = name => {
    const core = catalog.nodes.find(node => !node.hidden && node.scientific === name && [ "dinosaurs", "birds" ].includes(node.group));
    if (core) return store.validCode(core.id);
    const row = byScientific.get(name), sourceCode = row ? assignments.get(row.oid) : 0;
    if (sourceCode && oldWithin(sourceCode, vertebrates)) return sourceCode;
    const candidates = taxonomyCandidates(name, vertebrates);
    if (candidates.length === 1) return candidates[0];
    if (sourceCode && paleoByCode[sourceCode]) return sourceCode;
    throw Error("Unresolved reviewed source identity " + JSON.stringify({
        name: name,
        sourceCode: sourceCode,
        candidates: candidates
    }));
};

const synonymRecords = review.synonymRecords.map(alias => {
    const raw = byPaleoId.get(alias.recordId), code = raw && assignments.get(raw.oid), targetCode = resolve(alias.accepted);
    if (!raw || raw.nam !== alias.name || !code || !targetCode || code === targetCode) throw Error("Invalid reviewed synonym " + JSON.stringify({
        alias: alias,
        raw: raw?.nam,
        code: code,
        targetCode: targetCode
    }));
    record(code, targetCode, "Reviewed synonym " + alias.recordId + " = " + alias.accepted);
    const id = "pbdb" + raw.oid.split(":").at(-1);
    paleoCodes[id] = targetCode;
    paleoCodes[alias.name] = targetCode;
    return {
        ...alias,
        code: code,
        targetCode: targetCode,
        sourceId: id,
        source: alias.source || review.sources.synonymReview
    };
});

const stem = review.avianStem.map(scientific => ({
    scientific: scientific,
    code: resolve(scientific)
}));

if (stem.some(item => !item.code)) throw Error("Missing reviewed avian stem " + JSON.stringify(stem.filter(item => !item.code)));

for (let i = 1; i < stem.length; i++) record(stem[i].code, stem[i - 1].code, "Reviewed avian stem");

const saurischiaCode = resolve("Saurischia");

record(saurischiaCode, dinosaur, "Reviewed Saurischia ancestor of living birds");

record(stem[0].code, saurischiaCode, "Theropoda nested within Saurischia");

const livingAncestors = [ {
    scientific: "Dinosauria",
    code: dinosaur
}, {
    scientific: "Saurischia",
    code: saurischiaCode
} ];

const colors = new Uint8Array(nextCode + 1);

for (let start = 1; start <= nextCode; start++) {
    if (colors[start]) continue;
    let parent = start;
    const chain = [];
    while (parent && !colors[parent]) {
        colors[parent] = 1;
        chain.push(parent);
        parent = parents[parent];
    }
    if (parent && colors[parent] === 1) throw Error("Review introduced a cycle " + JSON.stringify(chain.slice(chain.indexOf(parent))));
    for (const code of chain) colors[code] = 2;
}

const first = new Uint32Array(nextCode + 1), next = new Uint32Array(nextCode + 1);

for (let code = nextCode; code >= 1; code--) {
    const parent = parents[code];
    if (parent) {
        next[code] = first[parent];
        first[parent] = code;
    }
}

const starts = new Uint32Array(nextCode + 1), ends = new Uint32Array(nextCode + 1), rows = new Uint32Array(nextCode + 1);

let size = 0, visited = 0;

function visit(code) {
    starts[code] = size;
    visited++;
    if (named[code]) rows[size++] = code;
    for (let child = first[code]; child; child = next[child]) visit(child);
    ends[code] = size;
}

visit(base.root);

for (const code of oldRows) if (ends[code] <= starts[code]) throw Error("Lost named record " + code);

if (size !== oldRows.length + sourceOnlyCount + duplicateSources) throw Error("Unexpected named-record count " + size);

for (const row of rawRecords) {
    const code = assignments.get(row.oid);
    if (!oldWithin(code, dinosaur) && !(starts[code] >= starts[dinosaur] && ends[code] <= ends[dinosaur])) throw Error("Dinosaur source record escaped Dinosauria " + row.oid);
}

fs.mkdirSync(dir, {
    recursive: true
});

const arrays = {
    "parents.bin": parents,
    "starts.bin": starts,
    "ends.bin": ends,
    "rows.bin": rows.subarray(0, size),
    "supp-ott.bin": supp
};

for (const [file, array] of Object.entries(arrays)) fs.writeFileSync(dir + "/" + file, Buffer.from(array.buffer, array.byteOffset, array.byteLength));

const extinctClades = review.extinctClades.map(scientific => ({
    scientific: scientific,
    code: resolve(scientific)
})).filter(item => item.code);

const meta = {
    ...base,
    maxCode: nextCode,
    namedRows: size,
    reachableNodes: visited,
    paleoCodes: paleoCodes,
    paleoByCode: paleoByCode,
    paleoRecordByCode: paleoRecordByCode,
    paleoSourceOnly: paleoSourceOnly,
    unresolvedPaleoParents: unresolvedPaleoParents,
    reviewedSynonyms: synonymRecords,
    revision: 21,
    builtAt: (new Date).toISOString(),
    reviewInputHash: reviewInputHash,
    reviewedStem: stem,
    reviewedLivingAncestors: livingAncestors,
    reviewedExtinctClades: extinctClades,
    reviewChanges: changes.length,
    reviewedParents: Object.fromEntries(changes.map(item => [ item.code, item.to ])),
    source: base.source + "; R21 stable PBDB identities, reviewed avian stem and fossil containers",
    hashes: Object.fromEntries(Object.keys(arrays).map(file => [ file, hash(dir + "/" + file) ]))
};

fs.writeFileSync(dir + "/manifest.json", JSON.stringify(meta));

fs.writeFileSync("work/index-review-r21.json", JSON.stringify({
    reviewInputHash: reviewInputHash,
    changes: changes,
    stem: stem,
    extinctClades: extinctClades,
    synonymRecords: synonymRecords,
    identityChoices: identityChoices,
    fossilContainerRepairs: fossilContainerRepairs,
    sourceOnlyCount: sourceOnlyCount,
    reusedSourceOnly: reusedSourceOnly,
    duplicateSources: duplicateSources,
    modernBirdPlacementsRetained: modernBirdPlacementsRetained,
    missingParents: missingParents,
    unresolvedPaleoParents: unresolvedPaleoParents,
    livingAncestors: livingAncestors,
    originalNamedRows: oldRows.length,
    namedRows: size,
    addedNamedRows: size - oldRows.length,
    lost: 0,
    cycles: 0
}, null, 2));

console.log(JSON.stringify({
    namedRows: size,
    addedNamedRows: size - oldRows.length,
    changes: changes.length,
    synonymAliases: synonymRecords.length,
    fossilContainerRepairs: fossilContainerRepairs,
    sourceOnlyCount: sourceOnlyCount,
    reusedSourceOnly: reusedSourceOnly,
    duplicateSources: duplicateSources,
    modernBirdPlacementsRetained: modernBirdPlacementsRetained,
    missingParents: missingParents,
    stemRecords: stem.length,
    extinctAnchors: extinctClades.length,
    livingAncestors: livingAncestors.length,
    lost: 0,
    cycles: 0
}));