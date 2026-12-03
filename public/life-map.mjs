const clamp = (a, x, b) => Math.max(a, Math.min(b, x));

export const POSTER_PALETTE = [ [ 4600, "#385fa4" ], [ 2500, "#237eb4" ], [ 1e3, "#00a7c6" ], [ 538.8, "#76cedd" ], [ 251.9, "#cce8e8" ], [ 201.4, "#df93ad" ], [ 145, "#f5b073" ], [ 66, "#ffe583" ], [ 23, "#dfe17c" ], [ 0, "#a5d4a5" ] ];

export function posterColor(age) {
    for (let i = 0; i < POSTER_PALETTE.length - 1; i++) {
        const [a, c] = POSTER_PALETTE[i], [b, d] = POSTER_PALETTE[i + 1];
        if (age >= b) {
            const t = clamp(0, (a - age) / (a - b), 1), rgb = h => [ 1, 3, 5 ].map(k => parseInt(h.slice(k, k + 2), 16)), x = rgb(c), y = rgb(d);
            return "#" + x.map((v, k) => Math.round(v + (y[k] - v) * t).toString(16).padStart(2, "0")).join("");
        }
    }
    return POSTER_PALETTE.at(-1)[1];
}

export function labelInk(age, dark = false) {
    const hex = posterColor(age), overlay = [ 0, 21, 43 ], rgb = [ 1, 3, 5 ].map((k, i) => {
        let v = parseInt(hex.slice(k, k + 2), 16);
        if (dark) v = v * .741 + overlay[i] * .259;
        v /= 255;
        return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    }), l = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    return l < .225 ? "#f6fcff" : "#182f2d";
}

export function wheelIntent(e) {
    if (e.shiftKey) return {
        panX: e.deltaY || e.deltaX,
        panY: 0
    };
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return {
        panX: e.deltaX,
        panY: e.deltaY
    };
    return {
        factor: Math.exp(-clamp(-180, e.deltaY, 180) * .0025)
    };
}

export function layoutTree(nodes, rootId, maxAge, linear = false, heightHint = 2500) {
    const positions = new Map, seen = new Set, W = 9500, gap = 62, groupLeaves = new Map;
    let cursor = 0, lastLeaf = 0, leafCount = 0;
    if (rootId === "life") {
        const counted = new Set, count = id => {
            const n = nodes.get(id);
            if (!n || counted.has(id)) return;
            counted.add(id);
            if (!n.children?.length) groupLeaves.set(n.group, (groupLeaves.get(n.group) || 0) + 1); else for (const c of n.children) count(c);
        };
        count(rootId);
    }
    const scaleAge = a => {
        a = clamp(0, a, maxAge);
        if (linear || maxAge < 1e3) return 140 + (1 - a / maxAge) * (W - 600);
        const pieces = [ maxAge, 538.8, 66, 0 ], xs = [ 140, 3e3, 6500, W - 460 ];
        for (let i = 0; i < 3; i++) if (a >= pieces[i + 1]) return xs[i] + (pieces[i] - a) / (pieces[i] - pieces[i + 1]) * (xs[i + 1] - xs[i]);
        return W - 460;
    };
    const visit = (id, parent, depth) => {
        const n = nodes.get(id);
        if (!n || seen.has(id)) return null;
        seen.add(id);
        const raw = n.extinct && n.age == null && !Number.isFinite(n.fossilOlder) ? null : Number.isFinite(n.layoutAge) ? n.layoutAge : Number.isFinite(n.age) ? n.age : null;
        let age = raw ?? (parent ? parent.age * .76 : maxAge * .93);
        if (parent) age = Math.min(age, parent.age * .995);
        age = Math.max(1e-5, age);
        const p = {
            id: id,
            n: n,
            parent: parent?.id || null,
            age: age,
            depth: depth,
            children: [],
            lo: 0,
            hi: 0,
            x: scaleAge(age),
            y: 0
        };
        positions.set(id, p);
        for (const ch of n.children || []) {
            const child = visit(ch, p, depth + 1);
            if (child) p.children.push(child.id);
        }
        if (!p.children.length) {
            p.lo = p.hi = cursor;
            lastLeaf = cursor;
            leafCount++;
            cursor += rootId === "life" ? 1 / Math.sqrt(groupLeaves.get(n.group) || 1) : 1;
            p.y = 90 + p.lo * gap;
            const end = n.extinct ? Number.isFinite(n.fossilYounger) ? n.fossilYounger : age : n.statusUnknown ? age : 0;
            p.originX = p.x;
            p.x = scaleAge(end);
        } else {
            const cs = p.children.map(id => positions.get(id));
            p.lo = cs[0].lo;
            p.hi = cs.at(-1).hi;
            p.y = 90 + (p.lo + p.hi) * gap / 2;
        }
        return p;
    };
    visit(rootId, null, 0);
    const height = Math.max(500, heightHint), factor = (height - 180) / Math.max(gap, lastLeaf * gap);
    for (const p of positions.values()) p.y = leafCount === 1 ? height / 2 : 90 + (p.y - 90) * factor;
    return {
        positions: positions,
        width: W + 2200,
        height: height,
        scaleAge: scaleAge,
        maxAge: maxAge,
        gap: gap * factor
    };
}

