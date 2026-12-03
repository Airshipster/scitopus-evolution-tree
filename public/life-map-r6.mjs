import { scrollAxis, virtualGeometry, visibleRow, labelPlacement, ROW, COLUMN } from "./virtual-tree-r6.mjs";

const clamp = (lo, x, hi) => Math.max(lo, Math.min(hi, x));

export const POSTER_BANDS = [ [ 4600, 4e3, "#385fa4", "Катархей" ], [ 4e3, 3600, "#2c70ad", "Эоархей" ], [ 3600, 3200, "#2779b1", "Палеоархей" ], [ 3200, 2800, "#237eb4", "Мезоархей" ], [ 2800, 2500, "#1d86b6", "Неоархей" ], [ 2500, 2e3, "#008fb9", "Палеопротерозой" ], [ 2e3, 1600, "#009bbd", "Палеопротерозой" ], [ 1600, 1200, "#00a5c3", "Мезопротерозой" ], [ 1200, 1e3, "#00aec7", "Мезопротерозой" ], [ 1e3, 720, "#00b7cc", "Тоний" ], [ 720, 635, "#43bfd1", "Криогений" ], [ 635, 538.8, "#75cad7", "Эдиакарий" ], [ 538.8, 485.4, "#98d7df", "Кембрий" ], [ 485.4, 443.8, "#a9dee2", "Ордовик" ], [ 443.8, 419.2, "#b9e4e5", "Силур" ], [ 419.2, 358.9, "#c7e9e8", "Девон" ], [ 358.9, 298.9, "#d0ece9", "Карбон" ], [ 298.9, 251.9, "#d9eeeb", "Пермь" ], [ 251.9, 201.4, "#df93ad", "Триас" ], [ 201.4, 145, "#f2b27b", "Юра" ], [ 145, 66, "#ffe583", "Мел" ], [ 66, 23.03, "#dce17d", "Палеоген" ], [ 23.03, 2.58, "#c4dc8b", "Неоген" ], [ 2.58, 0, "#a5d4a5", "Четвертичный период" ] ];

export const POSTER_PALETTE = POSTER_BANDS.map(([a, , c]) => [ a, c ]);

export function posterColor(age) {
    return (POSTER_BANDS.find(([old, young]) => age <= old && age > young) || POSTER_BANDS.at(-1))[2];
}

const inkCache = new Map;

export function labelInk(age, dark = false) {
    const c = posterColor(age), key = c + dark;
    if (inkCache.has(key)) return inkCache.get(key);
    const rgb = [ 1, 3, 5 ].map(k => {
        let x = parseInt(c.slice(k, k + 2), 16) / 255;
        if (dark) x *= .8;
        return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
    });
    const ink = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] < .23 ? "#f6fcff" : "#183330";
    inkCache.set(key, ink);
    return ink;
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

export function createAgeScale(maxAge, mode = "expanded", width = 11200) {
    const left = 140, right = width - 450, logMax = Math.log1p(maxAge / 5);
    const ages = maxAge > 1e3 ? [ maxAge, 1e3, 538.8, 66, 0 ] : [ maxAge, 0 ], xs = maxAge > 1e3 ? [ left, 1800, 2800, 9300, right ] : [ left, right ];
    const forward = a => {
        a = clamp(0, a, maxAge);
        if (mode === "linear") return left + (1 - a / maxAge) * (right - left);
        if (mode === "log") return left + (1 - Math.log1p(a / 5) / logMax) * (right - left);
        for (let i = 0; i < ages.length - 1; i++) if (a >= ages[i + 1]) return xs[i] + (ages[i] - a) / (ages[i] - ages[i + 1]) * (xs[i + 1] - xs[i]);
        return right;
    };
    const inverse = x => {
        x = clamp(left, x, right);
        if (mode === "linear") return maxAge * (1 - (x - left) / (right - left));
        if (mode === "log") return 5 * Math.expm1((1 - (x - left) / (right - left)) * logMax);
        for (let i = 0; i < xs.length - 1; i++) if (x <= xs[i + 1]) return ages[i] - (x - xs[i]) / (xs[i + 1] - xs[i]) * (ages[i] - ages[i + 1]);
        return 0;
    };
    return {
        forward: forward,
        inverse: inverse,
        width: width
    };
}

export function layoutTree(nodes, rootId, maxAge, mode = "expanded", heightHint = 2400, stable = new Map) {
    if (typeof mode === "boolean") mode = mode ? "linear" : "expanded";
    const scope = nodes.get(rootId), schematic = rootId !== "life" && !(scope?.age > 0) && !Number.isFinite(scope?.fossilOlder) && !scope?.firstRecord;
    const time = createAgeScale(maxAge, mode), positions = new Map, seen = new Set, memo = new Map;
    let groups = stable.get("@groups:" + rootId);
    if (!groups) {
        groups = new Map;
        const counted = new Set, count = id => {
            const n = nodes.get(id);
            if (!n || counted.has(id)) return;
            counted.add(id);
            const children = (n.children || []).filter(c => nodes.has(c));
            if (!children.length) groups.set(n.group, (groups.get(n.group) || 0) + 1); else for (const c of children) count(c);
        };
        count(rootId);
        stable.set("@groups:" + rootId, groups);
    }
    const weight = (id, stack = new Set) => {
        if (memo.has(id)) return memo.get(id);
        const n = nodes.get(id);
        if (!n || stack.has(id)) return 0;
        stack.add(id);
        const children = (n.children || []).filter(c => nodes.has(c));
        let w = children.length ? children.reduce((sum, c) => sum + weight(c, new Set(stack)), 0) : 1 / Math.sqrt(groups.get(n.group) || 1);
        if (rootId === "life" && (id === "bacteria" || id === "archaea")) w = 4;
        memo.set(id, w);
        return w;
    };
    const total = weight(rootId), unitKey = "@unit:" + rootId;
    if (!stable.has(unitKey)) stable.set(unitKey, (Math.max(1e3, heightHint) - 220) / Math.max(.001, total, rootId !== "life" && !scope?.children?.length ? Math.min(70, scope?.childCount || 0) : 0));
    const height = 220 + total * stable.get(unitKey);
    const visit = (id, parent, depth, top, bottom) => {
        const n = nodes.get(id);
        if (!n || seen.has(id)) return;
        seen.add(id);
        const unknownFossil = n.extinct && n.age == null && !Number.isFinite(n.fossilOlder);
        const raw = unknownFossil ? null : (isClade(n) || n.children?.length > 0) && !(n.layoutAge > 0) && !(n.age > 0) ? null : Number.isFinite(n.layoutAge) ? n.layoutAge : Number.isFinite(n.age) ? n.age : null;
        let age = schematic ? parent ? parent.age * .62 : maxAge * .9 : raw ?? (parent ? parent.age * .76 : maxAge * .93);
        if (parent) age = Math.min(age, parent.age * .998);
        age = clamp(1e-6, age, maxAge);
        const endAge = n.extinct ? schematic ? age : Number.isFinite(n.fossilYounger) ? n.fossilYounger : age : n.statusUnknown ? age : 0, p = {
            id: id,
            n: n,
            parent: parent?.id || null,
            age: age,
            endAge: endAge,
            depth: depth,
            x: time.forward(age),
            originX: time.forward(age),
            endX: time.forward(endAge),
            y: (top + bottom) / 2,
            lo: top - 90,
            hi: bottom - 90,
            bandTop: top,
            bandBottom: bottom,
            children: []
        };
        positions.set(id, p);
        const children = (n.children || []).filter(c => nodes.has(c)), sum = children.reduce((sum, c) => sum + weight(c), 0);
        let y = top;
        for (const c of children) {
            const span = (bottom - top) * weight(c) / Math.max(1e-5, sum);
            visit(c, p, depth + 1, y, y + span);
            if (positions.has(c)) p.children.push(c);
            y += span;
        }
        p.hasLivingDescendant = p.children.some(c => {
            const q = positions.get(c);
            return !q.n.extinct && !q.n.statusUnknown || q.hasLivingDescendant;
        });
    };
    visit(rootId, null, 0, 110, height - 110);
    return {
        positions: positions,
        width: time.width + 550,
        timeWidth: time.width,
        height: height,
        maxAge: maxAge,
        schematic: schematic,
        gap: 1,
        scaleAge: time.forward,
        inverseAge: time.inverse,
        mode: mode
    };
}

export function expandedLane(lane, oldTop, oldBottom, newTop, newBottom) {
    if (lane < oldTop) return lane + newTop - oldTop;
    if (lane > oldBottom) return lane + newBottom - oldBottom;
    return newTop + (lane - oldTop) / Math.max(1e-6, oldBottom - oldTop) * (newBottom - newTop);
}

function distanceToSegment(x, y, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, t = clamp(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 1);
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
}

const ageText = a => a === 0 ? "Сейчас" : a >= 1e3 ? (a / 1e3).toLocaleString("ru-RU", {
    maximumFractionDigits: 1
}) + " млрд лет" : a < 1 ? (a * 1e3).toLocaleString("ru-RU", {
    maximumFractionDigits: 0
}) + " тыс. лет" : a.toLocaleString("ru-RU", {
    maximumFractionDigits: a < 10 ? 1 : 0
}) + " млн лет";

export const isSpecies = n => [ "species", "subspecies", "variety", "varietas", "form", "forma" ].includes(n.rank);

export const isClade = n => !isSpecies(n) && (n.children?.length > 0 || n.childCount > 0 || n.sourceTipCount > 1 || [ "domain", "kingdom", "phylum", "subphylum", "class", "order", "family", "genus", "superfamily", "subfamily", "suborder", "infraorder", "tribe" ].includes(n.rank));

export const markerRadius = 2.5;

export const expandedRowGap = ROW;

export const presentInset = 48;

