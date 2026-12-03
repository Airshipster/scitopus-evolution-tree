import { placementWarningFor } from "./taxon-placement-r42.mjs";

export const routeStyle = value => value === "curve" ? "curve" : "step";

export const routeDashed = () => false;

export function uncertaintyNote(positions, id) {
    const child = positions?.get(id), node = child?.n;
    if (!node) return "";
    const warning = placementWarningFor(node);
    if (warning) return warning + (node.overviewUnresolvedRecord ? " Это запись источника; её статус и название могут требовать отдельной проверки." : "");
    if (!node.uncertain && !node.placementNote) return "";
    const name = node.name || node.scientific || "этого таксона", seen = new Set([ id ]);
    let current = child.parent, indirect = false;
    while (current && !seen.has(current)) {
        seen.add(current);
        const parent = positions.get(current);
        if (!parent) break;
        const n = parent.n, parentName = n?.name || n?.scientific;
        if (!n?.hidden && parentName) return "Положение «" + name + "» относительно " + (indirect ? "ближайшей показанной группы" : "группы") + " «" + parentName + "» указано условно; точная связь не подтверждена.";
        indirect = true;
        current = parent.parent;
    }
    return "Положение «" + name + "» на этой ветви указано условно; ближайшая родительская группа здесь не названа.";
}

export function hiddenUncertaintyNote(positions, id) {
    const start = positions?.get(id);
    if (!start?.n) return "";
    let current = start.n.hidden ? start : positions.get(start.parent), seen = new Set;
    const notes = [];
    while (current?.n?.hidden && !seen.has(current.id)) {
        seen.add(current.id);
        const n = current.n;
        if (n.uncertain || n.placementNote) {
            const names = [], queue = [ ...current.children || [] ], visited = new Set([ current.id ]);
            let steps = 0;
            while (queue.length && names.length < 3 && steps++ < 32) {
                const p = positions.get(queue.shift());
                if (!p || visited.has(p.id)) continue;
                visited.add(p.id);
                if (p.n?.hidden) {
                    queue.push(...p.children || []);
                    continue;
                }
                const name = p.n?.name || p.n?.scientific;
                if (name && !names.includes(name)) names.push(name);
            }
            if (!names.length && !start.n.hidden) {
                const name = start.n.name || start.n.scientific;
                if (name) names.push(name);
            }
            const subject = n.name || n.scientific, groups = names.length ? " (видимые группы: " + names.map(name => "«" + name + "»").join(", ") + ")" : "";
            const text = (current === start ? "Скрытая" : "Предыдущая скрытая") + " развилка" + (subject ? " «" + subject + "»" : "") + groups + " показана условно.";
            const explanation = String(n.placementNote || n.note || "").trim();
            notes.push(text + (explanation ? " " + explanation : ""));
        }
        current = positions.get(current.parent);
    }
    return notes.join(" ");
}

const line = (id, depth, a, b, kind, extra = {}) => ({
    id: id,
    depth: depth,
    a: a,
    b: b,
    c1: a,
    c2: b,
    kind: kind,
    ...extra
});

export function treeRoutes(positions, {style: style = "step", rootId: rootId = "life", continues: continues = () => false} = {}) {
    const routes = [], byId = new Map, incoming = new Map, trunks = new Map;
    style = routeStyle(style);
    const add = r => {
        routes.push(r);
        if (!byId.has(r.id)) byId.set(r.id, []);
        byId.get(r.id).push(r);
        return r;
    };
    for (const parent of positions.values()) {
        if (parent.contextAncestor) continue;
        const children = (parent.children || []).map(id => positions.get(id)).filter(Boolean), ports = [], selectionPorts = [];
        for (const child of children) {
            const inset = Math.max(0, Math.min((child.bandBottom - child.bandTop) * .08, Math.min(child.y - child.bandTop, child.bandBottom - child.y) * .5)), low = child.bandTop + inset, high = child.bandBottom - inset;
            const y = style === "curve" ? Math.max(low, Math.min(high, parent.y)) : child.y, anchor = parent.x, a = {
                x: anchor,
                y: y
            }, b = {
                x: child.x,
                y: child.y
            }, dx = b.x - a.x;
            const r = style === "curve" ? {
                id: child.id,
                depth: child.depth,
                a: a,
                b: b,
                c1: {
                    x: a.x + dx * .25,
                    y: a.y
                },
                c2: {
                    x: b.x - dx * .25,
                    y: b.y
                },
                kind: "branch",
                parent: parent.id
            } : line(child.id, child.depth, a, b, "branch", {
                parent: parent.id
            });
            incoming.set(child.id, add(r));
            (child.n.selectionBranch && !parent.n.selectionBranch ? selectionPorts : ports).push(y);
        }
        if (ports.length) {
            const low = Math.min(parent.y, ...ports), high = Math.max(parent.y, ...ports);
            if (high - low > 1e-9) trunks.set(parent.id, add(line(parent.id, parent.depth, {
                x: parent.x,
                y: low
            }, {
                x: parent.x,
                y: high
            }, "trunk")));
        }
        if (selectionPorts.length) {
            const low = Math.min(parent.y, ...selectionPorts), high = Math.max(parent.y, ...selectionPorts);
            if (high - low > 1e-9) add(line(parent.id, parent.depth, {
                x: parent.x,
                y: low
            }, {
                x: parent.x,
                y: high
            }, "trunk"));
        }
        if (continues(parent, rootId)) add(line(parent.id, parent.depth, {
            x: parent.x,
            y: parent.y
        }, {
            x: parent.endX,
            y: parent.y
        }, "continuation"));
    }
    return {
        routes: routes,
        byId: byId,
        incoming: incoming,
        trunks: trunks,
        style: style
    };
}

export function focusRoutes(scene, positions, id) {
    const out = [], seen = new Set;
    let current = id;
    for (const r of scene.byId.get(id) || []) if (r.kind === "continuation") out.push(r);
    while (current && !seen.has(current)) {
        seen.add(current);
        const edge = scene.incoming.get(current);
        if (!edge) break;
        out.push(edge);
        const parent = positions.get(edge.parent);
        if (!parent) break;
        if (Math.abs(parent.y - edge.a.y) > 1e-9) out.push(line(parent.id, parent.depth, {
            x: edge.a.x,
            y: parent.y
        }, edge.a, "trunk"));
        if (edge.a.x !== parent.x) out.push(line(parent.id, parent.depth, {
            x: parent.x,
            y: parent.y
        }, {
            x: edge.a.x,
            y: parent.y
        }, "continuation"));
        current = parent.id;
    }
    return out;
}

export function routeHit(hits, current = null, radius = 6) {
    const nearest = new Map;
    for (const h of hits) if (h.distance <= radius + 1.5 && (!nearest.has(h.id) || nearest.get(h.id).distance > h.distance)) nearest.set(h.id, h);
    const sorted = [ ...nearest.values() ].sort((a, b) => a.distance - b.distance || b.depth - a.depth || String(a.id).localeCompare(String(b.id))), best = sorted.find(h => h.distance <= radius), old = nearest.get(current);
    if (old && (!best || best.distance + 1.5 >= old.distance)) return old;
    return best || null;
}

export function stableBox(x, y, boxes, current, pad = 2) {
    const inside = (b, p) => x >= b.x - p && x <= b.x + b.w + p && y >= b.y - p && y <= b.y + b.h + p;
    return boxes.find(b => b.id === current && inside(b, pad)) || boxes.find(b => inside(b, 0)) || null;
}