export class LifeMap {
    constructor({container: container, nodes: nodes, rootId: rootId, onSelect: onSelect, onBackground: onBackground, onExpand: onExpand, onFocus: onFocus, onStatus: onStatus, onOverview: onOverview, linear: linear = false}) {
        Object.assign(this, {
            container: container,
            nodes: nodes,
            rootId: rootId,
            onSelect: onSelect,
            onBackground: onBackground,
            onExpand: onExpand,
            onFocus: onFocus,
            onStatus: onStatus,
            onOverview: onOverview,
            linear: linear
        });
        this.selected = null;
        this.emphasis = false;
        this.scale = .1;
        this.images = new Map;
        this.hits = [];
        this.buttons = new Map;
        this.expanding = new Set;
        this.loaded = new Map;
        this.scope = rootId;
        this.frame = 0;
        this.drawTimes = [];
        container.insertAdjacentHTML("afterbegin", '<div class="map-scroll" id="map-scroll"><div id="scroll-space"></div></div><canvas id="map-canvas" aria-hidden="true"></canvas><div id="map-hitlayer" role="group" aria-label="Видимые организмы"></div>');
        this.scroll = container.querySelector("#map-scroll");
        this.space = container.querySelector("#scroll-space");
        this.canvas = container.querySelector("canvas");
        this.ctx = this.canvas.getContext("2d", {
            alpha: false
        });
        this.layer = container.querySelector("#map-hitlayer");
        this.scroll.addEventListener("scroll", () => this.requestRender(), {
            passive: true
        });
        container.addEventListener("wheel", e => this.wheel(e), {
            passive: false
        });
        container.addEventListener("pointerdown", e => this.pointerDown(e));
        container.addEventListener("pointermove", e => this.pointerMove(e));
        container.addEventListener("pointerup", e => this.pointerUp(e));
        container.addEventListener("pointercancel", () => this.drag = null);
        container.addEventListener("keydown", e => {
            if (e.target !== container) return;
            if ([ "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown" ].includes(e.key)) {
                e.preventDefault();
                this.scroll.scrollBy({
                    left: e.key === "ArrowLeft" ? -130 : e.key === "ArrowRight" ? 130 : 0,
                    top: e.key === "ArrowUp" ? -100 : e.key === "ArrowDown" ? 100 : 0
                });
            } else if (e.key === "+" || e.key === "=") {
                e.preventDefault();
                this.zoomBy(1.4);
            } else if (e.key === "-") {
                e.preventDefault();
                this.zoomBy(1 / 1.4);
            } else if (e.key === "Home") {
                e.preventDefault();
                this.onOverview();
            }
        });
        this.pointers = new Map;
        this.resize = new ResizeObserver(() => {
            const previous = this.width, wasFit = this.fitScale && Math.abs(this.scale / this.fitScale - 1) < .05;
            this.resizeCanvas();
            if (previous && Math.abs(previous - this.width) > 4 && wasFit) this.setScope(this.scope);
            this.requestRender();
        });
        this.resize.observe(container);
    }
    maxAge() {
        const n = this.nodes.get(this.scope);
        if (this.scope === this.rootId) return 4600;
        return Math.max(.001, (n?.layoutAge || n?.age || n?.fossilOlder || 100) * 1.14);
    }
    setScope(id, {fit: fit = true} = {}) {
        this.scope = id;
        this.geometry = layoutTree(this.nodes, id, this.maxAge(), this.linear, Math.max(900, 9500 * Math.max(150, this.container.clientHeight - 70) / Math.max(280, this.container.clientWidth - 65)));
        this.positions = this.geometry.positions;
        if (fit) this.fit(); else {
            this.setSpace();
            this.requestRender();
        }
    }
    relayout(anchor) {
        const old = this.positions?.get(anchor), at = old ? this.point(old) : null;
        this.geometry = layoutTree(this.nodes, this.scope, this.maxAge(), this.linear, Math.max(900, 9500 * Math.max(150, this.container.clientHeight - 70) / Math.max(280, this.container.clientWidth - 65)));
        this.positions = this.geometry.positions;
        this.setSpace();
        if (at) {
            const p = this.positions.get(anchor);
            if (p) {
                this.scroll.scrollLeft = p.x * this.scale + this.ox - at.x;
                this.scroll.scrollTop = p.y * this.scale + this.oy - at.y;
            }
        }
        this.requestRender();
    }
    resizeCanvas() {
        const w = this.scroll.clientWidth, h = this.scroll.clientHeight;
        if (!w || !h) return;
        this.width = w;
        this.height = h;
        const ratio = Math.min(devicePixelRatio || 1, 2);
        if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(h * ratio)) {
            this.canvas.width = Math.round(w * ratio);
            this.canvas.height = Math.round(h * ratio);
            this.canvas.style.width = w + "px";
            this.canvas.style.height = h + "px";
            this.ratio = ratio;
        }
        this.setSpace();
    }
    setSpace() {
        if (!this.geometry) return;
        const w = this.scroll.clientWidth || this.container.clientWidth, h = this.scroll.clientHeight || this.container.clientHeight;
        this.ox = Math.max(24, (w - this.geometry.width * this.scale) / 2);
        this.oy = Math.max(28, (h - this.geometry.height * this.scale) / 2);
        this.space.style.width = Math.max(w, this.geometry.width * this.scale + this.ox * 2) + "px";
        this.space.style.height = Math.max(h, this.geometry.height * this.scale + this.oy * 2) + "px";
    }
    fit() {
        if (!this.geometry) return;
        const w = this.container.clientWidth - 65, h = this.container.clientHeight - 70;
        this.scale = Math.min(w / this.geometry.width, h / this.geometry.height) * .93;
        this.fitScale = this.scale;
        this.setSpace();
        this.scroll.scrollLeft = 0;
        this.scroll.scrollTop = 0;
        this.resizeCanvas();
        this.requestRender();
    }
    point(p) {
        return {
            x: p.x * this.scale + this.ox - this.scroll.scrollLeft,
            y: p.y * this.scale + this.oy - this.scroll.scrollTop
        };
    }
    zoomBy(factor, x = this.width / 2, y = this.height / 2) {
        if (factor < 1 && this.scope !== this.rootId && this.scale <= (this.fitScale || 0) * 1.02) {
            this.onOverview();
            return;
        }
        const wx = (this.scroll.scrollLeft + x - this.ox) / this.scale, wy = (this.scroll.scrollTop + y - this.oy) / this.scale;
        this.scale = clamp(this.fitScale || .003, this.scale * factor, 36);
        this.setSpace();
        this.scroll.scrollLeft = wx * this.scale + this.ox - x;
        this.scroll.scrollTop = wy * this.scale + this.oy - y;
        this.requestRender();
        clearTimeout(this.expandTimer);
        this.expandTimer = setTimeout(() => this.autoExpand(), 180);
    }
    wheel(e) {
        if (e.target.closest("button") && !e.target.closest(".map-node")) return;
        e.preventDefault();
        const action = wheelIntent(e);
        if (action.factor) {
            const b = this.container.getBoundingClientRect();
            this.zoomBy(action.factor, e.clientX - b.left, e.clientY - b.top);
        } else this.scroll.scrollBy({
            left: action.panX,
            top: action.panY || 0
        });
    }
    pointerDown(e) {
        if (e.target.closest(".zoom-controls,.mobile-routes,.map-shortcuts")) return;
        const nativeBounds = this.scroll.getBoundingClientRect();
        if (e.clientX > nativeBounds.left + this.scroll.clientWidth || e.clientY > nativeBounds.top + this.scroll.clientHeight) return;
        this.pointers.set(e.pointerId, {
            x: e.clientX,
            y: e.clientY
        });
        if (this.pointers.size === 2) {
            const p = [ ...this.pointers.values() ];
            this.pinch = {
                distance: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)
            };
            this.drag = null;
            this.container.setPointerCapture(e.pointerId);
            return;
        }
        if (e.button > 1) return;
        if (e.button === 1) e.preventDefault();
        this.drag = {
            x: e.clientX,
            y: e.clientY,
            left: this.scroll.scrollLeft,
            top: this.scroll.scrollTop,
            moved: false,
            target: e.target,
            pointerId: e.pointerId
        };
        this.container.setPointerCapture(e.pointerId);
    }
    pointerMove(e) {
        if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, {
            x: e.clientX,
            y: e.clientY
        });
        if (this.pointers.size === 2 && this.pinch) {
            const p = [ ...this.pointers.values() ], distance = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), b = this.container.getBoundingClientRect();
            this.zoomBy(distance / this.pinch.distance, (p[0].x + p[1].x) / 2 - b.left, (p[0].y + p[1].y) / 2 - b.top);
            this.pinch.distance = distance;
            return;
        }
        if (!this.drag) return;
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
        if (this.drag.moved) {
            this.scroll.scrollLeft = this.drag.left - dx;
            this.scroll.scrollTop = this.drag.top - dy;
            this.container.classList.add("dragging");
        }
    }
    pointerUp(e) {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) this.pinch = null;
        const drag = this.drag;
        this.drag = null;
        this.container.classList.remove("dragging");
        if (!drag || drag.moved) return;
        const b = this.container.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, hit = this.hits.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
        if (hit) {
            const now = performance.now();
            if (this.lastClick?.id === hit.id && now - this.lastClick.time < 400) this.onFocus(hit.id); else this.onSelect(hit.id);
            this.lastClick = {
                id: hit.id,
                time: now
            };
        } else this.onBackground();
    }
    select(id, emphasis = false) {
        this.selected = id;
        this.emphasis = emphasis;
        this.requestRender();
    }
    requestRender() {
        if (!this.frame) this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            this.render();
        });
    }
    image(asset) {
        if (!asset?.file) return null;
        let img = this.images.get(asset.file);
        if (!img) {
            img = new Image;
            img.onload = () => this.requestRender();
            img.src = asset.file;
            this.images.set(asset.file, img);
        }
        return img.complete && img.naturalWidth ? img : null;
    }
    raster(icon, key, light) {
        this.rasters ??= new Map;
        const id = key + (light ? ":light" : ":dark");
        if (this.rasters.has(id)) return this.rasters.get(id);
        const tile = document.createElement("canvas");
        tile.width = tile.height = 84;
        const c = tile.getContext("2d");
        c.drawImage(icon, 0, 0, 84, 84);
        if (light) {
            c.globalCompositeOperation = "source-in";
            c.fillStyle = "#f6fcff";
            c.fillRect(0, 0, 84, 84);
        }
        this.rasters.set(id, tile);
        return tile;
    }
    render() {
        if (!this.geometry || !this.width) return;
        const started = performance.now(), ctx = this.ctx, w = this.width, h = this.height;
        ctx.setTransform(this.ratio || 1, 0, 0, this.ratio || 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const dark = document.documentElement.dataset.theme === "dark", gradient = ctx.createLinearGradient(this.ox - this.scroll.scrollLeft, 0, this.geometry.width * this.scale + this.ox - this.scroll.scrollLeft, 0);
        for (const [age, c] of [ [ this.geometry.maxAge, posterColor(this.geometry.maxAge) ], ...POSTER_PALETTE.filter(([a]) => a < this.geometry.maxAge) ]) {
            const p = clamp(0, this.geometry.scaleAge(age) / this.geometry.width, 1);
            gradient.addColorStop(p, c);
        }
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);
        if (dark) {
            ctx.fillStyle = "#00152b42";
            ctx.fillRect(0, 0, w, h);
        }
        const now = this.geometry.scaleAge(0) * this.scale + this.ox - this.scroll.scrollLeft;
        ctx.strokeStyle = dark ? "#ffffff3d" : "#2034273d";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(now, 0);
        ctx.lineTo(now, h);
        ctx.stroke();
        const lineGradient = ctx.createLinearGradient(this.ox - this.scroll.scrollLeft, 0, this.geometry.width * this.scale + this.ox - this.scroll.scrollLeft, 0);
        lineGradient.addColorStop(0, this.geometry.maxAge > 538 ? "#f4fdff9c" : "#263b3c9c");
        lineGradient.addColorStop(.55, this.geometry.maxAge > 538 ? "#e8fdffb0" : "#263b3ca0");
        lineGradient.addColorStop(.78, "#2d3a4680");
        lineGradient.addColorStop(1, dark ? "#e9f2ded4" : "#29432ab0");
        const ancestors = new Set;
        let ancestor = this.nodes.get(this.selected);
        while (ancestor) {
            ancestors.add(ancestor.id);
            ancestor = this.nodes.get(ancestor.parent);
        }
        let edges = 0;
        const batches = new Map;
        for (const p of this.positions.values()) {
            if (!p.parent) continue;
            const parent = this.positions.get(p.parent), a = this.point(parent), b = this.point(p);
            if (Math.max(a.x, b.x) < -60 || Math.min(a.x, b.x) > w + 60 || Math.max(a.y, b.y) < -50 || Math.min(a.y, b.y) > h + 50) continue;
            let alpha = this.selected && !ancestors.has(p.id) && !this.isBelow(p.id, this.selected) ? .26 : 1;
            if (this.emphasis && !p.n.videoCount) alpha *= .35;
            const highlighted = ancestors.has(p.id), dashed = !!p.n.uncertain, key = alpha + ":" + highlighted + ":" + dashed;
            let batch = batches.get(key);
            if (!batch) {
                batch = {
                    path: new Path2D,
                    alpha: alpha,
                    highlighted: highlighted,
                    dashed: dashed
                };
                batches.set(key, batch);
            }
            const bend = Math.max(0, b.x - a.x);
            batch.path.moveTo(a.x, a.y);
            batch.path.bezierCurveTo(a.x + bend * .45, a.y, a.x + bend * .55, b.y, b.x, b.y);
            edges++;
        }
        for (const batch of batches.values()) {
            ctx.globalAlpha = batch.alpha;
            ctx.strokeStyle = batch.highlighted ? dark ? "#fff2ae" : "#182e36" : lineGradient;
            ctx.lineWidth = batch.highlighted ? 1.8 : 1;
            ctx.setLineDash(batch.dashed ? [ 3, 4 ] : []);
            ctx.stroke(batch.path);
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        const overview = new Set(this.scope === "life" ? [ "bacteria", "archaea", "eukaryotes", "plants", "fungi", "bilateria", "arthropods", "vertebrates", "sauropsids", "dinosaurs", "birds", "mammals", "hominids", "sapiens" ] : []);
        const candidates = [ ...this.positions.values() ].filter(p => !p.n.hidden).map(p => ({
            ...p,
            screen: this.point(p)
        })).filter(p => p.screen.x > -50 && p.screen.x < w - 8 && p.screen.y > 10 && p.screen.y < h - 12).sort((a, b) => Number(b.id === this.selected) - Number(a.id === this.selected) || Number(overview.has(b.id)) - Number(overview.has(a.id)) || Number(b.depth < 3) - Number(a.depth < 3) || Number(!!b.n.image) - Number(!!a.n.image) || a.depth - b.depth);
        const occupied = [], hits = [], font = clamp(12, 12 * Math.sqrt(this.scale / Math.max(.12, this.fitScale)), 20);
        for (const p of candidates) {
            const a = p.screen, label = (p.n.extinct ? "† " : p.n.statusUnknown ? "? " : "") + p.n.name, latin = p.n.scientific !== p.n.name && this.scale > .28, asset = this.scale > .025 ? p.n.image : null, iconSize = asset ? clamp(22, font * 2.1, 42) : 0;
            ctx.font = `${p.id === this.selected ? "600" : "400"} ${font}px Atlas,Arial,sans-serif`;
            const width = Math.min(320, ctx.measureText(label).width) + iconSize + 15, height = latin ? font * 2.4 : font + 12, box = {
                id: p.id,
                x: a.x - 6,
                y: a.y - height / 2 - 3,
                w: width + 13,
                h: height + 6
            };
            if (p.id !== this.selected && occupied.some(r => box.x < r.x + r.w + 10 && box.x + box.w + 10 > r.x && box.y < r.y + r.h + 6 && box.y + box.h + 6 > r.y)) continue;
            occupied.push(box);
            const icon = asset ? this.image(asset) : null;
            const epoch = p.children.length ? p.age : p.n.extinct ? p.n.fossilYounger ?? p.age : p.n.statusUnknown ? p.age : 0, ink = labelInk(epoch, dark), light = ink === "#f6fcff";
            ctx.fillStyle = ink;
            ctx.globalAlpha = this.selected && p.id !== this.selected && !ancestors.has(p.id) && !this.isBelow(p.id, this.selected) ? .5 : 1;
            ctx.beginPath();
            ctx.arc(a.x, a.y, p.id === this.selected ? 4 : 2.4, 0, Math.PI * 2);
            ctx.fill();
            let tx = a.x + 10;
            if (icon) ctx.drawImage(this.raster(icon, asset.file, light), tx, a.y - iconSize / 2, iconSize, iconSize);
            if (asset) tx += iconSize + 6;
            ctx.fillText(label, tx, a.y + (latin ? -1 : font * .32), 320);
            if (latin) {
                ctx.font = `italic ${Math.max(10, font * .78)}px Atlas,Arial,sans-serif`;
                ctx.globalAlpha *= .72;
                ctx.fillText(p.n.scientific, tx, a.y + font, 310);
            }
            if ((p.n.childCount || p.n.sourceTipCount > 1) && !this.loaded.get(p.id)?.done && this.scale > .22) {
                ctx.font = `${Math.max(10, font * .75)}px Arial`;
                ctx.fillText("›", Math.min(w - 13, box.x + box.w), a.y + 4);
            }
            ctx.globalAlpha = 1;
            hits.push(box);
            if (hits.length >= 130) break;
        }
        this.hits = hits;
        this.syncButtons(hits);
        this.renderAxis();
        this.container.dataset.scale = this.scale.toFixed(5);
        this.container.dataset.visibleNodes = String(hits.length);
        this.container.dataset.renderedEdges = String(edges);
        this.container.dataset.loadedNodes = String(this.nodes.size);
        this.container.dataset.lens = this.scope;
        this.container.dataset.selected = this.selected || "";
        this.drawTimes.push(performance.now() - started);
        if (this.drawTimes.length > 120) this.drawTimes.shift();
        const named = [ ...this.positions.values() ].filter(p => !p.n.hidden).length, detail = document.querySelector("#loaded-detail");
        if (detail) detail.textContent = named + " " + (named % 100 >= 11 && named % 100 <= 14 ? "таксонов" : named % 10 === 1 ? "таксон" : named % 10 >= 2 && named % 10 <= 4 ? "таксона" : "таксонов") + " в ветви";
        this.container.dataset.frameMs = (this.drawTimes.reduce((a, b) => a + b, 0) / this.drawTimes.length).toFixed(2);
    }
    syncButtons(hits) {
        const keep = new Set;
        for (const hit of hits) {
            keep.add(hit.id);
            let b = this.buttons.get(hit.id);
            if (!b) {
                b = document.createElement("button");
                b.type = "button";
                b.className = "map-node";
                b.dataset.taxon = hit.id;
                b.onclick = e => {
                    if (e.detail === 0) this.onSelect(hit.id);
                };
                this.layer.append(b);
                this.buttons.set(hit.id, b);
            }
            const n = this.nodes.get(hit.id);
            b.setAttribute("aria-label", n.name + " · " + n.scientific);
            b.style.transform = `translate(${hit.x}px,${hit.y}px)`;
            b.style.width = hit.w + "px";
            b.style.height = hit.h + "px";
        }
        for (const [id, b] of this.buttons) if (!keep.has(id)) {
            b.remove();
            this.buttons.delete(id);
        }
    }
    isBelow(id, ancestor) {
        if (!ancestor) return false;
        let p = this.positions.get(id), guard = 0;
        while (p && guard++ < 100) {
            if (p.id === ancestor) return true;
            p = this.positions.get(p.parent);
        }
        return false;
    }
    renderAxis() {
        const el = document.querySelector("#time-axis");
        if (!el) return;
        const scopeNode = this.nodes.get(this.scope);
        if (this.scope !== this.rootId && scopeNode?.age == null && scopeNode?.fossilOlder == null && !scopeNode?.firstRecord) {
            el.setAttribute("viewBox", `0 0 ${this.width} 43`);
            el.innerHTML = '<text x="15" y="25">Схема родства · датировки в карточках</text>';
            return;
        }
        const max = this.geometry.maxAge, step = max > 1e3 ? 500 : max > 100 ? 50 : max > 10 ? 10 : max > 1 ? 1 : max / 5, ticks = [];
        for (let a = 0; a <= max; a += step) ticks.push(a);
        const f = a => a >= 1e3 ? (a / 1e3).toLocaleString("ru-RU", {
            maximumFractionDigits: 1
        }) + " млрд" : a === 0 ? "Сейчас" : a < 1 ? Math.round(a * 1e3) + " тыс." : Math.round(a) + " млн";
        let last = -200;
        el.setAttribute("viewBox", `0 0 ${this.width} 43`);
        el.innerHTML = ticks.reverse().map(a => ({
            a: a,
            x: this.geometry.scaleAge(a) * this.scale + this.ox - this.scroll.scrollLeft
        })).filter(t => t.x > 30 && t.x < this.width - 25).filter(t => {
            if (t.x - last < 70) return false;
            last = t.x;
            return true;
        }).map(t => `<text x="${t.x.toFixed(1)}" y="25" text-anchor="middle">${f(t.a)}</text><path d="M${t.x.toFixed(1)} 33v10"/>`).join("");
    }
    async expand(id, {manual: manual = false} = {}) {
        if (this.expanding.has(id) || this.loaded.get(id)?.done) return;
        if (this.nodes.size > 5e3 && !manual) return;
        this.expanding.add(id);
        this.onStatus?.("Раскрываем ветвь…");
        try {
            const state = this.loaded.get(id) || {
                offset: 0
            };
            const result = await this.onExpand(id, state.offset);
            this.loaded.set(id, {
                offset: result.nextOffset,
                done: !result.hasMore,
                total: result.total
            });
            this.relayout(id);
            this.onStatus?.(result.nodes.length ? "Добавлено " + result.nodes.length + " групп" : "Ветвь раскрыта");
            return result;
        } catch (e) {
            this.onStatus?.("Ветвь временно недоступна");
        } finally {
            this.expanding.delete(id);
        }
    }
    autoExpand() {
        if (this.scale < .32 || this.scale < (this.fitScale || .1) * 1.3) return;
        const candidates = this.hits.map(h => this.positions.get(h.id)).filter(p => p && (p.n.childCount > 0 || p.n.sourceTipCount > 1) && !this.loaded.get(p.id)?.done && p.children.length < 4 && (p.n.ott || p.n.pbdbId)).slice(0, 2);
        for (const p of candidates) this.expand(p.id);
    }
}