export function expandRows(geometry, rowGap = expandedRowGap) {
    let row = 0;
    const placed = new Set;
    const visit = id => {
        const p = geometry.positions.get(id);
        if (!p || placed.has(id)) return;
        placed.add(id);
        const first = row;
        if (!p.n.hidden) p.y = 64 + row++ * rowGap;
        for (const child of p.children) visit(child);
        if (p.n.hidden) p.y = p.children.length ? geometry.positions.get(p.children[0]).y : 64 + row * rowGap;
        p.bandTop = 48 + first * rowGap;
        p.bandBottom = 48 + Math.max(first + 1, row) * rowGap;
        p.lo = p.bandTop;
        p.hi = p.bandBottom;
    };
    const root = [ ...geometry.positions.values() ].find(p => !p.parent);
    if (root) visit(root.id);
    geometry.height = 96 + row * rowGap;
    geometry.expandedRows = row;
    return geometry;
}

export function hasContinuation(p, rootId, selected, hovered) {
    return !p.n.hidden && p.id !== rootId && p.endX > p.x + .001 && (isSpecies(p.n) || !p.hasLivingDescendant || p.n.extinct || p.id === selected || p.id === hovered);
}

export function markerLocations(p, rootId, selected, hovered) {
    if (p.n.hidden) return [];
    const points = [ {
        x: p.x,
        y: p.y,
        origin: true
    } ];
    if (hasContinuation(p, rootId, selected, hovered)) points.push({
        x: p.endX,
        y: p.y,
        origin: false
    });
    return points;
}

const overviewNames = new Set([ "bacteria", "archaea", "eukaryotes", "plants", "fungi", "animals", "molluscs", "cephalopods", "arthropods", "vertebrates", "rayfish", "dinosaurs", "birds", "mammals", "hominids", "sapiens" ]);

