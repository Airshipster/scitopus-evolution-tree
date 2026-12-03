import { layoutTree, isClade } from "./life-map-r5.mjs";

export const ROW = 52, COLUMN = 192, MAX_SCROLL = 8e6;

export function scrollAxis(logical, viewport) {
    const physical = Math.max(viewport, Math.min(MAX_SCROLL, logical)), range = Math.max(0, logical - viewport);
    return {
        physical: physical,
        factor: range / Math.max(1, physical - viewport) || 1
    };
}

export function virtualGeometry(batch, maxAge, mode, layout = layoutTree) {
    const nodes = new Map(batch.nodes.map(n => [ n.id, {
        ...n,
        children: []
    } ]));
    for (const n of nodes.values()) if (n.parent && nodes.has(n.parent)) nodes.get(n.parent).children.push(n.id);
    for (const n of nodes.values()) if (!n.children.length && n.virtualEnd - n.virtualStart > 1) n.children.push("@outside-window");
    const g = layout(nodes, batch.scopeId, maxAge, mode);
    for (const p of g.positions.values()) {
        p.y = 64 + (p.n.virtualRow - batch.start) * ROW;
        p.bandTop = 48 + (p.n.virtualStart - batch.start) * ROW;
        p.bandBottom = 48 + (p.n.virtualEnd - batch.start) * ROW;
        p.lo = p.bandTop;
        p.hi = p.bandBottom;
        p.hasLivingDescendant = isClade(p.n) && !p.n.extinct && !p.n.statusUnknown && p.n.virtualEnd - p.n.virtualStart > 1;
    }
    g.height = 96 + batch.total * ROW;
    g.expandedRows = batch.total;
    g.virtual = true;
    return g;
}

export function visibleRow(scroll, origin, vertical = false) {
    return Math.max(0, Math.floor((scroll - origin - 64 * (vertical ? COLUMN / ROW : 1)) / (vertical ? COLUMN : ROW)));
}

export function contains(box, other, pad = 3) {
    return box.x < other.x + other.w + pad && box.x + box.w + pad > other.x && box.y < other.y + other.h + pad && box.y + box.h + pad > other.y;
}

export function labelPlacement(anchor, width, height, occupied, viewport) {
    const options = [ {
        x: anchor.x + 10,
        y: anchor.y - height / 2
    }, {
        x: anchor.x - width - 10,
        y: anchor.y - height / 2
    }, {
        x: anchor.x + 10,
        y: anchor.y + 8
    }, {
        x: anchor.x + 10,
        y: anchor.y - height - 8
    }, {
        x: anchor.x - width - 10,
        y: anchor.y - height * 1.5 - 8
    }, {
        x: anchor.x - width - 10,
        y: anchor.y + height * .5 + 8
    }, {
        x: anchor.x + 10,
        y: anchor.y - height * 1.5 - 8
    }, {
        x: anchor.x + 10,
        y: anchor.y + height * .5 + 8
    }, {
        x: anchor.x - width / 2,
        y: anchor.y - height - 10
    }, {
        x: anchor.x - width / 2,
        y: anchor.y + 10
    } ];
    return options.map(b => ({
        ...b,
        w: width,
        h: height
    })).find(b => b.x >= 5 && b.y >= 36 && b.x + b.w <= viewport.w - 8 && b.y + b.h <= viewport.h - 8 && !occupied.some(o => contains(b, o)));
}