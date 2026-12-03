export class TextTiles {
    constructor({limit: limit = 12 * 1024 * 1024} = {}) {
        this.limit = limit;
        this.bytes = 0;
        this.tiles = new Map;
    }
    clear() {
        this.tiles.clear();
        this.bytes = 0;
    }
    draw(ctx, text, x, y, ink, ratio = 1) {
        const key = [ ctx.font, ink, ratio, text ].join("|");
        let tile = this.tiles.get(key);
        if (!tile) {
            const m = ctx.measureText(text), a = Math.ceil(m.actualBoundingBoxAscent || 20) + 4, d = Math.ceil(m.actualBoundingBoxDescent || 6) + 4, w = Math.ceil(m.width) + 8, h = a + d, c = document.createElement("canvas");
            c.width = Math.ceil(w * ratio);
            c.height = Math.ceil(h * ratio);
            const p = c.getContext("2d");
            p.scale(ratio, ratio);
            p.font = ctx.font;
            p.fillStyle = ink;
            p.fillText(text, 4, a);
            tile = {
                c: c,
                a: a,
                w: w,
                h: h,
                bytes: c.width * c.height * 4
            };
            this.tiles.set(key, tile);
            this.bytes += tile.bytes;
            while (this.bytes > this.limit && this.tiles.size > 1) {
                const first = this.tiles.keys().next().value;
                this.bytes -= this.tiles.get(first).bytes;
                this.tiles.delete(first);
            }
        } else {
            this.tiles.delete(key);
            this.tiles.set(key, tile);
        }
        ctx.drawImage(tile.c, Math.round((x - 4) * ratio) / ratio, Math.round((y - tile.a) * ratio) / ratio, tile.c.width / ratio, tile.c.height / ratio);
    }
}

const boxOf = c => ({
    x: Math.min(c.a.x, c.b.x, c.c1.x, c.c2.x),
    y: Math.min(c.a.y, c.b.y, c.c1.y, c.c2.y),
    right: Math.max(c.a.x, c.b.x, c.c1.x, c.c2.x),
    bottom: Math.max(c.a.y, c.b.y, c.c1.y, c.c2.y)
});

const overlap = (a, b) => a.x <= b.right && a.right >= b.x && a.y <= b.bottom && a.bottom >= b.y;

export class CurveIndex {
    constructor(curves) {
        const build = items => {
            if (!items.length) return null;
            const box = {
                x: Math.min(...items.map(i => i.box.x)),
                y: Math.min(...items.map(i => i.box.y)),
                right: Math.max(...items.map(i => i.box.right)),
                bottom: Math.max(...items.map(i => i.box.bottom))
            };
            if (items.length <= 12) return {
                box: box,
                items: items
            };
            const axis = box.right - box.x > box.bottom - box.y ? "x" : "y";
            items.sort((a, b) => a.box[axis] - b.box[axis]);
            const mid = items.length >>> 1;
            return {
                box: box,
                left: build(items.slice(0, mid)),
                right: build(items.slice(mid))
            };
        };
        this.root = build(curves.map(curve => ({
            curve: curve,
            box: boxOf(curve)
        })));
    }
    query(x, y, r = 6) {
        const area = {
            x: x - r,
            y: y - r,
            right: x + r,
            bottom: y + r
        }, out = [], visit = node => {
            if (!node || !overlap(node.box, area)) return;
            if (node.items) {
                for (const item of node.items) if (overlap(item.box, area)) out.push(item.curve);
            } else {
                visit(node.left);
                visit(node.right);
            }
        };
        visit(this.root);
        return out;
    }
}

export function curveDistance(x, y, c) {
    let best = Infinity;
    const segment = (a, b) => {
        const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
    };
    const midpoint = (a, b) => ({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2
    }), walk = (a, p, q, b, depth) => {
        const flat = Math.max(Math.abs((p.x - b.x) * (a.y - b.y) - (p.y - b.y) * (a.x - b.x)), Math.abs((q.x - b.x) * (a.y - b.y) - (q.y - b.y) * (a.x - b.x))) / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        if (flat < .25 || depth >= 12) {
            segment(a, b);
            return;
        }
        const ap = midpoint(a, p), pq = midpoint(p, q), qb = midpoint(q, b), l = midpoint(ap, pq), r = midpoint(pq, qb), m = midpoint(l, r);
        walk(a, ap, l, m, depth + 1);
        walk(m, r, qb, b, depth + 1);
    };
    walk(c.a, c.c1, c.c2, c.b, 0);
    return best;
}

const ranks = {
    domain: 1500,
    kingdom: 1400,
    phylum: 1300,
    subphylum: 1200,
    class: 1100,
    order: 900,
    family: 700,
    genus: 250
};

export function labelPriority(p, {selected: selected, hovered: hovered, scope: scope}) {
    const n = p.n, species = [ "species", "subspecies", "variety", "form", "forma", "varietas" ].includes(n.rank), living = !n.extinct && !n.statusUnknown && !n.statusProvisional && !!(n.statusEvidenceReviewed || n.confirmedExtantFromMDD || n.confirmedExtantFromAviList || n.confirmedExtantFromIUCN || n.confirmedExtantFromAnchor), size = Math.min(150, Math.log2(1 + (n.descendantTotal || n.childCount || p.children?.length || 0)) * 8);
    return p.id === selected ? 1e8 : p.id === hovered ? 9e7 : p.id === scope ? 3e6 : !species && n.overviewAnchor && living ? 29e5 - p.depth : !species && living ? 26e5 + (ranks[n.rank] || 600) + size - p.depth : !species && n.overviewAnchor ? 25e5 - p.depth : !species ? 2e6 + (ranks[n.rank] || 600) + size - p.depth : Math.min(180, Math.log2(1 + (n.directVideoCount || 0)) * 12) - p.depth;
}

export function fairLabels(candidates, atOverview = false) {
    if (!atOverview) return candidates;
    const groups = new Set, first = [], rest = [];
    for (const p of candidates) {
        const species = [ "species", "subspecies", "variety", "form", "forma", "varietas" ].includes(p.n.rank);
        if (!species) {
            first.push(p);
            continue;
        }
        const key = p.n.group || p.parent || p.id;
        if (groups.has(key)) rest.push(p); else {
            groups.add(key);
            first.push(p);
        }
    }
    return [ ...first, ...rest ];
}