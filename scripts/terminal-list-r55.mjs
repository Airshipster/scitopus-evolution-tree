const ranks = new Set([ "species", "subspecies", "variety", "form", "strain" ]);

function sourceRank(store, c) {
    const coreId = store.meta.coreByCode[c];
    let core = coreId && store.trees.coreMap.get(coreId);
    let row;
    if (c <= store.meta.maxSynth) row = store.trees.synById.get(c); else if (c <= store.meta.maxSynth + store.supp.length) row = store.trees.byOtt.get(store.supp[c - store.meta.maxSynth - 1]);
    if (!core && row) core = store.trees.ottCore?.get(row.ott ?? row.id);
    return core?.rank || row?.rank || "no rank";
}

export function terminalIndex(store, id) {
    store.load();
    const root = store.validCode(id);
    if (!root) return null;
    store.terminalIndexes ??= new Map;
    if (store.terminalIndexes.has(root)) return store.terminalIndexes.get(root);
    const codes = [], pending = [ ...store.childrenCodes(root) ].reverse(), seen = new Set;
    let bad;
    while (pending.length) {
        const c = pending.pop();
        if (seen.has(c)) {
            bad = c;
            break;
        }
        seen.add(c);
        if (store.rows[store.starts[c]] !== c || store.synonymByCode?.has(c)) {
            if (!store.node(c)?.hidden) {
                bad = c;
                break;
            }
            const children = store.childrenCodes(c);
            for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
            continue;
        }
        const rank = sourceRank(store, c);
        if (!(ranks.has(rank) || rank === "no rank" && store.ends[c] - store.starts[c] === 1)) {
            bad = c;
            break;
        }
        codes.push(c);
    }
    const eligible = codes.length > 0 && bad === undefined, index = {
        root: root,
        codes: eligible ? codes : [],
        eligible: eligible,
        reason: bad === undefined ? "empty" : sourceRank(store, bad)
    };
    store.terminalIndexes.set(root, index);
    if (store.terminalIndexes.size > 12) store.terminalIndexes.delete(store.terminalIndexes.keys().next().value);
    return index;
}

export function terminalPage(store, id, offset = 0, limit = 120) {
    const index = terminalIndex(store, id);
    if (!index) return null;
    const root = store.node(index.root);
    if (!root || root.id !== id || !index.eligible) return {
        scopeId: id,
        eligible: false,
        reason: root?.id !== id ? "alias" : index.reason,
        total: 0,
        nodes: []
    };
    const total = index.codes.length;
    offset = Math.max(0, Math.min(Math.max(0, total - 1), Math.floor(offset) || 0));
    limit = Math.max(1, Math.min(160, Math.floor(limit) || 120));
    const selected = index.codes.slice(offset, offset + limit), rowByCode = new Map(selected.map((c, i) => [ c, offset + i ]));
    return store.batch(index.root, selected, {
        offset: offset,
        total: total,
        terminalCount: selected.length,
        eligible: true,
        nodesFor: (c, n) => {
            if (c === index.root) return {};
            const first = selected.find(code => store.starts[code] >= store.starts[c] && store.ends[code] <= store.ends[c]), row = rowByCode.get(c) ?? rowByCode.get(first);
            return {
                terminalRow: row,
                descendantTotal: Math.max(0, store.ends[c] - store.starts[c] - 1),
                overviewHasMore: !n.hidden && store.ends[c] - store.starts[c] > 1
            };
        }
    });
}