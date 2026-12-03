export function balancedOverview(root, {limit: limit, children: children, isNamed: isNamed, size: size, preferred: preferred = () => false, seeds: seeds = []}) {
    const budget = Math.max(2, Math.floor(limit) || 600), chosen = [ root ], seen = new Set([ root ]);
    let named = Number(isNamed(root));
    for (const c of seeds) {
        if (seen.has(c) || named + Number(isNamed(c)) > budget) continue;
        seen.add(c);
        chosen.push(c);
        named += Number(isNamed(c));
    }
    let frontier = [ ...chosen ];
    const visibleChildren = parent => {
        const out = [], pending = [ ...children(parent) ], visited = new Set;
        for (let i = 0; i < pending.length; i++) {
            const c = pending[i];
            if (visited.has(c)) continue;
            visited.add(c);
            if (isNamed(c)) out.push(c); else for (const ch of children(c)) pending.push(ch);
        }
        return out;
    };
    const sample = (items, count) => {
        if (!count) return [];
        if (count >= items.length) return items;
        const selected = new Set, add = c => {
            if (selected.size < count) selected.add(c);
        };
        const anchors = items.filter(preferred), anchorCount = Math.min(anchors.length, Math.ceil(count / 2));
        for (let i = 0; i < anchorCount; i++) add(anchors[Math.floor((i + .5) * anchors.length / anchorCount)]);
        const large = items.slice().sort((a, b) => size(b) - size(a) || a - b), largeCount = Math.max(1, Math.floor(count / 4));
        for (let i = 0; i < largeCount; i++) add(large[i]);
        const available = items.filter(c => !selected.has(c)), rest = count - selected.size;
        for (let i = 0; i < rest; i++) add(available[Math.floor((i + .5) * available.length / rest)]);
        return items.filter(c => selected.has(c));
    };
    while (frontier.length && named < budget) {
        const groups = frontier.map(c => visibleChildren(c).filter(ch => !seen.has(ch))).filter(a => a.length), remaining = budget - named;
        if (!groups.length) break;
        const quotas = new Array(groups.length).fill(0);
        let slots = remaining, active = groups.map((_, i) => i);
        while (slots && active.length) {
            if (slots < active.length) {
                for (let i = 0; i < slots; i++) quotas[active[Math.floor((i + .5) * active.length / slots)]]++;
                slots = 0;
                break;
            }
            const share = Math.floor(slots / active.length);
            for (const i of active) {
                const n = Math.min(share, groups[i].length - quotas[i]);
                quotas[i] += n;
                slots -= n;
            }
            active = active.filter(i => quotas[i] < groups[i].length);
        }
        const next = [];
        for (let i = 0; i < groups.length; i++) for (const c of sample(groups[i], quotas[i])) {
            if (seen.has(c)) continue;
            seen.add(c);
            chosen.push(c);
            next.push(c);
            named++;
        }
        frontier = next;
    }
    return {
        codes: chosen,
        named: named
    };
}