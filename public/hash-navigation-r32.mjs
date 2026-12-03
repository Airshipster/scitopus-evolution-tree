export function createHashNavigation({readHash: readHash, lookup: lookup, load: load, remember: remember, openGroup: openGroup, openTaxon: openTaxon, closeTaxon: closeTaxon, onError: onError}) {
    let serial = 0;
    return async function applyHash() {
        const request = ++serial, originalHash = readHash(), params = new URLSearchParams(originalHash.slice(1));
        const group = params.get("group"), id = params.get("taxon"), resolved = new Map;
        const current = () => request === serial && readHash() === originalHash;
        for (const key of new Set([ group, id ].filter(Boolean))) {
            if (lookup(key)) {
                resolved.set(key, key);
                continue;
            }
            try {
                const node = await load(key);
                if (!current()) return;
                if (node?.id) {
                    remember(node);
                    resolved.set(key, node.id);
                }
            } catch (error) {
                if (!current()) return;
                onError?.(error, key);
            }
        }
        if (!current()) return;
        const groupId = resolved.get(group) || group, taxonId = resolved.get(id) || id;
        if (groupId && lookup(groupId)) openGroup(groupId);
        if (taxonId && lookup(taxonId)) openTaxon(taxonId); else closeTaxon();
    };
}