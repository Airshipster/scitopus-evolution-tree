const portraitRanks = new Set([ "superfamily", "family", "subfamily", "tribe", "subtribe", "genus", "subgenus" ]);

const clean = s => String(s || "").toLowerCase().trim();

export function createAssetResolver(nodes) {
    const parents = new Map, byName = new Map;
    let primates;
    for (const n of nodes.values()) {
        parents.set(n.id, n.parent);
        byName.set(clean(n.scientific), n);
        if (n.scientific === "Primates") primates = n.id;
    }
    const below = (id, root) => {
        const seen = new Set;
        while (id && !seen.has(id)) {
            if (id === root) return true;
            seen.add(id);
            id = parents.get(id);
        }
        return false;
    };
    const cache = new WeakMap;
    return n => {
        const a = n.image;
        if (!a) return n.symbol || null;
        const sameGenus = a.name?.split(" ")[0] === n.scientific?.split(" ")[0];
        if (a.name === n.scientific || sameGenus || a.symbol) return a;
        if (!portraitRanks.has(n.rank) && !(primates && below(n.id, primates))) return n.symbol || null;
        let perImage = cache.get(a);
        if (!perImage) {
            perImage = new Map;
            cache.set(a, perImage);
        }
        if (perImage.has(n.id)) return perImage.get(n.id) || n.symbol || null;
        const representative = byName.get(clean(a.name)) || byName.get(clean(a.name?.split(" ").slice(0, 2).join(" ")));
        const verified = representative && representative.id !== n.id && below(representative.id, n.id);
        const result = verified ? {
            ...a,
            representative: true,
            representativeVerified: true,
            representativeTaxon: a.name,
            displayName: representative.name,
            representedGroup: n.name
        } : null;
        perImage.set(n.id, result);
        return result || n.symbol || null;
    };
}