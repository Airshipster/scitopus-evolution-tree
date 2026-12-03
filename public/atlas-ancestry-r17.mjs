export function withAncestry(g, lineage, scope) {
    const chain = lineage?.nodes;
    if (!lineage?.complete || !chain?.length || chain.at(-1).id !== scope || chain.length < 2 || !g.positions.has(scope)) return g;
    const focal = g.positions.get(scope);
    for (const p of g.positions.values()) p.depth += chain.length - 1;
    let child = focal;
    for (let i = chain.length - 2; i >= 0; i--) {
        const n = {
            ...chain[i],
            children: [ child.id ]
        }, sourceAge = n.layoutAge > 0 ? n.layoutAge : n.age > 0 ? n.age : null, age = Math.max(sourceAge ?? child.age * 1.12, child.age), x = g.scaleAge(age), p = {
            id: n.id,
            n: n,
            parent: i ? chain[i - 1].id : null,
            children: [ child.id ],
            age: age,
            endAge: age,
            x: x,
            originX: x,
            endX: x,
            y: focal.y,
            depth: i,
            bandTop: focal.bandTop,
            bandBottom: focal.bandBottom,
            lo: focal.lo,
            hi: focal.hi,
            contextAncestor: true,
            contextAgeEstimated: sourceAge === null || age !== sourceAge
        };
        child.parent = p.id;
        g.positions.set(p.id, p);
        child = p;
    }
    Object.assign(g, {
        contextLayout: "rail",
        contextRootId: chain[0].id,
        contextScope: scope,
        contextNodes: chain.slice(0, -1),
        scopeNamed: [ ...g.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor).length
    });
    return g;
}

export function ancestryIds(positions, id) {
    const out = [], seen = new Set;
    while (id && !seen.has(id)) {
        seen.add(id);
        const p = positions.get(id);
        if (!p) break;
        out.push(id);
        id = p.parent;
    }
    return out;
}

export function focalAxisAges(g, defaults) {
    return g.contextNodes ? [ ...new Set([ g.maxAge, ...defaults.filter(a => a >= 0 && a <= g.maxAge) ]) ].sort((a, b) => b - a) : defaults;
}