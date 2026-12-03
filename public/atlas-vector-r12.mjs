import { treeRoutes, routeStyle, routeHit, routeDashed } from "./tree-routes-r15.mjs";

import { CurveIndex, curveDistance } from "./atlas-render-r12.mjs";

export function branchGradient(ctx, geometry, oldest, present) {
    const gradient = ctx.createLinearGradient(oldest.x, oldest.y, present.x, present.y), late = "#294d45";
    if (geometry.maxAge > 1e3 && !geometry.schematic) {
        const change = Math.max(0, Math.min(.998, (geometry.scaleAge(635) - geometry.scaleAge(geometry.maxAge)) / (geometry.scaleAge(0) - geometry.scaleAge(geometry.maxAge))));
        gradient.addColorStop(0, "#e4f8ff");
        gradient.addColorStop(change, "#e4f8ff");
        gradient.addColorStop(change + .001, late);
    } else gradient.addColorStop(0, late);
    gradient.addColorStop(1, late);
    return gradient;
}

export class VectorScene {
    constructor(m, {color: color, continues: continues, background: background = () => "#fff"}) {
        this.paths = new Map;
        this.markers = new Map;
        this.undatedMarkers = [];
        this.points = [];
        this.curves = [];
        this.hiddenHoverCurves = [];
        this.byId = new Map;
        this.geometry = m.geometry;
        this.lanes = m.laneFactor();
        this.orientation = m.orientation;
        this.revision = m.contentRevision || 0;
        this.emphasis = m.emphasis;
        this.routingStyle = routeStyle(m.routingStyle);
        const scene = m.routeScene || treeRoutes(m.positions, {
            style: this.routingStyle,
            rootId: m.rootId,
            continues: continues
        });
        for (const route of scene.routes) {
            const p = m.positions.get(route.id), a = m.project(route.a.x, route.a.y), b = m.project(route.b.x, route.b.y), c1 = m.project(route.c1.x, route.c1.y), c2 = m.project(route.c2.x, route.c2.y), direct = p.n.directVideoCount > 0, row = (p.bandBottom - p.bandTop) * m.fitScale * m.laneFactor();
            let alpha = (route.kind === "trunk" ? .45 : .76) * Math.max(.12, Math.min(1, row / 3));
            if (m.emphasis && !direct) alpha *= .17;
            alpha = Math.max(.035, Math.round(alpha * 16) / 16);
            const dashed = routeDashed(p.n, route.kind), key = [ alpha, dashed, m.emphasis && direct ].join("|");
            let item = this.paths.get(key);
            if (!item) {
                item = {
                    path: new Path2D,
                    alpha: alpha,
                    dashed: dashed,
                    direct: m.emphasis && direct
                };
                this.paths.set(key, item);
            }
            item.path.moveTo(a.x, a.y);
            item.path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
            const c = {
                id: p.id,
                kind: route.kind,
                parent: route.parent,
                depth: p.depth,
                a: a,
                b: b,
                c1: c1,
                c2: c2
            };
            if (!p.n.hidden) {
                this.curves.push(c);
                if (!this.byId.has(p.id)) this.byId.set(p.id, []);
                this.byId.get(p.id).push(c);
            } else if (route.kind === "branch" && (p.n.uncertain || p.n.placementNote)) this.hiddenHoverCurves.push(c);
        }
        for (const p of m.positions.values()) {
            if (p.n.hidden || p.contextAncestor) continue;
            for (const [x, age, origin] of [ [ p.x, p.age, true ], ...continues(p, m.rootId) ? [ [ p.endX, p.endAge, false ] ] : [] ]) {
                const q = m.project(x, p.y), ink = color(age);
                if (origin && p.originUndated) this.undatedMarkers.push({
                    id: p.id,
                    x: q.x,
                    y: q.y,
                    ink: ink,
                    background: background(age)
                }); else {
                    if (!this.markers.has(ink)) this.markers.set(ink, new Path2D);
                    const path = this.markers.get(ink);
                    path.moveTo(q.x, q.y);
                    path.lineTo(q.x + .001, q.y);
                }
                this.points.push({
                    id: p.id,
                    x: q.x,
                    y: q.y
                });
            }
        }
        this.index = new CurveIndex(this.curves);
        this.hiddenHoverIndex = new CurveIndex(this.hiddenHoverCurves);
    }
    matches(m) {
        return this.routingStyle === routeStyle(m.routingStyle) && this.geometry === m.geometry && this.orientation === m.orientation && (!m.emphasis || this.revision === (m.contentRevision || 0)) && this.emphasis === m.emphasis;
    }
    synchronize(m) {
        const ratio = m.laneFactor() / this.lanes;
        if (this.drawLaneRatio === ratio) return;
        this.drawLaneRatio = ratio;
        if (ratio === 1) {
            this.drawPaths = this.paths;
            this.drawPoints = this.markers;
            return;
        }
        const matrix = m.orientation === "horizontal" ? {
            a: 1,
            b: 0,
            c: 0,
            d: ratio,
            e: 0,
            f: 0
        } : {
            a: ratio,
            b: 0,
            c: 0,
            d: 1,
            e: 0,
            f: 0
        }, transform = path => {
            const next = new Path2D;
            next.addPath(path, matrix);
            return next;
        };
        this.drawPaths = new Map([ ...this.paths ].map(([k, p]) => [ k, {
            ...p,
            path: transform(p.path)
        } ]));
        this.drawPoints = new Map([ ...this.markers ].map(([k, p]) => [ k, transform(p) ]));
    }
    projectPoint(q, m) {
        const ratio = m.laneFactor() / this.lanes;
        return {
            x: q.x * (m.orientation === "vertical" ? ratio : 1),
            y: q.y * (m.orientation === "horizontal" ? ratio : 1)
        };
    }
    transform(ctx, m) {
        const r = m.ratio || 1;
        ctx.setTransform(m.scale * r, 0, 0, m.scale * r, (m.ox - m.scrollLeft) * r, (m.oy - m.scrollTop) * r);
    }
    drawLines(ctx, m) {
        this.synchronize(m);
        ctx.save();
        this.transform(ctx, m);
        const g = m.geometry, a = m.project(g.scaleAge(g.maxAge), 0), b = m.project(g.scaleAge(0), 0), gradient = branchGradient(ctx, g, a, b);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const p of this.drawPaths.values()) {
            ctx.strokeStyle = p.direct ? "#643941" : gradient;
            ctx.lineWidth = (p.direct ? 1.8 : 1.05) / m.scale;
            ctx.globalAlpha = p.alpha;
            ctx.setLineDash(p.dashed ? [ 4 / m.scale, 4 / m.scale ] : []);
            ctx.stroke(p.path);
        }
        ctx.restore();
        return this.curves.length;
    }
    drawMarkers(ctx, m) {
        ctx.save();
        this.transform(ctx, m);
        ctx.lineWidth = 5 / m.scale;
        ctx.lineCap = "round";
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        for (const [ink, path] of this.drawPoints) {
            ctx.strokeStyle = ink;
            ctx.stroke(path);
        }
        ctx.restore();
        m.markerHits = [];
        const left = m._paint?.left ?? m.scrollLeft, top = m._paint?.top ?? m.scrollTop;
        ctx.save();
        const ratio = m.ratio || 1;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.lineWidth = 1.2;
        for (const original of this.undatedMarkers) {
            const q = this.projectPoint(original, m), x = q.x * m.scale + m.ox - left, y = q.y * m.scale + m.oy - top;
            if (x < 0 || x > m.width || y < 29 || y > m.height - 7) continue;
            ctx.beginPath();
            ctx.arc(x, y, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = original.background;
            ctx.fill();
            ctx.strokeStyle = original.ink;
            ctx.stroke();
        }
        ctx.restore();
        for (const original of this.points) {
            const q = this.projectPoint(original, m), x = q.x * m.scale + m.ox - left, y = q.y * m.scale + m.oy - top;
            if (x < 0 || x > m.width || y < 29 || y > m.height - 7) continue;
            m.markerHits.push({
                id: original.id,
                x: x - 5,
                y: y - 5,
                w: 10,
                h: 10
            });
        }
        m.container.dataset.drawnMarkers = String(m.markerHits.length);
        m.container.dataset.markerRadius = "2.5";
    }
    screenEdges(id, m) {
        return (this.byId.get(id) || []).map(c => {
            const screen = original => {
                const q = this.projectPoint(original, m);
                return {
                    x: q.x * m.scale + m.ox - (m._paint?.left ?? m.scrollLeft),
                    y: q.y * m.scale + m.oy - (m._paint?.top ?? m.scrollTop)
                };
            };
            return {
                ...c,
                a: screen(c.a),
                b: screen(c.b),
                c1: screen(c.c1),
                c2: screen(c.c2)
            };
        });
    }
    hit(x, y, m, current = null, includeHidden = false) {
        const ratio = m.laneFactor() / this.lanes, left = m.scrollLeft, top = m.scrollTop, wx = (left + x - m.ox) / m.scale / (m.orientation === "vertical" ? ratio : 1), wy = (top + y - m.oy) / m.scale / (m.orientation === "horizontal" ? ratio : 1), radius = 7.5 / m.scale / Math.min(1, ratio), hits = [], curves = this.index.query(wx, wy, radius);
        if (includeHidden) curves.push(...this.hiddenHoverIndex.query(wx, wy, radius));
        for (const c of curves) {
            const screen = original => {
                const q = this.projectPoint(original, m);
                return {
                    x: q.x * m.scale + m.ox - left,
                    y: q.y * m.scale + m.oy - top
                };
            };
            const distance = curveDistance(x, y, {
                a: screen(c.a),
                b: screen(c.b),
                c1: screen(c.c1),
                c2: screen(c.c2)
            });
            hits.push({
                id: c.id,
                kind: c.kind,
                parent: c.parent,
                depth: c.depth,
                distance: distance
            });
        }
        return routeHit(hits, current);
    }
}