export class LifeMap {
    constructor(options) {
        Object.assign(this, options);
        this.allBranches = options.allBranches === true;
        this.scrollFactorX = 1;
        this.scrollFactorY = 1;
        this.virtualCache = new Map;
        this.virtualInjected = new Set;
        this.virtualSerial = 0;
        this.orientation = options.orientation || "horizontal";
        this.mode = options.timeMode || (options.linear ? "linear" : "expanded");
        this.scale = .28;
        this.selected = null;
        this.hovered = null;
        this.images = new Map;
        this.rasters = new Map;
        this.weightCache = new Map;
        this.loaded = new Map;
        this.expanding = new Set;
        this.buttons = new Map;
        this.pointers = new Map;
        this.scope = options.rootId;
        this.frame = 0;
        this.drawTimes = [];
        this.hits = [];
        this.videoHits = [];
        this.container.insertAdjacentHTML("afterbegin", '<div id="map-scroll" class="map-scroll"><div id="scroll-space"></div></div><canvas id="map-canvas" aria-hidden="true"></canvas><div id="map-hitlayer" role="group" aria-label="Видимые организмы"></div><div id="column-captions" role="group" aria-label="Названия видимых столбцов" hidden></div>');
        this.scroll = this.container.querySelector("#map-scroll");
        this.space = this.container.querySelector("#scroll-space");
        this.canvas = this.container.querySelector("#map-canvas");
        this.ctx = this.canvas.getContext("2d", {
            alpha: false
        });
        this.layer = this.container.querySelector("#map-hitlayer");
        this.columns = this.container.querySelector("#column-captions");
        this.tooltip = document.querySelector("#map-tooltip");
        this.scroll.addEventListener("scroll", () => {
            if (this.scroll.scrollLeft !== this.expectedNativeX) this.scrollResidualX = 0;
            if (this.scroll.scrollTop !== this.expectedNativeY) this.scrollResidualY = 0;
            this.expectedNativeX = this.scroll.scrollLeft;
            this.expectedNativeY = this.scroll.scrollTop;
            this.enforceScrollBounds();
            this.hideTooltip();
            this.requestRender();
            this.scheduleWindow();
        }, {
            passive: true
        });
        this.container.addEventListener("wheel", e => this.wheel(e), {
            passive: false
        });
        for (const [event, method] of [ [ "pointerdown", "pointerDown" ], [ "pointermove", "pointerMove" ], [ "pointerup", "pointerUp" ], [ "pointercancel", "pointerCancel" ] ]) this.container.addEventListener(event, e => this[method](e));
        this.container.addEventListener("pointerleave", () => {
            if (!this.drag) this.hideTooltip();
        });
        this.container.addEventListener("keydown", e => {
            if (e.target !== this.container) return;
            if (e.key.startsWith("Arrow")) {
                e.preventDefault();
                this.scrollBy({
                    left: e.key === "ArrowLeft" ? -160 : e.key === "ArrowRight" ? 160 : 0,
                    top: e.key === "ArrowUp" ? -130 : e.key === "ArrowDown" ? 130 : 0
                });
            } else if (e.key === "+" || e.key === "=") {
                e.preventDefault();
                this.zoomBy(1.5);
            } else if (e.key === "-") {
                e.preventDefault();
                this.zoomBy(1 / 1.5);
            } else if (e.key === "End") {
                e.preventDefault();
                if (this.allBranches && this.orientation === "vertical") this.scrollLeft = this.scrollRangeX; else this.scrollTop = this.scrollRangeY;
                this.scheduleWindow();
                this.requestRender();
            } else if (e.key === "PageDown" || e.key === "PageUp") {
                e.preventDefault();
                this.scrollBy({
                    top: (e.key === "PageDown" ? 1 : -1) * this.height * .8
                });
            } else if (e.key === "Home") {
                e.preventDefault();
                this.onOverview();
            }
        });
        this.resize = new ResizeObserver(() => {
            this.resizeCanvas();
            this.requestRender();
        });
        this.resize.observe(this.container);
        this.resizeCanvas();
    }
    get scrollLeft() {
        return this.scroll.scrollLeft * (this.scrollFactorX || 1) + (this.scrollResidualX || 0);
    }
    set scrollLeft(v) {
        v = clamp(0, v, this.scrollRangeX);
        this.scroll.scrollLeft = v / (this.scrollFactorX || 1);
        this.scrollResidualX = v - this.scroll.scrollLeft * (this.scrollFactorX || 1);
        this.expectedNativeX = this.scroll.scrollLeft;
    }
    get scrollTop() {
        return this.scroll.scrollTop * (this.scrollFactorY || 1) + (this.scrollResidualY || 0);
    }
    set scrollTop(v) {
        v = clamp(0, v, this.scrollRangeY);
        this.scroll.scrollTop = v / (this.scrollFactorY || 1);
        this.scrollResidualY = v - this.scroll.scrollTop * (this.scrollFactorY || 1);
        this.expectedNativeY = this.scroll.scrollTop;
    }
    get scrollRangeY() {
        return Math.max(0, (this.scroll.scrollHeight - this.scroll.clientHeight) * (this.scrollFactorY || 1));
    }
    get scrollRangeX() {
        return Math.max(0, (this.scroll.scrollWidth - this.scroll.clientWidth) * (this.scrollFactorX || 1));
    }
    scrollBy({left: left = 0, top: top = 0}) {
        this.scrollLeft += left;
        this.scrollTop += top;
    }
    scheduleWindow() {
        if (!this.allBranches || !this.virtualBatch) return;
        const vertical = this.orientation === "vertical", row = visibleRow(vertical ? this.scrollLeft : this.scrollTop, vertical ? this.ox : this.oy, vertical), offset = Math.floor(Math.max(0, row - 24) / 96) * 96, key = this.scope + ":" + offset;
        if (this.windowTarget === key) return;
        this.windowTarget = key;
        clearTimeout(this.windowTimer);
        this.windowTimer = setTimeout(() => this.loadWindow(offset), 35);
    }
    async loadWindow(offset = 0, first = false) {
        const scope = this.scope, serial = this.virtualSerial, request = this.windowRequest = (this.windowRequest || 0) + 1, key = scope + ":" + offset;
        this.windowAbort?.abort();
        this.windowAbort = new AbortController;
        this.container.dataset.loadingWindow = "true";
        try {
            let batch = this.virtualCache.get(key);
            if (!batch) {
                const r = await fetch("/api/expanded-window?" + new URLSearchParams({
                    id: scope,
                    offset: String(offset),
                    limit: "160"
                }), {
                    signal: this.windowAbort.signal
                });
                if (!r.ok) throw Error("Expanded view unavailable");
                batch = await r.json();
                this.virtualCache.set(key, batch);
                if (this.virtualCache.size > 24) this.virtualCache.delete(this.virtualCache.keys().next().value);
            }
            if (request !== this.windowRequest || serial !== this.virtualSerial || scope !== this.scope || !this.allBranches) return;
            for (const id of this.virtualInjected) if (id !== this.selected) this.nodes.delete(id);
            this.virtualInjected.clear();
            for (const n of batch.nodes) {
                if (!this.nodes.has(n.id)) {
                    this.nodes.set(n.id, n);
                    this.virtualInjected.add(n.id);
                } else for (const k of [ "virtualCode", "virtualStart", "virtualEnd", "virtualRow", "virtualComplete" ]) this.nodes.get(n.id)[k] = n[k];
            }
            const left = this.scrollLeft, top = this.scrollTop;
            this.virtualBatch = batch;
            this.virtual = true;
            this.geometry = virtualGeometry(batch, this.maxAge(), this.mode);
            this.positions = this.geometry.positions;
            this.setSpace();
            if (first) this.home(); else {
                this.scrollLeft = left;
                this.scrollTop = top;
            }
            this.onStatus?.("Все ветви раскрыты · " + batch.total + " записей");
            this.requestRender();
        } catch (e) {
            if (e.name !== "AbortError") {
                this.onStatus?.("Не удалось загрузить участок дерева");
                this.windowTarget = null;
            }
        } finally {
            if (serial === this.virtualSerial && request === this.windowRequest) delete this.container.dataset.loadingWindow;
        }
    }
    videoCount(n) {
        return Math.max(0, this.nodes.get(n.id)?.videoCount ?? n.videoCount ?? 0);
    }
    measure(ctx, text) {
        this.textMeasures ??= new Map;
        const key = ctx.font + "|" + text;
        if (this.textMeasures.has(key)) return this.textMeasures.get(key);
        const width = ctx.measureText(text).width;
        this.textMeasures.set(key, width);
        if (this.textMeasures.size > 16e3) this.textMeasures.delete(this.textMeasures.keys().next().value);
        return width;
    }
    text(ctx, text, x, y, ink) {
        if (!this.allBranches) {
            ctx.save();
            ctx.lineWidth = 2.5;
            ctx.lineJoin = "round";
            ctx.strokeStyle = ink === "#f6fcff" ? "#173e5966" : "#f7faf7b8";
            ctx.strokeText(text, x, y);
            ctx.restore();
        }
        ctx.fillStyle = ink;
        ctx.fillText(text, x, y);
    }
    screenInk(x, y, dark) {
        const at = this.worldAt(x, y), age = this.geometry.inverseAge(at.x);
        if (at.x < this.geometry.scaleAge(this.geometry.maxAge) || at.x > this.geometry.scaleAge(0)) return dark ? "#e0ede8" : "#183330";
        return labelInk(age, dark);
    }
    wrapLabel(ctx, text, max, limit = 3) {
        const lines = [];
        let line = "";
        for (const word of text.split(/\s+/)) {
            const next = line ? line + " " + word : word;
            if (line && this.measure(ctx, next) > max) {
                lines.push(line);
                line = word;
            } else line = next;
        }
        if (line) lines.push(line);
        if (lines.length > limit) return [ ...lines.slice(0, limit - 1), lines.slice(limit - 1).join(" ") ];
        return lines;
    }
    drawLabel(ctx, p, dark, occupied, font) {
        if (this.allBranches && this.orientation === "vertical") return this.detailedVerticalLabel(ctx, p, dark);
        let a = p.screen, n = p.n, asset = this.displayAsset(n), ink = this.screenInk(a.x + 50, a.y + 25, dark), label = (n.extinct ? "† " : n.statusUnknown ? "? " : "") + n.name + (!this.allBranches && isClade(n) && !this.loaded.get(p.id)?.done ? " +" : ""), hasVideo = this.videoCount(n) > 0, aspect = asset ? (asset.width || 1) / (asset.height || 1) : 1, iconH = asset ? Math.min(this.allBranches ? 26 : 32, font * 2, 46 / Math.max(1, aspect)) : 0, iconW = asset ? iconH * aspect : isClade(n) ? 20 : 0;
        ctx.font = (p.id === this.selected ? "600 " : "400 ") + font + "px Atlas,Arial,sans-serif";
        const max = Math.max(85, Math.min(235, this.width - 70 - iconW - (hasVideo ? 17 : 0))), lines = this.wrapLabel(ctx, label, max), textWidth = Math.max(...lines.map(l => this.measure(ctx, l))), latin = !this.allBranches && p.id === this.selected && n.scientific !== n.name, width = textWidth + iconW + (hasVideo ? 17 : 0) + 16, height = Math.max(iconH + 4, font * (lines.length * 1.18 + (latin ? .9 : 0)) + 5);
        let box = this.allBranches ? {
            x: a.x + 10,
            y: a.y - height / 2,
            w: width,
            h: height
        } : labelPlacement(a, width, height, occupied, {
            w: this.width,
            h: this.height
        });
        if (!box && p.id === this.selected) box = {
            x: clamp(8, a.x + 10, this.width - width - 8),
            y: clamp(38, a.y - height / 2, this.height - height - 8),
            w: width,
            h: height
        };
        if (!box) return null;
        box = {
            ...box,
            id: p.id
        };
        ink = this.screenInk(box.x + box.w / 2, box.y + box.h / 2, dark);
        if (Math.abs(box.x - a.x - 10) > 3 || Math.abs(box.y + height / 2 - a.y) > 6) {
            ctx.save();
            ctx.strokeStyle = ink;
            ctx.globalAlpha = .38;
            ctx.lineWidth = .6;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(clamp(box.x, a.x, box.x + box.w), box.y + height / 2);
            ctx.stroke();
            ctx.restore();
        }
        let tx = box.x;
        if (asset) {
            const img = this.image(asset);
            if (img) ctx.drawImage(this.raster(img, asset, ink === "#f6fcff"), tx, box.y + (height - iconH) / 2, iconW, iconH);
            tx += iconW + 5;
        } else if (isClade(n)) {
            ctx.save();
            ctx.strokeStyle = ink;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(tx, box.y + height / 2);
            ctx.lineTo(tx + 6, box.y + height / 2);
            for (const dy of [ -5, 0, 5 ]) {
                ctx.moveTo(tx + 6, box.y + height / 2);
                ctx.lineTo(tx + 13, box.y + height / 2 + dy);
            }
            ctx.stroke();
            ctx.restore();
            tx += 20;
        }
        ctx.fillStyle = ink;
        const base = lines.length === 1 ? box.y + height / 2 + font * .32 : box.y + font;
        tx += this.drawPlay(ctx, tx, base - font * .35, n, ink);
        for (let i = 0; i < lines.length; i++) this.text(ctx, lines[i], tx, base + i * font * 1.18, ink);
        if (latin) {
            ctx.font = "italic " + Math.max(10, font * .75) + "px Atlas,Arial,sans-serif";
            ctx.fillText(n.scientific, tx, base + lines.length * font * 1.18);
        }
        return box;
    }
    drawPlay(ctx, x, y, n, ink) {
        const count = this.videoCount(n);
        if (!count) return 0;
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.moveTo(x + 1, y - 5);
        ctx.lineTo(x + 10, y);
        ctx.lineTo(x + 1, y + 5);
        ctx.closePath();
        ctx.fill();
        this.videoHits.push({
            id: n.id,
            x: x - 3,
            y: y - 9,
            w: 18,
            h: 18,
            action: "videos",
            count: count
        });
        return 17;
    }
    labelAnchor(p) {
        const a = this.markerPoint(p), pad = 46;
        if (this.allBranches && (this.orientation === "vertical" ? a.x < 8 || a.x > this.width - 12 : a.y < 40 || a.y > this.height - 15)) return a;
        if (a.x > 8 && a.x < this.width - 12 && a.y > 40 && a.y < this.height - 15) return a;
        const edges = (this.visibleEdges || []).filter(e => e.id === p.id).reverse();
        for (const e of edges) {
            for (let i = 16; i >= 0; i--) {
                const t = i / 16, u = 1 - t, q = {
                    x: u * u * u * e.a.x + 3 * u * u * t * e.c1.x + 3 * u * t * t * e.c2.x + t * t * t * e.b.x,
                    y: u * u * u * e.a.y + 3 * u * u * t * e.c1.y + 3 * u * t * t * e.c2.y + t * t * t * e.b.y
                };
                if (q.x > pad && q.x < this.width - pad && q.y > pad && q.y < this.height - 30) return {
                    ...q,
                    pinned: true
                };
            }
        }
        return a;
    }
    updateZoom() {
        const percent = Math.round(this.scale / Math.max(1e-6, this.fitScale) * 100), el = document.querySelector("#zoom-percent");
        if (el) {
            el.textContent = percent + "%";
            el.setAttribute("aria-label", "Масштаб " + percent + "%: вписать текущую область");
            el.title = this.allBranches ? "Масштаб времени; общий вид — «Компактно»" : "100% — всё дерево в текущей области";
        }
        const out = document.querySelector("#zoom-out");
        if (out) {
            out.disabled = this.scale <= this.fitScale * 1.00001;
            out.title = out.disabled ? this.allBranches ? "Общий вид — кнопка «Компактно»" : "Достигнут общий обзор" : "Отдалить карту";
        }
    }
    syncColumnCaptions() {
        if (!this.columns) return;
        if (!this.allBranches || this.orientation !== "vertical") {
            this.columns.hidden = true;
            this.columnKey = null;
            return;
        }
        this.columns.hidden = false;
        const labelled = new Set(this.hits.map(h => h.id)), cols = [ ...this.positions.values() ].filter(p => !p.n.hidden && !labelled.has(p.id)).map(p => ({
            p: p,
            a: this.markerPoint(p)
        })).filter(({a: a}) => a.x > -70 && a.x < this.width - 15).sort((a, b) => a.a.x - b.a.x), key = cols.map(({p: p, a: a}) => p.id + ":" + Math.round(a.x) + ":" + (a.y < 28) + ":" + this.videoCount(p.n)).join("|");
        if (key === this.columnKey) return;
        this.columnKey = key;
        this.columns.replaceChildren();
        for (const {p: p, a: a} of cols) {
            const row = document.createElement("div");
            row.className = "column-caption";
            row.style.left = Math.max(52, a.x - 12) + "px";
            row.style.width = Math.max(50, Math.min(COLUMN - 18, this.width - Math.max(52, a.x - 12) - 8)) + "px";
            const count = this.videoCount(p.n);
            if (count) {
                const play = document.createElement("button");
                play.className = "column-play";
                play.textContent = "▶";
                play.title = "Показать " + count + " видео";
                play.setAttribute("aria-label", "Видео: " + p.n.name + " · " + count + " видео");
                play.onclick = () => this.onVideo?.(p.id);
                row.append(play);
            }
            const name = document.createElement("button");
            name.className = "column-name";
            name.textContent = p.n.name;
            name.title = p.n.scientific + " · точка ветви " + (a.y < 28 ? "выше" : "ниже") + " текущего экрана";
            name.onclick = () => this.onSelect?.(p.id);
            const hint = document.createElement("small");
            hint.textContent = "Точка " + (a.y < 28 ? "выше" : "ниже");
            row.append(name, hint);
            this.columns.append(row);
        }
    }
    maxAge() {
        const n = this.nodes.get(this.scope);
        return this.scope === this.rootId ? 4600 : Math.max(.001, (n?.layoutAge || n?.age || n?.fossilOlder || 100) * 1.14);
    }
    setScope(id, {fit: fit = false} = {}) {
        const changed = id !== this.scope || !this.geometry;
        this.scope = id;
        if (changed) {
            this.drawTimes = [];
            this.virtualSerial++;
            this.windowAbort?.abort();
            this.virtualBatch = null;
            this.virtual = false;
            this.windowTarget = null;
            delete this.container.dataset.loadingWindow;
            this.layoutHeight = id === this.rootId ? 2400 : 6e3;
            this.relayout();
            this.laneStretch = this.orientation === "vertical" ? Math.max(.01, (this.width - 130) / (this.geometry.height * .32)) : 1;
            this.setSpace();
            this.home();
            if (this.allBranches) {
                this.onStatus?.("Раскрываем полное дерево…");
                this.loadWindow(0, true);
            } else this.onStatus?.("Компактный обзор");
        } else this.requestRender();
    }
    relayout(anchor) {
        const old = this.positions?.get(anchor), sx = this.zoomProbe?.scope === this.scope ? this.zoomProbe.x : this.width / 2, sy = this.zoomProbe?.scope === this.scope ? this.zoomProbe.y : this.height / 2, at = old && this.geometry ? this.worldAt(sx, sy) : null;
        this.geometry = this.allBranches && this.virtualBatch ? virtualGeometry(this.virtualBatch, this.maxAge(), this.mode) : layoutTree(this.nodes, this.scope, this.maxAge(), this.mode, this.layoutHeight || 2400, this.weightCache);
        if (this.allBranches && !this.virtualBatch) expandRows(this.geometry);
        this.positions = this.geometry.positions;
        this.setSpace();
        if (old && at && this.positions.has(anchor)) {
            const next = this.positions.get(anchor), lane = expandedLane(at.y, old.bandTop, old.bandBottom, next.bandTop, next.bandBottom);
            this.center(at.x, lane, sx, sy);
        }
        this.requestRender();
    }
    laneFactor() {
        return this.allBranches ? (this.orientation === "vertical" ? COLUMN / ROW : 1) / this.scale : this.orientation === "vertical" ? this.laneStretch || 1 : 1;
    }
    project(x, y) {
        return this.orientation === "vertical" ? {
            x: y * this.laneFactor(),
            y: this.geometry.timeWidth - x
        } : {
            x: x,
            y: y * this.laneFactor()
        };
    }
    unproject(x, y) {
        return this.orientation === "vertical" ? {
            x: this.geometry.timeWidth - y,
            y: x / this.laneFactor()
        } : {
            x: x,
            y: y / this.laneFactor()
        };
    }
    worldSize() {
        if (!this.geometry) return {
            width: 1e3,
            height: 1e3
        };
        return this.orientation === "vertical" ? {
            width: this.geometry.height * this.laneFactor(),
            height: this.geometry.timeWidth - this.geometry.scaleAge(this.geometry.maxAge)
        } : {
            width: this.geometry.width,
            height: this.geometry.height * this.laneFactor()
        };
    }
    setAllBranches(value) {
        if (this.allBranches === value) return;
        this.allBranches = value;
        this.zoomProbe = null;
        this.geometry = null;
        this.setScope(this.scope);
    }
    point(p, end = false) {
        const q = this.project(end ? p.endX : p.x, p.y), left = this._paint?.left ?? this.scrollLeft, top = this._paint?.top ?? this.scrollTop;
        return {
            x: q.x * this.scale + this.ox - left,
            y: q.y * this.scale + this.oy - top
        };
    }
    worldAt(x = this.width / 2, y = this.height / 2) {
        return this.unproject((this.scrollLeft + x - this.ox) / this.scale, (this.scrollTop + y - this.oy) / this.scale);
    }
    center(x, y, sx = this.width / 2, sy = this.height / 2) {
        const p = this.project(x, y);
        this.scrollLeft = p.x * this.scale + this.ox - sx;
        this.scrollTop = p.y * this.scale + this.oy - sy;
    }
    resizeCanvas() {
        const w = this.scroll.clientWidth || this.container.clientWidth, h = this.scroll.clientHeight || this.container.clientHeight;
        if (!w || !h) return;
        const wasFit = !!this.geometry && Math.abs(this.scale - (this.fitScale || 0)) < 1e-4, oldAnchor = this.positions?.get(this.selected), oldPoint = oldAnchor ? this.markerPoint(oldAnchor) : null, anchorWasVisible = oldPoint && oldPoint.x >= 0 && oldPoint.x < this.width && oldPoint.y >= 0 && oldPoint.y < this.height, oldWidth = this.width || 0, oldHeight = this.height || 0, oldWorld = this.geometry ? this.worldAt() : null, oldOx = this.ox || 0, oldOy = this.oy || 0, oldLeft = this.scrollLeft, oldTop = this.scrollTop;
        this.width = w;
        this.height = h;
        this.ox = w * .55;
        this.oy = h * .55;
        const ratio = Math.min(devicePixelRatio || 1, matchMedia("(max-width:800px)").matches ? 1.5 : 2);
        if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(h * ratio)) {
            this.canvas.width = Math.round(w * ratio);
            this.canvas.height = Math.round(h * ratio);
            this.canvas.style.width = w + "px";
            this.canvas.style.height = h + "px";
            this.ratio = ratio;
        }
        this.setSpace();
        if (oldOx) {
            this.scrollLeft = oldLeft + this.ox - oldOx;
            this.scrollTop = oldTop + this.oy - oldOy;
        }
        if (wasFit && (oldWidth !== w || oldHeight !== h)) {
            this.fit();
            if (this.allBranches && oldWorld && oldWidth && oldHeight) this.center(this.worldAt().x, oldWorld.y);
            return;
        }
        if (oldWidth && w < oldWidth && this.selected && anchorWasVisible) this.keepSelectionVisible();
    }
    captionReserve() {
        return this.allBranches ? clamp(90, this.width * .35, 360) : clamp(70, this.width * .25, 230);
    }
    setSpace() {
        if (!this.geometry || !this.width) return;
        const size = this.worldSize(), width = this.allBranches && this.orientation === "vertical" ? Math.max(this.width, (this.geometry.expandedRows - 1) * COLUMN + 64 * COLUMN / ROW + this.ox + 220) : size.width * this.scale + this.ox * 2, height = this.allBranches && this.orientation === "horizontal" ? Math.max(this.height, this.geometry.height + this.oy - 16) : this.orientation === "vertical" ? (this.geometry.timeWidth - this.geometry.scaleAge(this.geometry.maxAge)) * this.scale + this.oy + 48 : size.height * this.scale + this.oy * 2, x = scrollAxis(width, this.width), y = scrollAxis(height, this.height);
        this.scrollFactorX = x.factor;
        this.scrollFactorY = y.factor;
        this.space.style.width = Math.ceil(x.physical) + "px";
        this.space.style.height = Math.ceil(y.physical) + "px";
        const span = this.geometry.scaleAge(0) - this.geometry.scaleAge(this.geometry.maxAge), timeFit = this.orientation === "horizontal" ? Math.max(60, this.width - (this.allBranches ? 96 : 48) - this.captionReserve()) / span : Math.max(60, this.height - 90) / span;
        this.fitScale = this.allBranches || this.orientation === "vertical" ? timeFit : Math.min(timeFit, Math.max(60, this.height - 68) / size.height);
        this.enforceScrollBounds();
    }
    home() {
        if (this.geometry) this.fit();
    }
    fit() {
        if (!this.geometry) return;
        this.setSpace();
        this.scale = this.fitScale;
        if (!this.allBranches && this.orientation === "vertical") this.laneStretch = Math.max(.01, (this.width - 150) / (this.geometry.height * this.scale));
        this.setSpace();
        if (this.allBranches) {
            if (this.orientation === "horizontal") this.center((this.geometry.scaleAge(this.geometry.maxAge) + this.geometry.scaleAge(0)) / 2, 64, this.width / 2 - this.captionReserve() / 2 + 24, 64); else this.center((this.geometry.scaleAge(this.geometry.maxAge) + this.geometry.scaleAge(0)) / 2, 64, 64, this.height / 2);
        } else this.center((this.geometry.scaleAge(this.geometry.maxAge) + this.geometry.scaleAge(0)) / 2, this.geometry.height / 2, this.width / 2 - (this.orientation === "horizontal" ? this.captionReserve() / 2 : 0), this.height / 2);
        this.enforceScrollBounds();
        this.requestRender();
    }
    setOrientation(value) {
        if (![ "horizontal", "vertical" ].includes(value) || this.orientation === value) return;
        this.orientation = value;
        this.laneStretch = value === "vertical" ? Math.min(1, Math.max(220, this.width - 80) / (this.geometry.height * .32)) : 1;
        this.setSpace();
        this.home();
    }
    setTimeMode(mode) {
        const at = this.worldAt(), age = this.geometry.inverseAge(at.x);
        this.mode = mode;
        this.relayout();
        this.center(this.geometry.scaleAge(age), at.y);
        this.requestRender();
    }
    zoomBy(factor, x = this.width / 2, y = this.height / 2) {
        if (!this.geometry) return;
        const at = this.worldAt(x, y), oldAge = this.geometry.inverseAge(at.x);
        this.zoomProbe = {
            x: x,
            y: y,
            worldTime: at.x,
            scope: this.scope,
            orientation: this.orientation
        };
        this.scale = clamp(this.fitScale, this.scale * factor, 32);
        this.setSpace();
        this.center(at.x, at.y, x, y);
        const after = this.worldAt(x, y);
        this.container.dataset.zoomAnchorBefore = oldAge.toFixed(8);
        this.container.dataset.zoomAnchorAfter = this.geometry.inverseAge(after.x).toFixed(8);
        const pa = this.project(at.x, at.y), pb = this.project(after.x, after.y);
        this.container.dataset.zoomAnchorError = (Math.hypot(pa.x - pb.x, pa.y - pb.y) * this.scale).toFixed(3);
        this.hideTooltip();
        this.requestRender();
        clearTimeout(this.expandTimer);
        this.expandTimer = setTimeout(() => this.autoExpand(), 250);
    }
    wheel(e) {
        if (e.target.closest(".zoom-controls,.map-reset")) return;
        e.preventDefault();
        const rect = this.container.getBoundingClientRect();
        if ((this.allBranches || this.orientation === "vertical") && !e.ctrlKey && !e.metaKey && !e.altKey) {
            this.zoomProbe = null;
            this.scrollBy({
                left: e.shiftKey ? e.deltaY || e.deltaX : e.deltaX,
                top: e.shiftKey ? 0 : e.deltaY
            });
            return;
        }
        const intent = wheelIntent(e);
        if (intent.factor) this.zoomBy(intent.factor, e.clientX - rect.left, e.clientY - rect.top); else this.scrollBy({
            left: intent.panX,
            top: intent.panY || 0
        });
    }
    pointerDown(e) {
        if (e.target.closest(".zoom-controls,.map-reset,#column-captions")) return;
        const b = this.scroll.getBoundingClientRect();
        if (e.clientX > b.left + this.scroll.clientWidth || e.clientY > b.top + this.scroll.clientHeight) return;
        this.pointers.set(e.pointerId, {
            x: e.clientX,
            y: e.clientY
        });
        if (this.pointers.size === 2) {
            const p = [ ...this.pointers.values() ];
            this.pinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
            this.drag = null;
            return;
        }
        if (e.button > 1) return;
        if (e.button === 1) e.preventDefault();
        this.drag = {
            x: e.clientX,
            y: e.clientY,
            left: this.scrollLeft,
            top: this.scrollTop,
            moved: false
        };
        this.container.setPointerCapture(e.pointerId);
        this.hideTooltip();
    }
    pointerMove(e) {
        if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, {
            x: e.clientX,
            y: e.clientY
        });
        if (this.pointers.size === 2 && this.pinch) {
            const p = [ ...this.pointers.values() ], distance = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), r = this.container.getBoundingClientRect();
            this.zoomBy(distance / this.pinch, (p[0].x + p[1].x) / 2 - r.left, (p[0].y + p[1].y) / 2 - r.top);
            this.pinch = distance;
            return;
        }
        if (this.drag) {
            const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
            if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
            if (this.drag.moved) {
                this.zoomProbe = null;
                this.scrollLeft = this.drag.left - dx;
                this.scrollTop = this.drag.top - dy;
                this.container.classList.add("dragging");
            }
            return;
        }
        this.hoverAt(e.clientX, e.clientY);
    }
    pointerUp(e) {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) this.pinch = null;
        const drag = this.drag;
        this.drag = null;
        this.container.classList.remove("dragging");
        if (!drag || drag.moved) return;
        const r = this.container.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = [ ...this.videoHits, ...this.hits, ...this.markerHits || [], ...this.bandHits || [] ].find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h), line = hit ? null : this.lineAt(x, y), id = hit?.id || line?.id;
        if (id) {
            if (hit?.action === "videos") {
                this.onVideo?.(id);
                return;
            }
            const now = performance.now();
            if (this.lastClick?.id === id && now - this.lastClick.time < 400) this.onFocus(id); else this.onSelect(id);
            this.lastClick = {
                id: id,
                time: now
            };
        } else this.onBackground();
    }
    pointerCancel(e) {
        this.pointers.delete(e.pointerId);
        this.drag = null;
        this.pinch = null;
        this.container.classList.remove("dragging");
    }
    lineAt(x, y) {
        if (y < 28) return null;
        if (!this.edgeGrid) {
            this.edgeGrid = new Map;
            for (const edge of this.visibleEdges || []) this.registerCurve(edge.id, edge.depth, edge.a, edge.c1, edge.c2, edge.b);
        }
        let best = null;
        for (const seg of this.edgeGrid?.get(Math.floor(x / 64) + "," + Math.floor(y / 64)) || []) {
            const d = distanceToSegment(x, y, seg.a, seg.b);
            if (d > 6) continue;
            if (!best || d < best.distance - .7 || Math.abs(d - best.distance) < .7 && seg.depth > best.depth) best = {
                id: seg.id,
                distance: d,
                depth: seg.depth
            };
        }
        return best;
    }
    hoverAt(cx, cy) {
        const r = this.container.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, boundary = this.boundaryAt(x, y);
        if (boundary) {
            this.showBoundary(x, y, boundary);
            return;
        }
        if (this.hoverBoundary !== null && this.hoverBoundary !== undefined) {
            this.hoverBoundary = null;
            this.requestRender();
        }
        const box = [ ...this.hits, ...this.markerHits || [], ...this.bandHits || [] ].find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h), line = box ? null : this.lineAt(x, y), id = box?.id || line?.id, n = this.nodes.get(id);
        if (!n || n.hidden) {
            this.hideTooltip();
            return;
        }
        delete this.tooltip?.dataset.boundary;
        if (this.hovered !== id) {
            this.hovered = id;
            this.requestRender();
        }
        if (!this.tooltip) return;
        this.tooltip.replaceChildren();
        const title = document.createElement("strong");
        title.textContent = n.name;
        this.tooltip.append(title);
        if (n.scientific !== n.name) {
            const small = document.createElement("small");
            small.textContent = n.scientific;
            this.tooltip.append(small);
        }
        const detail = document.createElement("span");
        detail.textContent = n.extinct ? "Ископаемая ветвь" : n.statusUnknown ? "Статус уточняется" : "Современная группа";
        if (n.directVideoCount) detail.textContent += " · " + n.directVideoCount + " видео об этом таксоне";
        if (n.image?.representative) detail.textContent += " · изображён представитель группы";
        this.tooltip.append(detail);
        this.tooltip.dataset.taxon = id;
        this.tooltip.hidden = false;
        this.tooltip.style.left = clamp(12, x + 14, this.width - 245) + "px";
        this.tooltip.style.top = clamp(12, y + 16, this.height - 100) + "px";
    }
    hideTooltip() {
        const hadBoundary = this.hoverBoundary !== null && this.hoverBoundary !== undefined;
        this.hoverBoundary = null;
        if (this.tooltip) this.tooltip.hidden = true;
        if (this.hovered || hadBoundary) {
            this.hovered = null;
            this.requestRender();
        }
    }
    select(id, emphasis = false) {
        this.selected = id;
        this.emphasis = emphasis;
        this.selectedAtEnd = false;
        this.requestRender();
    }
    enforceScrollBounds() {
        if (!this.geometry || !this.width) return;
        const bound = (value, a, b, max) => {
            a = clamp(0, a, max);
            b = clamp(0, b, max);
            if (b < a) {
                const c = (a + b) / 2;
                return c;
            }
            return clamp(a, value, b);
        }, old = this.project(this.geometry.scaleAge(this.geometry.maxAge), 0), now = this.project(this.geometry.scaleAge(0), 0);
        if (this.orientation === "horizontal") {
            this.scrollLeft = bound(this.scrollLeft, old.x * this.scale + this.ox - 32, now.x * this.scale + this.ox + Math.max(this.captionReserve(), this.allBranches ? 300 : 180) + 24 - this.width, this.scrollRangeX);
            if (this.allBranches) {
                if (this.scrollTop < this.oy) this.scrollTop = this.oy;
            } else this.scrollTop = bound(this.scrollTop, 60 * this.scale + this.oy - 36, (this.geometry.height - 60) * this.scale + this.oy + 36 - this.height, this.scrollRangeY);
        } else {
            this.scrollTop = bound(this.scrollTop, now.y * this.scale + this.oy - presentInset, old.y * this.scale + this.oy + 42 - this.height, this.scrollRangeY);
            if (!this.allBranches) this.scrollLeft = bound(this.scrollLeft, 60 * this.laneFactor() * this.scale + this.ox - 40, (this.geometry.height - 60) * this.laneFactor() * this.scale + this.ox + 180 - this.width, this.scrollRangeX);
        }
    }
    frameBranch(id) {
        const p = this.positions.get(id);
        if (!p) return;
        if (this.allBranches) {
            this.center(this.worldAt().x, p.y, this.width / 2, 80);
            this.requestRender();
            return;
        }
        const a = this.project(p.x, p.bandTop), b = this.project(Math.max(p.x + 80, p.endX), p.bandBottom), bw = Math.abs(b.x - a.x) + 100, bh = Math.abs(b.y - a.y) + 100;
        this.scale = clamp(this.fitScale, Math.min((this.width - 220) / bw, (this.height - 80) / bh), 4);
        this.setSpace();
        this.center((p.x + Math.max(p.x + 80, p.endX)) / 2, p.y, this.width / 2 - 70, this.height / 2);
        this.requestRender();
    }
    markerPoint(p) {
        return this.point(p, !isClade(p.n));
    }
    displayAsset(n) {
        if (isClade(n) && ![ "genus", "subgenus" ].includes(n.rank) && n.image?.name !== n.scientific) return null;
        return n.image;
    }
    detailedVerticalLabel(ctx, p, dark) {
        const a = p.screen, n = p.n, asset = this.displayAsset(n), label = (n.extinct ? "† " : n.statusUnknown ? "? " : "") + n.name, img = asset ? this.image(asset) : null, aspect = asset ? (asset.width || 1) / (asset.height || 1) : 1, iw = img ? Math.min(24, 24 * aspect) : 0, ih = img ? iw / aspect : 0;
        ctx.font = "13px Atlas,Arial,sans-serif";
        const parts = this.wrapLabel(ctx, label, 158 - (this.videoCount(n) ? 17 : 0)), height = parts.length * 15 + (ih ? ih + 8 : 0) + 8, left = a.x - 8, below = a.y + 14, y = clamp(40, below + height < this.height - 12 ? below : a.y - height - 12, this.height - height - 8), ink = this.screenInk(left + 70, y + height / 2, dark);
        ctx.fillStyle = ink;
        ctx.save();
        ctx.strokeStyle = ink;
        ctx.globalAlpha = .4;
        ctx.lineWidth = .6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x, y > a.y ? y - 3 : y + height + 2);
        ctx.stroke();
        ctx.restore();
        let base = y + 13;
        if (img) {
            ctx.drawImage(this.raster(img, asset, ink === "#f6fcff"), left, y, iw, ih);
            base += ih + 6;
        }
        const tx = left + this.drawPlay(ctx, left, base - 4, n, ink);
        for (let k = 0; k < parts.length; k++) ctx.fillText(parts[k], tx, base + k * 15);
        return {
            id: p.id,
            x: left - 4,
            y: y - 4,
            w: 176,
            h: height + 8
        };
    }
    boundaryAt(x, y) {
        if (this.geometry.schematic) return null;
        const t = this.orientation === "horizontal" ? x : y;
        let best = null;
        for (const age of [ ...new Set([ 0, ...POSTER_BANDS.map(b => b[0]) ]) ]) {
            if (age > this.geometry.maxAge) continue;
            const p = this.point({
                x: this.geometry.scaleAge(age),
                y: 0
            }), v = this.orientation === "horizontal" ? p.x : p.y, d = Math.abs(v - t);
            if (d < 6 && (!best || d < best.distance)) best = {
                age: age,
                distance: d
            };
        }
        return best;
    }
    showBoundary(x, y, boundary) {
        if (!this.tooltip) return;
        this.tooltip.replaceChildren();
        const title = document.createElement("strong");
        title.textContent = boundary.age === 0 ? "Сейчас" : ageText(boundary.age) + " назад";
        this.tooltip.append(title);
        const detail = document.createElement("span"), band = POSTER_BANDS.find(b => b[0] === boundary.age);
        detail.textContent = boundary.age === 538.8 ? "Начало кембрия · кембрийский взрыв" : boundary.age === 0 ? "Современные виды и группы" : band ? "Начало интервала «" + band[3] + "»" : "";
        this.tooltip.append(detail);
        this.tooltip.hidden = false;
        this.tooltip.dataset.boundary = String(boundary.age);
        delete this.tooltip.dataset.taxon;
        this.tooltip.style.left = clamp(8, x + 14, this.width - 245) + "px";
        this.tooltip.style.top = clamp(8, y + 16, this.height - 100) + "px";
        this.hoverBoundary = boundary.age;
        this.requestRender();
    }
    drawBands(ctx) {
        this.bandHits = [];
        const pinned = new Set([ "bacteria", "archaea", "plants", "fungi", "molluscs", "arthropods", "rayfish", "squamates", "dinosaurs", "mammals", "primates", "bears", "cats", "dogs", "parrots" ]);
        let choices = [ ...this.positions.values() ].filter(p => !p.n.hidden && isClade(p.n) && (pinned.has(p.id) || p.parent === this.scope));
        choices = choices.filter(p => p.id !== this.scope && p.bandBottom - p.bandTop > 35);
        const active = [];
        for (const p of choices.sort((a, b) => b.depth - a.depth)) {
            if (active.some(a => p.bandTop <= a.bandTop && p.bandBottom >= a.bandBottom)) continue;
            active.push(p);
        }
        ctx.save();
        ctx.lineWidth = .65;
        for (const p of active) {
            const a = this.project(p.x, p.bandTop), b = this.project(Math.max(p.x + 20, p.endX), p.bandBottom), x = Math.min(a.x, b.x) * this.scale + this.ox - this.scrollLeft, y = Math.min(a.y, b.y) * this.scale + this.oy - this.scrollTop, w = Math.abs(a.x - b.x) * this.scale, h = Math.abs(a.y - b.y) * this.scale;
            if (w < 90 || h < 32 || x > this.width || x + w < 0 || y > this.height || y + h < 0) continue;
            ctx.strokeStyle = "#526e6b66";
            ctx.strokeRect(x, y, w, h);
            if (false) {
                ctx.font = "11px Atlas,Arial,sans-serif";
                ctx.fillStyle = labelInk(p.age, document.documentElement.dataset.theme === "dark");
                const tx = Math.max(9, x + 7), ty = Math.max(42, y + 15);
                if (tx < this.width - 110 && ty < this.height - 20) {
                    const text = p.n.name + " · " + p.children.length + " подгрупп";
                    ctx.globalAlpha = .8;
                    ctx.fillText(text, tx, ty, Math.min(w - 12, 245));
                    ctx.globalAlpha = 1;
                    this.bandHits.push({
                        id: p.id,
                        x: tx,
                        y: ty - 13,
                        w: Math.min(w - 12, 245),
                        h: 18
                    });
                }
            }
        }
        ctx.restore();
    }
    drawTimeBoundaries(ctx) {
        ctx.save();
        let total = 0;
        for (const age of this.geometry.schematic ? [ 0 ] : [ ...new Set([ 0, ...POSTER_BANDS.map(b => b[0]) ]) ]) {
            if (age > this.geometry.maxAge) continue;
            const p = this.point({
                x: this.geometry.scaleAge(age),
                y: 0
            }), v = this.orientation === "horizontal" ? p.x : p.y, max = this.orientation === "horizontal" ? this.width : this.height;
            if (v < 0 || v > max) continue;
            ctx.lineWidth = age === 0 ? 1.4 : this.hoverBoundary === age ? 1 : .45;
            ctx.strokeStyle = age === 0 ? "#48625f" : this.hoverBoundary === age ? "#536967" : "#7c898566";
            ctx.beginPath();
            if (this.orientation === "horizontal") {
                ctx.moveTo(v, 28);
                ctx.lineTo(v, this.height);
            } else {
                ctx.moveTo(0, v);
                ctx.lineTo(this.width, v);
            }
            ctx.stroke();
            total++;
        }
        ctx.restore();
        this.container.dataset.timeBoundaries = String(total);
        const now = this.point({
            x: this.geometry.scaleAge(0),
            y: 0
        });
        this.container.dataset.presentPosition = String(this.orientation === "horizontal" ? now.x : now.y);
    }
    drawMarkers(ctx) {
        this.markerHits = [];
        let count = 0;
        const paths = new Map, dark = document.documentElement.dataset.theme === "dark";
        ctx.save();
        for (const p of this.positions.values()) {
            for (const q of markerLocations(p, this.rootId, this.selected, this.hovered)) {
                const a = this.point(q);
                if (a.x < 0 || a.x > this.width || a.y < 29 || a.y > this.height - 7) continue;
                const color = labelInk(q.origin ? p.age : p.endAge, dark);
                if (!paths.has(color)) paths.set(color, new Path2D);
                const path = paths.get(color);
                path.moveTo(a.x + markerRadius, a.y);
                path.arc(a.x, a.y, markerRadius, 0, Math.PI * 2);
                count++;
                if (!p.n.hidden) this.markerHits.push({
                    id: p.id,
                    x: a.x - 5,
                    y: a.y - 5,
                    w: 10,
                    h: 10
                });
            }
        }
        for (const [color, path] of paths) {
            ctx.fillStyle = color;
            ctx.fill(path);
        }
        ctx.restore();
        this.container.dataset.drawnMarkers = String(count);
        this.container.dataset.markerRadius = String(markerRadius);
    }
    renderPeriods() {
        const el = document.querySelector("#period-axis");
        if (!el || !this.geometry) return;
        el.setAttribute("viewBox", `0 0 ${this.width} 28`);
        el.style.width = this.width + "px";
        if (this.geometry.schematic) {
            el.innerHTML = '<text x="12" y="19">Схема родства · без временной шкалы</text>';
            return;
        }
        if (this.orientation === "vertical") {
            const at = this.worldAt(this.width / 2, this.height / 2), age = this.geometry.inverseAge(at.x), band = POSTER_BANDS.find(([old, young]) => age <= old && age >= young);
            el.innerHTML = '<text x="12" y="19">' + (band?.[3] || "История жизни") + " · " + ageText(age) + " назад</text>";
            return;
        }
        el.innerHTML = POSTER_BANDS.map(([old, young, color, name]) => {
            if (young > this.geometry.maxAge) return "";
            const x = this.point({
                x: this.geometry.scaleAge(Math.min(old, this.geometry.maxAge)),
                y: 0
            }).x, end = this.point({
                x: this.geometry.scaleAge(young),
                y: 0
            }).x, left = Math.max(0, x), right = Math.min(this.width, end);
            if (right < 0 || left > this.width || right - left < 12) return "";
            const title = (old === 538.8 ? "Кембрийский взрыв · начало кембрия" : name) + ": " + ageText(old) + " — " + ageText(young) + (young ? " назад" : "");
            return "<g><title>" + title + '</title><rect x="' + left + '" y="0" width="' + (right - left) + '" height="28" fill="' + color + '" fill-opacity=".3"/>' + (right - left > 70 ? '<text x="' + (left + 8) + '" y="19">' + (old === 538.8 && right - left > 150 ? "Кембрий · взрыв" : name) + "</text>" : "") + "</g>";
        }).join("");
    }
    keepSelectionVisible() {
        const p = this.positions?.get(this.selected);
        if (!p || !this.width) return;
        const end = !isClade(p.n), at = this.point(p, end), right = this.width - Math.min(230, this.width * .32);
        let bottom = this.height - 40;
        if (innerWidth <= 800) {
            const card = document.querySelector("#inspector.open");
            if (card) bottom = Math.min(bottom, Math.max(70, card.getBoundingClientRect().top - this.container.getBoundingClientRect().top - 25));
        }
        if (at.x > right) this.scrollLeft += at.x - right; else if (at.x < 50) this.scrollLeft -= 50 - at.x;
        if (at.y > bottom) this.scrollTop += at.y - bottom; else if (at.y < 50) this.scrollTop -= 50 - at.y;
        this.requestRender();
    }
    requestRender() {
        this.scheduleWindow();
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
    raster(img, asset, light) {
        const key = asset.file + ":" + light;
        if (this.rasters.has(key)) return this.rasters.get(key);
        const aspect = (asset.width || img.naturalWidth) / (asset.height || img.naturalHeight), tile = document.createElement("canvas");
        tile.width = Math.max(1, Math.round(aspect >= 1 ? 128 : 128 * aspect));
        tile.height = Math.max(1, Math.round(aspect >= 1 ? 128 / aspect : 128));
        const c = tile.getContext("2d");
        c.drawImage(img, 0, 0, tile.width, tile.height);
        if (light) {
            c.globalCompositeOperation = "source-in";
            c.fillStyle = "#f6fcff";
            c.fillRect(0, 0, tile.width, tile.height);
        }
        this.rasters.set(key, tile);
        return tile;
    }
    registerCurve(id, depth, a, c1, c2, b) {
        let prev = a;
        for (let i = 1; i <= 16; i++) {
            const t = i / 16, u = 1 - t, q = {
                x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
                y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y
            }, seg = {
                id: id,
                depth: depth,
                a: prev,
                b: q
            };
            const x0 = clamp(-1, Math.floor((Math.min(prev.x, q.x) - 6) / 64), Math.ceil(this.width / 64)), x1 = clamp(-1, Math.floor((Math.max(prev.x, q.x) + 6) / 64), Math.ceil(this.width / 64)), y0 = clamp(-1, Math.floor((Math.min(prev.y, q.y) - 6) / 64), Math.ceil(this.height / 64)), y1 = clamp(-1, Math.floor((Math.max(prev.y, q.y) + 6) / 64), Math.ceil(this.height / 64));
            for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
                const key = x + "," + y;
                if (!this.edgeGrid.has(key)) this.edgeGrid.set(key, []);
                this.edgeGrid.get(key).push(seg);
            }
            prev = q;
        }
    }
    render() {
        if (!this.geometry || !this.width) return;
        if (this.allBranches && !this.virtualBatch) {
            this.ctx.setTransform(this.ratio || 1, 0, 0, this.ratio || 1, 0, 0);
            this.ctx.fillStyle = document.documentElement.dataset.theme === "dark" ? "#1a2527" : "#f7f9f7";
            this.ctx.fillRect(0, 0, this.width, this.height);
            return;
        }
        const started = performance.now(), left = this.scrollLeft, top = this.scrollTop, ctx = this.ctx, w = this.width, h = this.height, dark = document.documentElement.dataset.theme === "dark";
        this._paint = {
            left: left,
            top: top
        };
        ctx.setTransform(this.ratio || 1, 0, 0, this.ratio || 1, 0, 0);
        ctx.fillStyle = dark ? "#1a2527" : "#f7f9f7";
        ctx.fillRect(0, 0, w, h);
        for (const [older, younger, color] of POSTER_BANDS) {
            if (this.geometry.schematic) break;
            if (younger > this.geometry.maxAge) continue;
            const a = this.project(this.geometry.scaleAge(Math.min(older, this.geometry.maxAge)), 0), b = this.project(this.geometry.scaleAge(younger), 0);
            ctx.fillStyle = color;
            if (this.orientation === "horizontal") {
                const x = a.x * this.scale + this.ox - left, width = (b.x - a.x) * this.scale;
                if (x < w && x + width > 0) ctx.fillRect(x, 0, Math.ceil(width) + 1, h);
            } else {
                const y = b.y * this.scale + this.oy - top, height = (a.y - b.y) * this.scale;
                if (y < h && y + height > 0) ctx.fillRect(0, y, w, Math.ceil(height) + 1);
            }
        }
        const end = this.project(this.geometry.scaleAge(0), 0);
        ctx.fillStyle = this.geometry.schematic ? "#cfe5d7" : posterColor(0);
        if (this.orientation === "horizontal") {
            const x = end.x * this.scale + this.ox - left;
            ctx.fillRect(x, 0, 0, h);
        } else {
            const y = end.y * this.scale + this.oy - top;
            ctx.fillRect(0, Math.max(0, y - 48), w, 0);
        }
        if (dark) {
            ctx.fillStyle = "#001c2c32";
            ctx.fillRect(0, 0, w, h);
        }
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 28, w, Math.max(0, h - 28));
        ctx.clip();
        const edgeKey = [ this.scope, this.scale, left, top, this.geometry.height, this.width, this.height, this.orientation, this.nodes.size, this.allBranches ].join(":");
        if (this.edgeIndexKey !== edgeKey) {
            this.edgeIndexKey = edgeKey;
            this.edgeGrid = null;
        }
        this.visibleEdges = [];
        this.drawBands(ctx);
        const bandTime = performance.now();
        const oldest = this.point({
            x: this.geometry.scaleAge(this.geometry.maxAge),
            y: 0
        }), present = this.point({
            x: this.geometry.scaleAge(0),
            y: 0
        }), lineGradient = ctx.createLinearGradient(oldest.x, oldest.y, present.x, present.y);
        if (this.geometry.maxAge > 1e3) {
            const change = clamp(0, (this.geometry.scaleAge(635) - this.geometry.scaleAge(this.geometry.maxAge)) / (this.geometry.scaleAge(0) - this.geometry.scaleAge(this.geometry.maxAge)), .998);
            lineGradient.addColorStop(0, "#e4f8ff");
            lineGradient.addColorStop(change, "#e4f8ff");
            lineGradient.addColorStop(change + .001, dark ? "#d8eadb" : "#294d45");
            lineGradient.addColorStop(1, dark ? "#d8eadb" : "#294d45");
        } else {
            lineGradient.addColorStop(0, dark ? "#d8eadb" : "#294d45");
            lineGradient.addColorStop(1, dark ? "#d8eadb" : "#294d45");
        }
        const batches = new Map;
        let edgeCount = 0;
        const screen = (x, y) => {
            const p = this.project(x, y);
            return {
                x: p.x * this.scale + this.ox - left,
                y: p.y * this.scale + this.oy - top
            };
        };
        const curve = (p, from, to, stem = false) => {
            const a = screen(from.x, from.y), b = screen(to.x, to.y);
            if (Math.max(a.x, b.x) < -40 || Math.min(a.x, b.x) > w + 40 || Math.max(a.y, b.y) < -40 || Math.min(a.y, b.y) > h + 40) return;
            const dx = to.x - from.x, c1 = screen(from.x + dx * .15, from.y), c2 = screen(from.x + dx * .85, to.y), direct = p.n.directVideoCount > 0, highlight = this.selected === p.id || this.hovered === p.id;
            let alpha = stem && p.children.length ? .17 : .76;
            if (!highlight) {
                const row = (p.bandBottom - p.bandTop) * this.scale * this.laneFactor();
                alpha *= clamp(.12, row / 3, 1);
            }
            if (this.emphasis && !direct) alpha *= .17;
            alpha = Math.max(.035, Math.round(alpha * 16) / 16);
            const color = highlight ? "#153c36" : this.emphasis && direct ? "#643941" : lineGradient, key = color + ":" + alpha + ":" + (p.n.uncertain && !stem) + ":" + highlight;
            let batch = batches.get(key);
            if (!batch) {
                batch = {
                    path: new Path2D,
                    color: color,
                    alpha: alpha,
                    dashed: p.n.uncertain && !stem,
                    width: highlight ? 2.2 : direct && this.emphasis ? 1.8 : 1.05
                };
                batches.set(key, batch);
            }
            batch.path.moveTo(a.x, a.y);
            batch.path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
            if (!p.n.hidden) this.visibleEdges.push({
                id: p.id,
                depth: p.depth,
                a: a,
                c1: c1,
                c2: c2,
                b: b
            });
            edgeCount++;
        };
        for (const p of this.positions.values()) {
            if (p.parent) {
                const parent = this.positions.get(p.parent);
                curve(p, {
                    x: parent.x,
                    y: parent.y
                }, {
                    x: p.x,
                    y: p.y
                });
            }
            if (hasContinuation(p, this.rootId, this.selected, this.hovered)) curve(p, {
                x: p.x,
                y: p.y
            }, {
                x: p.endX,
                y: p.y
            }, true);
        }
        for (const b of batches.values()) {
            ctx.globalAlpha = b.alpha;
            ctx.strokeStyle = b.color;
            ctx.lineWidth = b.width;
            ctx.setLineDash(b.dashed ? [ 4, 4 ] : []);
            ctx.stroke(b.path);
        }
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        this.videoHits = [];
        const edgeTime = performance.now();
        this.drawTimeBoundaries(ctx);
        this.drawMarkers(ctx);
        const markerTime = performance.now();
        const candidates = [ ...this.positions.values() ].filter(p => !p.n.hidden).map(p => ({
            ...p,
            priority: Number(p.id === this.selected) * 1e5 + Number(overviewNames.has(p.id)) * 1e4 + Number(!!p.n.image && isSpecies(p.n) && /[А-Яа-яЁё]/.test(p.n.name)) * 1e3 + Number(p.n.directVideoCount > 0) * 100 - p.depth,
            screen: this.labelAnchor(p)
        })).filter(p => p.screen.x > -60 && p.screen.x < w - 8 && p.screen.y > 40 && p.screen.y < h - 12).sort((a, b) => b.priority - a.priority), occupied = [ {
            x: 0,
            y: 28,
            w: 58,
            h: 142
        }, {
            x: w - 58,
            y: 0,
            w: 58,
            h: 66
        }, {
            x: 0,
            y: h - 30,
            w: Math.min(w, 310),
            h: 30
        } ], hits = [], font = this.allBranches ? 13 : clamp(12, Math.round(11 + Math.log2(1 + this.scale * 3) * 2), 19), labelBuckets = new Map;
        for (const p of candidates) {
            if (!this.allBranches) {
                const key = Math.floor(p.screen.x / 20) + ":" + Math.floor(p.screen.y / 20), used = labelBuckets.get(key) || 0;
                if (used >= 12) continue;
                labelBuckets.set(key, used + 1);
            }
            const box = this.drawLabel(ctx, p, dark, occupied, font);
            if (box) {
                occupied.push(box);
                hits.push(box);
            }
        }
        const labelTime = performance.now();
        ctx.restore();
        if (false) {
            ctx.font = "11px Atlas,Arial,sans-serif";
            for (const [old, young, , name] of POSTER_BANDS) {
                const a = screen(this.geometry.scaleAge(Math.min(old, this.geometry.maxAge)), 0), b = screen(this.geometry.scaleAge(young), 0);
                ctx.fillStyle = labelInk((old + young) / 2, dark);
                if (this.orientation === "horizontal") {
                    const x = Math.max(10, a.x + 9), end = Math.min(this.width - 10, b.x);
                    if (end - x > 85) ctx.fillText(name, x, 19, end - x - 5);
                } else if (a.y - b.y > 55 && b.y > 4 && b.y < this.height - 30) ctx.fillText(name, Math.max(110, this.width - 185), b.y + 20, 175);
            }
        }
        this.hits = hits;
        this.syncButtons();
        this.syncColumnCaptions();
        this.drawOrigin(ctx);
        if (this.zoomProbe?.scope === this.scope && this.zoomProbe.orientation === this.orientation) {
            const at = this.worldAt(this.zoomProbe.x, this.zoomProbe.y);
            this.container.dataset.focusTimeRendered = this.geometry.inverseAge(at.x).toFixed(8);
            this.container.dataset.focusTimeError = (Math.abs(at.x - this.zoomProbe.worldTime) * this.scale).toFixed(3);
        }
        this.renderAxis();
        this.renderPeriods();
        this.drawTimes.push(performance.now() - started);
        if (this.drawTimes.length > 60) this.drawTimes.shift();
        Object.assign(this.container.dataset, {
            allBranches: String(this.allBranches),
            rowGap: String(this.allBranches ? this.orientation === "vertical" ? COLUMN : ROW : 0),
            scopeNodes: String(this.allBranches && this.virtualBatch ? this.virtualBatch.total : [ ...this.positions.values() ].filter(p => !p.n.hidden).length),
            virtual: String(!!this.virtual),
            windowNodes: String(this.positions.size),
            windowOffset: String(this.virtualBatch?.offset || 0),
            minScale: this.fitScale.toFixed(6),
            scale: this.scale.toFixed(6),
            lens: this.scope,
            selected: this.selected || "",
            orientation: this.orientation,
            timeMode: this.mode,
            loadedNodes: String(this.nodes.size),
            visibleNodes: String(hits.length),
            renderedEdges: String(edgeCount),
            frameMs: (this.drawTimes.reduce((a, b) => a + b, 0) / this.drawTimes.length).toFixed(2),
            frameLastMs: this.drawTimes.at(-1).toFixed(2)
        });
        const named = this.allBranches && this.virtualBatch ? this.virtualBatch.total : [ ...this.positions.values() ].filter(p => !p.n.hidden).length, detail = document.querySelector("#loaded-detail");
        if (detail) detail.textContent = named + (this.allBranches ? " таксонов · все ветви · прокрутка" : " таксонов в этой области");
        this.container.dataset.frameProfile = JSON.stringify({
            bands: Math.round(bandTime - started),
            edges: Math.round(edgeTime - bandTime),
            labels: Math.round(labelTime - markerTime),
            markers: Math.round(markerTime - edgeTime),
            dom: Math.round(performance.now() - labelTime)
        });
        this.updateZoom();
        this._paint = null;
    }
    drawOrigin(ctx) {
        if (this.allBranches || this.scope !== this.rootId || this.height < 300 || this.scale < this.fitScale * 2) return;
        const p = this.point({
            x: this.geometry.scaleAge(4500),
            y: 80
        });
        if (p.y < -50 || p.y > this.height || this.orientation === "horizontal" && (p.x < -260 || p.x > this.width)) return;
        const x = this.orientation === "vertical" ? Math.max(12, Math.min(p.x, this.width - 322)) : Math.max(12, p.x);
        ctx.fillStyle = "#f6fcff";
        ctx.font = "13px Atlas,Arial,sans-serif";
        ctx.fillText("До клеточной жизни", x, Math.max(30, p.y));
        ctx.font = "11px Atlas,Arial,sans-serif";
        ctx.fillText("Химическая эволюция: происхождение жизни исследуется", x, Math.max(30, p.y) + 19, 310);
    }
    syncButtons() {
        const keep = new Set;
        for (const h of [ ...this.hits, ...this.videoHits ]) {
            const play = h.action === "videos", key = play ? "play:" + h.id : h.id;
            keep.add(key);
            let b = this.buttons.get(key);
            if (!b) {
                b = document.createElement("button");
                b.type = "button";
                b.className = "map-node" + (play ? " map-play" : "");
                b.dataset.taxon = h.id;
                b.dataset.action = play ? "videos" : "taxon";
                b.onclick = e => {
                    if (e.detail === 0) (play ? this.onVideo : this.onSelect)?.(h.id);
                };
                this.layer.append(b);
                this.buttons.set(key, b);
            }
            const n = this.nodes.get(h.id);
            if (!n) continue;
            b.setAttribute("aria-label", play ? "Видео: " + n.name + " · " + h.count + " видео" : n.name + (n.scientific !== n.name ? " · " + n.scientific : ""));
            b.title = play ? "Показать " + h.count + " видео" : "";
            b.style.transform = "translate(" + h.x + "px," + h.y + "px)";
            b.style.width = h.w + "px";
            b.style.height = h.h + "px";
        }
        for (const [id, b] of this.buttons) if (!keep.has(id)) {
            b.remove();
            this.buttons.delete(id);
        }
    }
    renderAxis() {
        const el = document.querySelector("#time-axis");
        if (!el || !this.geometry) return;
        el.setAttribute("viewBox", `0 0 ${this.width} 38`);
        el.style.width = this.width + "px";
        const scope = this.nodes.get(this.scope);
        if (this.geometry.schematic) {
            const now = this.point({
                x: this.geometry.scaleAge(0),
                y: 0
            });
            el.innerHTML = '<text x="15" y="24">Схема родства · даты находок в карточках</text>' + (this.orientation === "horizontal" && now.x > 45 && now.x < this.width - 25 ? '<text x="' + now.x + '" y="24" text-anchor="middle">Сейчас</text>' : "");
            return;
        }
        if (this.orientation === "vertical") {
            el.innerHTML = '<text x="15" y="24">Сейчас сверху · вниз к древней жизни</text>';
            const ctx = this.ctx, ages = [ 0, 2.58, 23.03, 66, 145, 251.9, 538.8, 1e3, 2500, 4600 ];
            let last = -200;
            ctx.font = "11px Atlas,Arial,sans-serif";
            for (const a of ages) {
                if (a > this.geometry.maxAge) continue;
                const p = this.point({
                    x: this.geometry.scaleAge(a),
                    y: 0
                });
                if (p.y < 16 || p.y > this.height - 12 || Math.abs(p.y - last) < 45) continue;
                ctx.fillStyle = labelInk(a, document.documentElement.dataset.theme === "dark");
                ctx.fillText(ageText(a), 9, p.y);
                last = p.y;
            }
            return;
        }
        const all = this.geometry.maxAge > 1e3 ? [ 4600, 4e3, 3e3, 2500, 2e3, 1500, 1e3, 720, 635, 538.8, 485.4, 443.8, 419.2, 358.9, 298.9, 251.9, 201.4, 145, 100, 66, 23.03, 2.58, 0 ] : Array.from({
            length: 11
        }, (_, i) => this.geometry.maxAge * (1 - i / 10));
        let last = -200;
        const nowX = this.point({
            x: this.geometry.scaleAge(0),
            y: 0
        }).x, priorityAges = [ 0, 538.8, 298.9 ], priorityX = priorityAges.map(a => this.point({
            x: this.geometry.scaleAge(a),
            y: 0
        }).x).filter(x => x > 30 && x < this.width - 25);
        el.innerHTML = all.map(a => ({
            a: a,
            x: this.point({
                x: this.geometry.scaleAge(a),
                y: 0
            }).x
        })).filter(p => p.x > 30 && p.x < this.width - 25).filter(p => priorityAges.includes(p.a) || priorityX.every(x => Math.abs(p.x - x) > 76)).filter(p => {
            if (p.x - last < 76) return false;
            last = p.x;
            return true;
        }).map(p => `<text x="${p.x.toFixed(1)}" y="23" text-anchor="middle">${ageText(p.a).replace(" лет", "")}</text><path d="M${p.x.toFixed(1)} 31v7"/>`).join("");
    }
    async expand(id, {manual: manual = false} = {}) {
        if (this.expanding.has(id) || this.loaded.get(id)?.done || !manual && this.nodes.size > 5e3) return;
        this.expanding.add(id);
        this.container.setAttribute("aria-busy", "true");
        this.container.dataset.expanding = id;
        this.onStatus?.("Готовим названия и подгруппы…");
        try {
            const state = this.loaded.get(id) || {
                offset: 0
            }, result = await this.onExpand(id, state.offset);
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
            this.container.setAttribute("aria-busy", String(this.expanding.size > 0));
            if (!this.expanding.size) delete this.container.dataset.expanding;
            this.onExpansionChange?.();
        }
    }
    autoExpand() {
        if (this.allBranches || this.scale < .65) return;
        const target = this.zoomProbe?.scope === this.scope ? this.zoomProbe : {
            x: this.width / 2,
            y: this.height / 2
        };
        const candidates = this.hits.map(h => ({
            p: this.positions.get(h.id),
            distance: Math.hypot(h.x + h.w / 2 - target.x, h.y + h.h / 2 - target.y)
        })).filter(({p: p}) => p && (p.n.childCount > 0 || p.n.sourceTipCount > 1) && !this.loaded.get(p.id)?.done && p.children.length < 3 && (p.n.ott || p.n.pbdbId)).sort((a, b) => a.distance - b.distance).slice(0, 2).map(({p: p}) => p);
        for (const p of candidates) this.expand(p.id);
    }
}