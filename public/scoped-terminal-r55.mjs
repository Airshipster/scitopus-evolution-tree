const terminalRanks = new Set([ "species", "subspecies", "variety", "form", "strain" ]);

export function terminalRows(nodes, scope, {complete: complete = false, capacity: capacity = 22} = {}) {
    const root = nodes.get(scope);
    if (!complete || !root || scope === "life") return null;
    const direct = [], pending = [ ...root.children || [] ].reverse(), seen = new Set;
    while (pending.length) {
        const id = pending.pop();
        if (seen.has(id)) return null;
        seen.add(id);
        const n = nodes.get(id);
        if (!n) continue;
        if (n.hidden) pending.push(...(n.children || []).slice().reverse()); else direct.push(n);
    }
    if (direct.length <= capacity) return null;
    if (direct.some(n => n.hidden || !(terminalRanks.has(n.rank) || n.rank === "no rank" && !(n.descendantTotal > 0) && !n.children?.length))) return null;
    return direct.map((n, index) => ({
        n: n,
        index: index
    })).sort((a, b) => Number(!b.n.extinct && !b.n.statusUnknown && !b.n.statusProvisional) - Number(!a.n.extinct && !a.n.statusUnknown && !a.n.statusProvisional) || a.index - b.index).map(x => x.n);
}

export function terminalWindow(nodes, scope, rows, window = null) {
    const total = rows.length, start = Math.max(0, Math.min(total - 1, window?.start || 0)), end = Math.max(start + 1, Math.min(total, window?.end ?? 120)), visible = rows.slice(start, end), out = new Map;
    const root = nodes.get(scope);
    out.set(scope, {
        ...root,
        children: visible.map(n => n.id)
    });
    visible.forEach((n, i) => out.set(n.id, {
        ...n,
        children: [],
        terminalRow: start + i,
        overviewHasMore: !!(n.descendantTotal > 0 || n.children?.length),
        overviewRemaining: n.descendantTotal || 0
    }));
    out.majorOverview = true;
    out.terminalWindow = {
        start: start,
        end: end,
        total: total,
        step: 90,
        origin: 154
    };
    return out;
}

export function terminalPageWindow(nodes, scope, page) {
    if (!Number.isInteger(page.offset) || page.offset < 0 || !Number.isInteger(page.total) || !Number.isInteger(page.terminalCount) || page.terminalCount < 1 || page.offset + page.terminalCount > page.total) return null;
    const rows = page.nodes.filter(n => n.id !== scope && Number.isInteger(n.terminalRow)), root = nodes.get(scope);
    if (!root || rows.filter(n => !n.hidden).length !== page.terminalCount) return null;
    const out = new Map([ [ scope, {
        ...root,
        children: []
    } ] ]);
    for (const n of rows) out.set(n.id, {
        ...n,
        children: []
    });
    for (const n of rows) {
        const parent = out.get(n.parent);
        if (!parent) return null;
        parent.children.push(n.id);
    }
    out.majorOverview = true;
    out.terminalWindow = {
        start: page.offset,
        end: page.offset + page.terminalCount,
        total: page.total,
        step: 90,
        origin: 154
    };
    return out;
}

export function placeTerminalRows(g, scope, window) {
    const root = g.positions.get(scope);
    if (!root) return g;
    const {total: total, step: step, origin: origin} = window, last = origin + (total - 1) * step;
    root.y = 64;
    root.bandTop = root.lo = 48;
    root.bandBottom = root.hi = last + step;
    for (const p of g.positions.values()) {
        if (p.id === scope) continue;
        const y = origin + p.n.terminalRow * step;
        p.y = y;
        p.bandTop = p.lo = y - step / 2;
        p.bandBottom = p.hi = y + step / 2;
    }
    const low = root.y, high = last;
    g.height = last + step;
    g.laneRange = {
        low: low,
        high: high,
        span: Math.max(1, high - low),
        middle: (low + high) / 2
    };
    g.terminalWindow = window;
    return g;
}