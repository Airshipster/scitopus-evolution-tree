export function reviewForVisual(store, node) {
    if (!node) return node;
    store.load();
    const alias = (store.meta.reviewedSynonyms || []).find(a => a.sourceId === node.id && a.name === node.scientific && a.recordId === node.pbdbId && a.accepted === node.aliasOf && node.hidden === true);
    const code = alias?.code || store.validCode(node.id);
    if (Number.isSafeInteger(node.virtualCode) && node.virtualCode !== code) {
        const fresh = code && store.node(code);
        if (fresh) return store.reviewNode(fresh, code);
        const copy = {
            ...node
        };
        for (const key of [ "virtualCode", "virtualStart", "virtualEnd", "virtualRow", "virtualComplete" ]) delete copy[key];
        return store.reviewNode(copy, code || undefined);
    }
    return store.reviewNode(node, code || undefined);
}