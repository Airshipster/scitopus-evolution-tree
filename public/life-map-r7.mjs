import { scrollAxis, virtualGeometry, visibleRow, labelPlacement, ROW, COLUMN } from "./virtual-tree-r6.mjs";

import { videoBranchNodes, terminalAge, lastOccurrence, occurrenceRangeText, statusHoverText } from "./atlas-data-r7.mjs";

import { routeURL, assetURLs } from "./route-base.mjs";

import { laneRange, fitLane, timeExtent, coverageText } from "./atlas-view-r11.mjs";

import { cameraBounds } from "./atlas-camera-r12.mjs";

import { VectorScene, branchGradient } from "./atlas-vector-r12.mjs";

import { TextTiles, CurveIndex, curveDistance, labelPriority, fairLabels } from "./atlas-render-r12.mjs";

import { hasDescendants } from "./branch-state-r13.mjs";

import { treeRoutes, routeStyle, focusRoutes, routeHit, stableBox, routeDashed, uncertaintyNote, hiddenUncertaintyNote } from "./tree-routes-r15.mjs";

import { mergeReviewedStatus } from "./status-merge-r33.mjs";

import { windowWithCurrentEvidence } from "./window-status-r35.mjs";

import { withAncestry, ancestryIds, focalAxisAges } from "./atlas-ancestry-r17.mjs";

import { compactOverview, scopedOverviewCapacity, mapLabelAsset, overviewLabelPlacement, connectorLabelPlacement, taxonMeaning } from "./compact-overview-r42.mjs";

import { timePlacementNote } from "./time-evidence-r32.mjs";

import { AncestryRail, focusMarkers, raiseScopeOrigin, railLineageAges } from "./ancestry-rail-r18.mjs";

import { overviewWeights, landmarkWeights, atOverview, presentGroups, presentVisualAssets } from "./atlas-layout-r16.mjs";

import { presentExpansion, expansionDescription } from "./present-expansion-r45.mjs";

import { addSelectionGeometry } from "./selection-catalog-r51.mjs";

import { terminalRows, terminalPageWindow, placeTerminalRows } from "./scoped-terminal-r55.mjs";

const clamp = (lo, x, hi) => Math.max(lo, Math.min(hi, x));

export const POSTER_BANDS = [ [ 4600, 4e3, "#385fa4", "Катархей" ], [ 4e3, 3600, "#2c70ad", "Эоархей" ], [ 3600, 3200, "#2779b1", "Палеоархей" ], [ 3200, 2800, "#237eb4", "Мезоархей" ], [ 2800, 2500, "#1d86b6", "Неоархей" ], [ 2500, 2e3, "#008fb9", "Палеопротерозой" ], [ 2e3, 1600, "#009bbd", "Палеопротерозой" ], [ 1600, 1200, "#00a5c3", "Мезопротерозой" ], [ 1200, 1e3, "#00aec7", "Мезопротерозой" ], [ 1e3, 720, "#00b7cc", "Тоний" ], [ 720, 635, "#43bfd1", "Криогений" ], [ 635, 538.8, "#75cad7", "Эдиакарий" ], [ 538.8, 485.4, "#98d7df", "Кембрий" ], [ 485.4, 443.8, "#a9dee2", "Ордовик" ], [ 443.8, 419.2, "#b9e4e5", "Силур" ], [ 419.2, 358.9, "#c7e9e8", "Девон" ], [ 358.9, 298.9, "#d0ece9", "Карбон" ], [ 298.9, 251.9, "#d9eeeb", "Пермь" ], [ 251.9, 201.4, "#df93ad", "Триас" ], [ 201.4, 145, "#f2b27b", "Юра" ], [ 145, 66, "#ffe583", "Мел" ], [ 66, 23.03, "#dce17d", "Палеоген" ], [ 23.03, 2.58, "#c4dc8b", "Неоген" ], [ 2.58, 0, "#a5d4a5", "Четвертичный период" ] ];

export const POSTER_PALETTE = POSTER_BANDS.map(([a, , c]) => [ a, c ]);

export function posterColor(age) {
    return (POSTER_BANDS.find(([old, young]) => age <= old && age > young) || POSTER_BANDS.at(-1))[2];
}

export function focusedTimeMaximum(age, ancestorAge) {
    const usual = Math.max(.001, age * 1.14), band = POSTER_BANDS.find(([old, young]) => age <= old && age > young);
    return band && ancestorAge >= age && ancestorAge < usual && posterColor(ancestorAge) === band[2] ? Math.min(usual, band[0]) : usual;
}

export const presentLineInk = () => "#778681";

const inkCache = new Map;

export function labelInk(age) {
    const c = posterColor(age);
    if (inkCache.has(c)) return inkCache.get(c);
    const rgb = [ 1, 3, 5 ].map(k => {
        const x = parseInt(c.slice(k, k + 2), 16) / 255;
        return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
    });
    const ink = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] < .23 ? "#f6fcff" : "#183330";
    inkCache.set(c, ink);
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

export function layoutTree(nodes, rootId, maxAge, mode = "expanded", heightHint = 2400, stable = new Map, scopeAgeHint = null) {
    if (typeof mode === "boolean") mode = mode ? "linear" : "expanded";
    let scope = nodes.get(rootId);
    if (scope && rootId !== "life" && scopeAgeHint > 0 && !(scope.layoutAge > 0) && !(scope.age > 0) && !(scope.fossilOlder > 0) && !(scope.firstRecord > 0)) {
        const source = nodes;
        nodes = new Map(nodes);
        nodes.majorOverview = source.majorOverview;
        scope = {
            ...scope,
            layoutAge: scopeAgeHint,
            positionEstimated: true,
            scopeAgeInherited: true
        };
        nodes.set(rootId, scope);
    }
    const schematic = rootId !== "life" && !(scope?.layoutAge > 0) && !(scope?.age > 0) && !(scope?.fossilOlder > 0) && !(scope?.firstRecord > 0);
    const time = createAgeScale(maxAge, mode), positions = new Map, seen = new Set, memo = new Map;
    const weights = nodes.majorOverview && rootId === "life" ? landmarkWeights(nodes, rootId) : overviewWeights(nodes, rootId), weight = id => weights.get(id) || 0;
    const total = weight(rootId), unitKey = "@unit:" + rootId;
    if (!stable.has(unitKey)) stable.set(unitKey, (Math.max(1e3, heightHint) - 220) / Math.max(.001, total, rootId !== "life" && !scope?.children?.length ? Math.min(70, scope?.childCount || 0) : 0));
    const height = 220 + total * stable.get(unitKey);
    const visit = (id, parent, depth, top, bottom) => {
        const n = nodes.get(id);
        if (!n || seen.has(id)) return;
        seen.add(id);
        const unknownFossil = n.extinct && n.age == null && !n.scopeAgeInherited && !Number.isFinite(n.fossilOlder) && !(n.displayPositionMinAge > 0), unverifiedWithoutDate = (n.statusUnknown || n.statusProvisional) && !(n.layoutAge > 0) && !(n.age > 0), occurrence = unverifiedWithoutDate ? lastOccurrence(n) : null;
        const raw = unverifiedWithoutDate ? n.fossilOlder > 0 ? n.fossilOlder : occurrence?.older > 0 ? occurrence.older : null : unknownFossil ? null : (isClade(n) || n.children?.length > 0) && !(n.layoutAge > 0) && !(n.age > 0) ? null : Number.isFinite(n.layoutAge) ? n.layoutAge : Number.isFinite(n.age) ? n.age : null;
        const undatedModern = !schematic && !!parent && !n.hidden && isSpecies(n) && !n.extinct && !n.statusUnknown && !n.statusProvisional && !(n.age > 0) && !(n.ageMin > 0) && !(n.ageMax > 0) && !(n.layoutAge > 0) && !(n.fossilOlder > 0) && !(n.firstRecord > 0) && !(n.displayPositionMinAge > 0);
        const undatedFossil = !schematic && !!parent && unknownFossil && !(n.layoutAge > 0) && !(n.firstRecord > 0) && !lastOccurrence(n);
        const timeUncalibrated = undatedModern || undatedFossil || !schematic && !!parent && (!n.hidden || n.overviewCompressed) && !n.extinct && n.positionEstimated === true && !(n.age > 0) && !Number.isFinite(n.fossilOlder) && !(n.firstRecord > 0) && !(n.displayPositionMinAge > 0) && [ "kingdom", "phylum", "subphylum", "superphylum", "no rank" ].includes(n.rank) && isClade(n);
        let age = timeUncalibrated ? parent.age * .998 : schematic ? parent ? parent.age * .62 : maxAge * .9 : raw ?? (parent ? parent.age * .76 : maxAge * .93);
        if (parent) age = Math.min(age, parent.age * .998);
        age = clamp(1e-6, age, maxAge);
        if (n.displayPositionMinAge > 0) age = Math.min(parent?.age ?? maxAge, Math.max(age, n.displayPositionMinAge));
        const connectorTimeUncertain = !schematic && !!n.overviewConnector && (!(n.age > 0) || n.positionEstimated === true || Math.abs(age - n.age) > Math.max(1e-6, n.age * 1e-5));
        const endAge = terminalAge(n, age, schematic), p = {
            id: id,
            n: n,
            parent: parent?.id || null,
            age: age,
            endAge: endAge,
            originUndated: undatedModern || undatedFossil || connectorTimeUncertain || !!(n.scopeAgeInherited && isSpecies(n) && !n.extinct && !n.statusUnknown && !n.statusProvisional),
            timeUncalibrated: timeUncalibrated || !!n.scopeAgeInherited,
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
            return !q.n.extinct && !q.n.statusUnknown && !q.n.statusProvisional && (!q.children.length || q.n.statusEvidenceReviewed || q.n.confirmedExtantFromMDD) || q.hasLivingDescendant;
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
        majorOverviewRoot: rootId === "life" && !!nodes.majorOverview,
        majorOverviewScoped: rootId !== "life" && !!nodes.majorOverview,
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

export class BoundedLRU extends Map {
    constructor(limit, onEvict = null) {
        super();
        this.limit = Math.max(1, limit);
        this.onEvict = onEvict;
    }
    get(key) {
        if (!super.has(key)) return undefined;
        const value = super.get(key);
        super.delete(key);
        super.set(key, value);
        return value;
    }
    peek(key) {
        return super.get(key);
    }
    set(key, value) {
        if (super.has(key)) super.delete(key);
        super.set(key, value);
        while (this.size > this.limit) {
            const oldest = this.keys().next().value, evicted = super.get(oldest);
            super.delete(oldest);
            this.onEvict?.(evicted, oldest);
        }
        return this;
    }
    clear() {
        if (this.onEvict) for (const [key, value] of this) this.onEvict(value, key);
        super.clear();
    }
}

export function mergeWindowNode(existing, incoming) {
    const newer = Number.isInteger(incoming.statusReviewRevision) && (!Number.isInteger(existing.statusReviewRevision) || incoming.statusReviewRevision > existing.statusReviewRevision);
    if (newer) mergeReviewedStatus(existing, incoming);
    for (const key of [ "age", "ageMin", "ageMax", "ageStudyCount", "ageSources", "ageKind", "layoutAge", "fossilOlder", "fossilYounger", "firstRecord", "positionEstimated", "displayEndAge", "displayPositionMinAge", "lastOccurrenceOlderMa", "lastOccurrenceYoungerMa", "lastOccurrenceCount", "lastOccurrenceSource" ]) {
        if (newer) {
            if (key in incoming) existing[key] = incoming[key]; else delete existing[key];
        } else if (!(key in existing) && key in incoming) existing[key] = incoming[key];
    }
    for (const key of [ "virtualCode", "virtualStart", "virtualEnd", "virtualRow", "virtualComplete" ]) existing[key] = incoming[key];
    if ("visualAsset" in incoming) existing.visualAsset = incoming.visualAsset;
    if ("symbol" in incoming) existing.symbol = incoming.symbol;
    return existing;
}

export function mergeOverviewNode(existing, incoming) {
    mergeReviewedStatus(existing, incoming);
    for (const key of [ "lastOccurrenceOlderMa", "lastOccurrenceYoungerMa", "lastOccurrenceCount", "lastOccurrenceSource" ]) {
        if (key in incoming) existing[key] = incoming[key]; else delete existing[key];
    }
    Object.assign(existing, {
        visualAsset: incoming.visualAsset,
        symbol: null,
        overviewRemaining: incoming.overviewRemaining,
        descendantTotal: incoming.descendantTotal,
        overviewHasMore: incoming.overviewHasMore
    });
    return existing;
}

export function displayedOverviewNode(node, live) {
    if (!live || live === node) return node;
    return {
        ...node,
        name: !live.hidden && live.name ? live.name : node.name,
        scientific: !live.hidden && live.scientific ? live.scientific : node.scientific,
        visualAsset: "visualAsset" in live ? live.visualAsset : node.visualAsset
    };
}

const failedImageRetryMs = 5 * 60 * 1e3;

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
    return !p.contextAncestor && !p.n.hidden && p.id !== rootId && (!isClade(p.n) || !p.children?.length && !p.n.children?.includes("@outside-window")) && p.endX > p.x + .001;
}

export function markerLocations(p, rootId, selected, hovered) {
    if (p.n.hidden || p.contextAncestor) return [];
    const points = [ {
        x: p.x,
        y: p.y,
        origin: true,
        ...p.originUndated ? {
            undated: true
        } : {}
    } ];
    if (hasContinuation(p, rootId, selected, hovered)) points.push({
        x: p.endX,
        y: p.y,
        origin: false
    });
    return points;
}

export function clusterOverviewMarkers(hits, positions) {
    const clusters = [], other = [], bins = new Map, size = 16;
    for (const h of hits) {
        if (!positions.get(h.id)?.n.overviewConnector) {
            other.push(h);
            continue;
        }
        const x = h.x + h.w / 2, y = h.y + h.h / 2, col = Math.floor(x / size), row = Math.floor(y / size);
        let cluster;
        for (let dx = -1; dx <= 1 && !cluster; dx++) for (let dy = -1; dy <= 1 && !cluster; dy++) cluster = (bins.get(col + dx + ":" + (row + dy)) || []).find(c => Math.hypot(c.cx - x, c.cy - y) <= 8 && c.items.length < 8);
        if (cluster) {
            if (!cluster.items.some(v => v.id === h.id)) cluster.items.push(h);
        } else {
            cluster = {
                cx: x,
                cy: y,
                items: [ h ]
            };
            clusters.push(cluster);
            const key = col + ":" + row;
            if (!bins.has(key)) bins.set(key, []);
            bins.get(key).push(cluster);
        }
    }
    const grouped = clusters.map(c => {
        if (c.items.length === 1) return c.items[0];
        const left = Math.min(...c.items.map(h => h.x)), top = Math.min(...c.items.map(h => h.y)), right = Math.max(...c.items.map(h => h.x + h.w)), bottom = Math.max(...c.items.map(h => h.y + h.h));
        return {
            id: c.items[0].id,
            ids: c.items.map(h => h.id),
            x: left,
            y: top,
            w: right - left,
            h: bottom - top,
            action: "pointGroup"
        };
    });
    return [ ...grouped, ...other ];
}

const recordFormatter = new Intl.NumberFormat("ru-RU");

const fmtRecords = n => recordFormatter.format(n);

export class LifeMap {
    constructor(options) {
        Object.assign(this, options);
        this.routingStyle = routeStyle(options.routingStyle);
        this.allBranches = options.allBranches === true;
        this.wide = options.wide === true;
        this.videoMode = options.videoMode || "all";
        this.videoSection = options.videoSection || "";
        this.overviewBatch = null;
        this.lineages = new Map;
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
        this.images = new BoundedLRU(256, img => {
            img.onload = null;
            img.onerror = null;
            if (!img.complete) img.removeAttribute("src");
        });
        this.rasters = new BoundedLRU(256, tile => {
            tile.width = 0;
            tile.height = 0;
        });
        this.failedImages = new BoundedLRU(1024);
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
        this.container.insertAdjacentHTML("afterbegin", '<div id="map-scroll" class="map-scroll"><div id="scroll-space"></div></div><div id="map-empty" class="map-empty" role="status" hidden>В этой группе пока нет сопоставленных видео. Выберите «Все ветви» или другую группу.</div><canvas id="map-canvas" aria-hidden="true"></canvas><div id="map-hitlayer" role="group" aria-label="Видимые организмы"></div><div id="column-captions" role="group" aria-label="Названия видимых столбцов" hidden></div>');
        this.scroll = this.container.querySelector("#map-scroll");
        this.space = this.container.querySelector("#scroll-space");
        this.canvas = this.container.querySelector("#map-canvas");
        this.ctx = this.canvas.getContext("2d", {
            alpha: false
        });
        this.layer = this.container.querySelector("#map-hitlayer");
        this.columns = this.container.querySelector("#column-captions");
        this.tooltip = document.querySelector("#map-tooltip");
        this.container.insertAdjacentHTML("beforeend", '<div id="map-load-error" class="map-load-error" role="alert" hidden><p></p><button type="button">Повторить загрузку</button></div>');
        this.loadError = this.container.querySelector("#map-load-error");
        this.loadError.querySelector("button").onclick = () => this.retryLoad();
        this.scroll.addEventListener("scroll", () => {
            if (this.scroll.scrollLeft !== this.expectedNativeX || this.scroll.scrollTop !== this.expectedNativeY) this.cameraRevision = (this.cameraRevision || 0) + 1;
            if (this.scroll.scrollLeft !== this.expectedNativeX) this.scrollResidualX = 0;
            if (this.scroll.scrollTop !== this.expectedNativeY) this.scrollResidualY = 0;
            this.expectedNativeX = this.scroll.scrollLeft;
            this.expectedNativeY = this.scroll.scrollTop;
            this.enforceScrollBounds();
            this.syncSelectionViewport();
            this.syncTerminalViewport();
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
            this.pendingHover = null;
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
                if ((this.allBranches || this.geometry?.hasSelectionBranches || this.geometry?.terminalWindow) && this.orientation === "vertical") this.scrollLeft = this.scrollRangeX; else this.scrollTop = this.scrollRangeY;
                this.scheduleWindow();
                this.requestRender();
            } else if (e.key === "PageDown" || e.key === "PageUp") {
                e.preventDefault();
                const delta = e.key === "PageDown" ? 1 : -1;
                if ((this.geometry?.hasSelectionBranches || this.geometry?.terminalWindow) && this.orientation === "vertical") this.scrollBy({
                    left: delta * this.width * .8
                }); else this.scrollBy({
                    top: delta * this.height * .8
                });
            } else if (e.key === "Home") {
                e.preventDefault();
                this.onOverview();
            }
        });
        this.container.insertAdjacentHTML("beforeend", '<div id="present-groups" class="present-groups" role="group" aria-label="Современные группы"></div>');
        this.presentLayer = this.container.querySelector("#present-groups");
        this.ancestryRail = new AncestryRail(this);
        this.resize = new ResizeObserver(() => this.resizeCanvas());
        this.resize.observe(this.container);
        this.resize.observe(this.scroll);
        this.container.append(document.querySelector(".time-axis"));
        this.resizeCanvas();
        document.fonts?.ready.then(() => {
            this.textTiles?.clear();
            this.updateLegendBounds?.();
            this.requestRender();
        });
    }
    get scrollLeft() {
        return (this.scrollMinX || 0) + this.scroll.scrollLeft * (this.scrollFactorX || 1) + (this.scrollResidualX || 0);
    }
    set scrollLeft(v) {
        v = clamp(this.scrollMinX || 0, v, this.scrollRangeX);
        const relative = v - (this.scrollMinX || 0);
        this.scroll.scrollLeft = relative / (this.scrollFactorX || 1);
        this.scrollResidualX = relative - this.scroll.scrollLeft * (this.scrollFactorX || 1);
        this.expectedNativeX = this.scroll.scrollLeft;
    }
    get scrollTop() {
        return (this.scrollMinY || 0) + this.scroll.scrollTop * (this.scrollFactorY || 1) + (this.scrollResidualY || 0);
    }
    set scrollTop(v) {
        v = clamp(this.scrollMinY || 0, v, this.scrollRangeY);
        const relative = v - (this.scrollMinY || 0);
        this.scroll.scrollTop = relative / (this.scrollFactorY || 1);
        this.scrollResidualY = relative - this.scroll.scrollTop * (this.scrollFactorY || 1);
        this.expectedNativeY = this.scroll.scrollTop;
    }
    get scrollRangeY() {
        return (this.scrollMinY || 0) + Math.max(0, (this.scroll.scrollHeight - this.scroll.clientHeight) * (this.scrollFactorY || 1));
    }
    get scrollRangeX() {
        return (this.scrollMinX || 0) + Math.max(0, (this.scroll.scrollWidth - this.scroll.clientWidth) * (this.scrollFactorX || 1));
    }
    scrollBy({left: left = 0, top: top = 0}) {
        this.cameraRevision = (this.cameraRevision || 0) + 1;
        this.scrollLeft += left;
        this.scrollTop += top;
    }
    syncSelectionViewport() {
        const w = this.geometry?.selectionWindow;
        if (!w || !w.total || w.total <= w.end - w.start) return;
        const a = this.worldAt(0, 0).y, b = this.worldAt(this.width, this.height).y, first = Math.max(0, Math.min(w.total - 1, Math.floor((Math.min(a, b) - w.origin) / w.step))), last = Math.max(first, Math.min(w.total - 1, Math.ceil((Math.max(a, b) - w.origin) / w.step)));
        if ((w.start === 0 || first >= w.start + 12) && (w.end === w.total || last < w.end - 12)) return;
        const start = Math.max(0, Math.floor(Math.max(0, first - 32) / 64) * 64), end = Math.min(w.total, Math.max(start + 128, last + 33));
        this.selectionViewport = {
            start: start,
            end: end
        };
        this.relayout();
    }
    syncTerminalViewport() {
        const w = this.geometry?.terminalWindow;
        if (!w || !w.total || w.total <= w.end - w.start) return;
        const a = this.worldAt(0, 0).y, b = this.worldAt(this.width, this.height).y, first = Math.max(0, Math.min(w.total - 1, Math.floor((Math.min(a, b) - w.origin) / w.step))), last = Math.max(first, Math.min(w.total - 1, Math.ceil((Math.max(a, b) - w.origin) / w.step)));
        if ((w.start === 0 || first >= w.start + 12) && (w.end === w.total || last < w.end - 12)) {
            if (this.terminalLoading && this.terminalTarget !== w.start) {
                this.terminalWindowAbort?.abort();
                this.terminalTarget = w.start;
                this.terminalLoading = false;
            }
            return;
        }
        const start = Math.max(0, Math.floor(Math.max(0, first - 32) / 64) * 64);
        if (this.terminalTarget !== start) this.loadTerminalPage(start);
    }
    installTerminalPage(page) {
        this.terminalInjected ??= new Set;
        for (const id of this.terminalInjected) if (id !== this.selected) this.nodes.delete(id);
        this.terminalInjected.clear();
        for (const n of page.nodes) {
            if (!this.nodes.has(n.id)) {
                this.nodes.set(n.id, n);
                this.terminalInjected.add(n.id);
            } else mergeOverviewNode(this.nodes.get(n.id), n);
        }
        this.terminalBatch = page;
    }
    async loadTerminalPage(offset) {
        const scope = this.scope, serial = this.virtualSerial, key = scope + ":" + offset;
        this.terminalTarget = offset;
        this.terminalLoading = true;
        this.terminalWindowAbort?.abort();
        this.terminalWindowAbort = new AbortController;
        try {
            let page = this.terminalCache?.get(key);
            if (!page) {
                const r = await fetch(routeURL("/api/terminal-window?" + new URLSearchParams({
                    id: scope,
                    offset: String(offset),
                    limit: "160"
                })), {
                    signal: this.terminalWindowAbort.signal
                });
                if (!r.ok) throw Error("Terminal list unavailable");
                page = assetURLs(await r.json());
                this.terminalCache ??= new Map;
                this.terminalCache.set(key, page);
                if (this.terminalCache.size > 8) this.terminalCache.delete(this.terminalCache.keys().next().value);
            }
            if (this.scope !== scope || this.virtualSerial !== serial || this.terminalTarget !== offset) return;
            if (!page.eligible) throw Error("Terminal source list changed");
            const root = this.overviewBatch?.nodes.find(n => n.id === scope);
            if (!root || !terminalPageWindow(new Map([ [ scope, root ] ]), scope, page)) {
                this.terminalLoading = false;
                this.terminalBatch = null;
                this.terminalTarget = null;
                this.terminalCache?.clear();
                this.clearLoadError();
                this.relayout();
                this.onStatus?.("Некоторые связи источника уточняются. Доступна подробная карта.");
                this.onSelectionReady?.();
                return;
            }
            this.terminalLoading = false;
            this.clearLoadError();
            this.installTerminalPage(page);
            this.relayout();
            this.onStatus?.("Ближайшие записи: " + fmtRecords(page.total) + " · прокрутка");
        } catch (e) {
            if (this.terminalTarget === offset) this.terminalLoading = false;
            if (e.name !== "AbortError" && this.scope === scope && this.virtualSerial === serial && this.terminalTarget === offset) {
                this.terminalTarget = null;
                this.setLoadError("Не удалось загрузить участок списка. Повторите загрузку.", {
                    kind: "terminal",
                    offset: offset
                });
            }
        }
    }
    scheduleWindow() {
        if (!this.allBranches || !this.virtualBatch) return;
        const vertical = this.orientation === "vertical", row = visibleRow(vertical ? this.scrollLeft : this.scrollTop, vertical ? this.ox : this.oy, vertical), offset = Math.floor(Math.max(0, row - 24) / 96) * 96, key = this.scope + ":" + this.videoMode + ":" + this.videoSection + ":" + offset;
        if (this.geometry?.hasSelectionBranches && row >= this.virtualBatch.total) return;
        if (this.windowTarget === key) return;
        this.windowTarget = key;
        clearTimeout(this.windowTimer);
        this.windowTimer = setTimeout(() => this.loadWindow(offset), 35);
    }
    async loadWindow(offset = 0, first = false) {
        const scope = this.scope, serial = this.virtualSerial, camera = this.cameraRevision || 0, request = this.windowRequest = (this.windowRequest || 0) + 1, key = scope + ":" + this.videoMode + ":" + this.videoSection + ":" + offset;
        this.windowAbort?.abort();
        this.windowAbort = new AbortController;
        this.clearLoadError();
        this.container.dataset.loadingWindow = "true";
        try {
            let batch = this.virtualCache.get(key);
            if (!batch) {
                const r = await fetch(routeURL("/api/expanded-window?" + new URLSearchParams({
                    id: scope,
                    offset: String(offset),
                    limit: "160",
                    videos: this.videoMode,
                    section: this.videoSection
                })), {
                    signal: this.windowAbort.signal
                });
                if (!r.ok) throw Error("Expanded view unavailable");
                batch = assetURLs(await r.json());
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
                } else mergeWindowNode(this.nodes.get(n.id), n);
            }
            const view = this.captureCamera();
            this.acceptLineage(batch.lineage);
            const left = this.scrollLeft, top = this.scrollTop;
            this.virtualBatch = batch;
            this.virtual = true;
            this.geometry = withAncestry(virtualGeometry(windowWithCurrentEvidence(batch, this.nodes), this.maxAge(), this.mode, (nodes, id, age, mode) => layoutTree(nodes, id, age, mode, undefined, undefined, this.scopeAgeHint)), this.lineages?.get(scope), scope);
            if (this.videoMode !== "only") this.geometry = addSelectionGeometry(this.geometry, this.nodes.get(scope), this.selection, {
                allBranches: true,
                window: this.selectionViewport
            });
            this.positions = this.geometry.positions;
            this.setSpace();
            if (first && (this.cameraRevision || 0) === camera) {
                this.home({
                    automatic: true
                });
                this.onSelectionReady?.();
            } else if (view) this.restoreCamera(view); else {
                this.scrollLeft = left;
                this.scrollTop = top;
            }
            this.onStatus?.(batch.empty ? "Нет сопоставленных видео в этой группе" : batch.videosOnly ? "С видео: " + fmtRecords(batch.matchedBranches) + " · связующих таксонов: " + fmtRecords(batch.total - batch.matchedBranches) : "Все ветви раскрыты · " + fmtRecords(batch.total) + " записей");
            this.requestRender();
        } catch (e) {
            if (e.name !== "AbortError" && serial === this.virtualSerial && request === this.windowRequest && scope === this.scope) {
                this.setLoadError("Не удалось загрузить участок дерева. Повторите загрузку.", {
                    kind: "window",
                    offset: offset,
                    first: first
                });
                this.windowTarget = null;
            }
        } finally {
            if (serial === this.virtualSerial && request === this.windowRequest) {
                delete this.container.dataset.loadingWindow;
                this.onExpansionChange?.();
            }
        }
    }
    setVideoMode(mode, section = "", force = false) {
        if (!force && this.videoMode === mode && this.videoSection === section) return;
        this.videoMode = mode;
        this.videoSection = section;
        this.emphasis = mode === "highlight";
        this.virtualCache.clear();
        this.geometry = null;
        this.weightCache.clear();
        this.setScope(this.scope);
    }
    clearLoadError() {
        this.failedRequest = null;
        if (this.loadError) this.loadError.hidden = true;
        delete this.container.dataset.loadError;
    }
    setLoadError(message, request) {
        this.failedRequest = {
            ...request,
            scope: this.scope
        };
        this.container.dataset.loadError = request.kind;
        if (this.loadError) {
            this.loadError.querySelector("p").textContent = message;
            this.loadError.hidden = false;
        }
        this.onStatus?.(message);
    }
    retryLoad() {
        const failed = this.failedRequest;
        if (!failed || failed.scope !== this.scope) return;
        if (failed.kind === "terminal") return this.loadTerminalPage(failed.offset || 0);
        if (this.allBranches) return this.loadWindow(failed.offset || 0, !!failed.first);
        return this.loadOverview();
    }
    async probeTerminalBatch(batch, signal) {
        if (this.videoMode === "only" || this.selection?.count(this.nodes.get(this.scope))) return null;
        const nodes = new Map(batch.nodes.map(n => [ n.id, {
            ...n,
            children: []
        } ]));
        for (const n of nodes.values()) if (nodes.has(n.parent)) nodes.get(n.parent).children.push(n.id);
        const capacity = scopedOverviewCapacity(this.width, this.height, this.orientation);
        if (!terminalRows(nodes, this.scope, {
            complete: true,
            capacity: capacity
        })) return null;
        try {
            const r = await fetch(routeURL("/api/terminal-window?" + new URLSearchParams({
                id: this.scope,
                offset: "0",
                limit: "160"
            })), {
                signal: signal
            });
            if (!r.ok) return null;
            const page = assetURLs(await r.json());
            return page.eligible && page.scopeId === this.scope && page.total > capacity && terminalPageWindow(nodes, this.scope, page) ? page : null;
        } catch (e) {
            if (e.name === "AbortError") throw e;
            return null;
        }
    }
    async loadOverview() {
        const scope = this.scope, serial = this.virtualSerial, request = this.overviewRequest = (this.overviewRequest || 0) + 1, camera = this.cameraRevision || 0;
        this.overviewAbort?.abort();
        const abort = this.overviewAbort = new AbortController;
        this.clearLoadError();
        this.container.dataset.loadingWindow = "true";
        try {
            const r = await fetch(routeURL("/api/branch-overview?" + new URLSearchParams({
                id: scope,
                videos: this.videoMode,
                section: this.videoSection
            })), {
                signal: abort.signal
            });
            if (!r.ok) throw Object.assign(Error("Overview unavailable"), {
                status: r.status
            });
            const batch = assetURLs(await r.json()), terminal = await this.probeTerminalBatch(batch, abort.signal);
            if (request !== this.overviewRequest || serial !== this.virtualSerial || scope !== this.scope || this.allBranches) return;
            for (const n of batch.nodes) {
                if (!this.nodes.has(n.id)) this.nodes.set(n.id, n); else mergeOverviewNode(this.nodes.get(n.id), n);
            }
            if (terminal) {
                this.terminalCache = new Map([ [ scope + ":0", terminal ] ]);
                this.terminalTarget = 0;
                this.installTerminalPage(terminal);
            } else this.terminalBatch = null;
            const moved = (this.cameraRevision || 0) !== camera, view = moved ? this.captureCamera() : null, at = moved ? this.worldAt() : null, age = at ? this.geometry.inverseAge(at.x) : 0, oldRoot = this.positions?.get(scope), fraction = at && oldRoot ? (at.y - oldRoot.bandTop) / Math.max(1, oldRoot.bandBottom - oldRoot.bandTop) : .5;
            this.acceptLineage(batch.lineage);
            this.overviewBatch = batch;
            this.weightCache.clear();
            this.relayout();
            if (!moved) {
                this.fit({
                    automatic: true
                });
                this.onSelectionReady?.();
            } else if (view) this.restoreCamera(view); else {
                const root = this.positions.get(scope);
                this.center(this.geometry.scaleAge(age), root ? root.bandTop + fraction * (root.bandBottom - root.bandTop) : at.y);
                this.requestRender();
            }
            const shown = this.positions ? [ ...this.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor && !p.n.selectionBranch).length : batch.overviewShown;
            this.onStatus?.(batch.empty ? "В этой группе нет сопоставленных видео" : this.geometry.terminalWindow ? "Ближайшие записи: " + fmtRecords(this.geometry.terminalWindow.total) + " · прокрутка" : batch.videosOnly ? "С видео: " + fmtRecords(batch.matchedBranches) + " · связующих таксонов: " + fmtRecords(batch.total - batch.matchedBranches) : batch.overviewComplete && !this.familyLimited ? "Все отображаемые ветви в обзоре" : "Обзор: " + fmtRecords(shown) + " из " + fmtRecords(batch.total) + " записей · остальные доступны через «Раскрыть»");
        } catch (e) {
            if (e.name !== "AbortError" && serial === this.virtualSerial && request === this.overviewRequest && scope === this.scope) this.setLoadError(e.status === 404 ? "Этой ветви нет в текущем индексе. Это не означает, что у группы нет потомков." : "Не удалось загрузить ветвь. Данные не считаются отсутствующими — повторите загрузку.", {
                kind: "overview"
            });
        } finally {
            if (serial === this.virtualSerial && request === this.overviewRequest) {
                delete this.container.dataset.loadingWindow;
                this.onExpansionChange?.();
            }
        }
    }
    videoCount(n) {
        return Math.max(0, this.videoMode === "only" ? n.videoCount ?? 0 : this.nodes.get(n.id)?.videoCount ?? n.videoCount ?? 0);
    }
    acceptLineage(lineage) {
        if (!lineage?.complete || lineage.nodes?.at(-1)?.id !== this.scope) return;
        this.lineages ??= new Map;
        const prior = this.lineages.get(this.scope);
        this.lineages.set(this.scope, lineage);
        if (this.lineages.size > 32) this.lineages.delete(this.lineages.keys().next().value);
        for (const n of lineage.nodes) if (!this.nodes.has(n.id)) this.nodes.set(n.id, {
            ...n,
            children: []
        });
        if (!prior || prior.nodes.map(n => n.id + n.name).join("|") !== lineage.nodes.map(n => n.id + n.name).join("|")) this.onLineage?.();
    }
    captureCamera() {
        if (!this.geometry?.inverseAge || !this.width) return null;
        const probe = this.zoomProbe?.scope === this.scope ? this.zoomProbe : null, sx = probe?.x ?? this.width / 2, sy = probe?.y ?? this.height / 2, at = this.worldAt(sx, sy), age = this.geometry.inverseAge(at.x), root = this.positions?.get(this.scope);
        return {
            sx: sx,
            sy: sy,
            age: age,
            timeOffset: at.x - this.geometry.scaleAge(age),
            lane: at.y,
            fraction: root ? (at.y - root.bandTop) / Math.max(1e-6, root.bandBottom - root.bandTop) : .5
        };
    }
    restoreCamera(view) {
        const root = this.positions.get(this.scope), lane = this.allBranches || !root ? view.lane : root.bandTop + view.fraction * (root.bandBottom - root.bandTop), time = this.geometry.scaleAge(view.age) + view.timeOffset;
        this.center(time, lane, view.sx, view.sy);
        if (this.zoomProbe?.scope === this.scope) this.zoomProbe.worldTime = time;
        this.requestRender();
    }
    hoverTaxon(id) {
        if (id && !this.positions?.has(id)) return;
        this.pendingHover = null;
        if (this.hovered === id) return;
        this.hovered = id;
        this.hoverBoundary = null;
        if (this.tooltip) this.tooltip.hidden = true;
        this.requestRender();
    }
    displayNodes() {
        let nodes;
        if (this.overviewBatch) {
            nodes = new Map(this.overviewBatch.nodes.map(n => [ n.id, {
                ...n,
                children: []
            } ]));
            for (const n of nodes.values()) if (nodes.has(n.parent)) nodes.get(n.parent).children.push(n.id);
        } else nodes = this.nodes;
        nodes = this.videoMode === "only" ? videoBranchNodes(nodes, this.scope) : nodes;
        if (this.allBranches || this.videoMode === "only") {
            this.familyLimited = false;
            return nodes;
        }
        const maxNamed = scopedOverviewCapacity(this.width, this.height, this.orientation);
        this.scopedOverviewBudget = maxNamed;
        const canList = this.overviewBatch && this.terminalBatch?.scopeId === this.scope && !this.selection?.count(nodes.get(this.scope));
        if (canList) {
            const view = terminalPageWindow(nodes, this.scope, this.terminalBatch);
            if (view) {
                this.familyLimited = true;
                return view;
            }
        }
        const view = compactOverview(nodes, this.scope, {
            maxNamed: maxNamed,
            selected: this.selected,
            wide: this.wide
        });
        this.familyLimited = view.limited;
        return view.nodes;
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
        this.textTiles ??= new TextTiles;
        this.textTiles.draw(ctx, text, x, y, ink, this.ratio || 1);
    }
    ageColor(age) {
        return posterColor(age);
    }
    ageInk(age) {
        return labelInk(age);
    }
    agePeriod(age) {
        return POSTER_BANDS.find(([old, young]) => age <= old && age > young)?.[3] || "";
    }
    screenInk(x, y, dark) {
        if (this.geometry.schematic) return labelInk(0, dark);
        const at = this.worldAt(x, y), age = clamp(0, this.geometry.inverseAge(at.x), this.geometry.maxAge);
        return labelInk(age, dark);
    }
    textBackdrop(ctx, x, y, w, h) {
        if (!this.backdropRects?.length || w <= 0 || h <= 0) return;
        ctx.save();
        for (const r of this.backdropRects) {
            const left = Math.max(x, r.x), top = Math.max(y, r.y), right = Math.min(x + w, r.x + r.w), bottom = Math.min(y + h, r.y + r.h);
            if (right <= left || bottom <= top) continue;
            ctx.fillStyle = r.color;
            ctx.fillRect(left, top, right - left, bottom - top);
        }
        for (const tick of this.backdropTicks || []) {
            const v = tick.v;
            if (!(this.orientation === "horizontal" ? v >= x && v <= x + w : v >= y && v <= y + h)) continue;
            ctx.beginPath();
            ctx.strokeStyle = tick.color;
            ctx.lineWidth = tick.width;
            if (this.orientation === "horizontal") {
                ctx.moveTo(v, y);
                ctx.lineTo(v, y + h);
            } else {
                ctx.moveTo(x, v);
                ctx.lineTo(x + w, v);
            }
            ctx.stroke();
        }
        ctx.restore();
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
    overviewPlacement(p, a, width, height, occupied) {
        const y1 = this.point({
            x: p.x,
            y: p.bandTop
        }).y, y2 = this.point({
            x: p.x,
            y: p.bandBottom
        }).y, low = Math.min(y1, y2), high = Math.max(y1, y2), anchor = {
            ...a,
            y: clamp(low, a.y, high)
        };
        return overviewLabelPlacement(anchor, width, height, occupied, {
            w: this.width,
            h: this.height,
            low: low,
            high: high,
            extended: this.scope === "life",
            forwardOnly: !!this.geometry.majorOverviewRoot
        });
    }
    drawLabel(ctx, p, dark, occupied, font) {
        if (this.allBranches && this.orientation === "vertical") return this.detailedVerticalLabel(ctx, p, dark);
        let a = p.screen;
        const live = this.nodes.get(p.id), n = displayedOverviewNode(p.n, live), connector = !!n.overviewConnector && !this.allBranches && p.id !== this.selected, asset = connector ? null : mapLabelAsset(n, this.displayAsset(n)), label = (n.extinct ? "† " : n.statusUnknown || n.statusProvisional ? "? " : "") + n.name + (!connector && (n.selectionType === "group" || n.selectionType === "record-group") ? " +" + fmtRecords(n.childCount) : !connector && !this.allBranches && hasDescendants(n) && (n.overviewHasMore ?? !this.loaded.get(p.id)?.done) ? " +" + (Number.isFinite(n.overviewRemaining) ? fmtRecords(n.overviewRemaining) : "") : "") + (!n.selectionBranch && this.selection?.count(n) ? " · +" + fmtRecords(this.selection.count(n)) + " отбор" : ""), hasVideo = this.videoCount(n) > 0, aspect = asset ? (asset.width || 1) / (asset.height || 1) : 1, iconH = asset ? Math.min(this.allBranches ? 26 : this.geometry.majorOverviewRoot ? 19 : this.scope !== this.rootId && this.width < 640 ? 22 : 32, font * 2, (this.scope !== this.rootId && this.width < 640 ? 32 : 46) / Math.max(1, aspect)) : 0, iconW = asset ? iconH * aspect : 0;
        ctx.font = (p.id === this.selected ? "600 " : "400 ") + font + "px Atlas,Arial,sans-serif";
        const max = Math.max(85, Math.min(235, this.width - 70 - iconW - (hasVideo ? 17 : 0))), latin = !this.allBranches && p.id === this.selected && n.scientific !== n.name;
        const makeLayout = limit => {
            const lines = this.wrapLabel(ctx, label, limit), textWidth = Math.max(...lines.map(l => this.measure(ctx, l)));
            return {
                lines: lines,
                width: textWidth + iconW + (hasVideo ? 17 : 0) + 16,
                height: Math.max(iconH + 4, font * (lines.length * 1.18 + (latin ? .9 : 0)) + 5)
            };
        };
        const findBox = (anchor, l) => {
            const now = n.selectionBranch && this.orientation === "horizontal" ? this.point({
                x: this.geometry.scaleAge(0),
                y: 0
            }).x : this.width, limit = n.selectionBranch && this.orientation === "horizontal" && now > 45 && now < this.width ? now - 4 : this.width;
            if (n.selectionBranch && this.orientation === "horizontal") {
                if (this.allBranches) {
                    const right = anchor.x + 10 + l.width <= limit, x = right ? anchor.x + 10 : anchor.x - l.width - 10;
                    return x >= 5 && x + l.width <= limit ? {
                        x: x,
                        y: anchor.y - l.height / 2,
                        w: l.width,
                        h: l.height
                    } : null;
                }
                return labelPlacement(anchor, l.width, l.height, occupied, {
                    w: Math.min(this.width, limit + 8),
                    h: this.height
                });
            }
            return connector ? connectorLabelPlacement(anchor, l.width, l.height, occupied, {
                w: this.width,
                h: this.height
            }) : this.allBranches ? {
                x: anchor.x + 10,
                y: anchor.y - l.height / 2,
                w: l.width,
                h: l.height
            } : this.familyLimited && this.orientation === "horizontal" ? this.overviewPlacement(p, anchor, l.width, l.height, occupied) : labelPlacement(anchor, l.width, l.height, occupied, {
                w: this.width,
                h: this.height
            });
        };
        let layout = makeLayout(max), box = findBox(a, layout);
        const compactAt = anchor => {
            const limit = Math.floor(anchor.x - 80 - iconW - (hasVideo ? 17 : 0) - 16);
            if (limit < 45 || limit >= max) return false;
            const smaller = makeLayout(limit), candidate = findBox(anchor, smaller);
            if (!candidate) return false;
            a = anchor;
            layout = smaller;
            box = candidate;
            return true;
        };
        if (!box && !connector && !this.allBranches && this.scope !== this.rootId && this.orientation === "horizontal" && this.width < 640) {
            compactAt(a);
            if (!box) {
                const origin = this.point(p);
                if (Math.abs(origin.x - a.x) > 12 && origin.x > 0 && origin.x < this.width) {
                    const normal = makeLayout(max), alternate = findBox(origin, normal);
                    if (alternate) {
                        a = origin;
                        layout = normal;
                        box = alternate;
                    } else compactAt(origin);
                }
            }
        }
        const {lines: lines, width: width, height: height} = layout;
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
        let ink = this.screenInk(box.x + box.w / 2, box.y + box.h / 2, dark);
        if (!connector && (Math.abs(box.x - a.x - 10) > 3 || Math.abs(box.y + height / 2 - a.y) > 6)) {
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
        }
        ctx.fillStyle = ink;
        const base = lines.length === 1 ? box.y + height / 2 + font * .32 : box.y + font;
        tx += this.drawPlay(ctx, tx, base - font * .35, n, ink);
        for (let i = 0; i < lines.length; i++) {
            const lineY = base + i * font * 1.18;
            this.textBackdrop(ctx, tx - 2, lineY - font * .95, this.measure(ctx, lines[i]) + 4, font * 1.2);
            this.text(ctx, lines[i], tx, lineY, ink);
        }
        if (latin) {
            const latinFont = Math.max(10, font * .75), lineY = base + lines.length * font * 1.18;
            ctx.font = "italic " + latinFont + "px Atlas,Arial,sans-serif";
            this.textBackdrop(ctx, tx - 2, lineY - latinFont * .95, this.measure(ctx, n.scientific) + 4, latinFont * 1.2);
            ctx.fillText(n.scientific, tx, lineY);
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
        if (isClade(p.n)) return a;
        if (this.allBranches && (this.orientation === "vertical" ? a.x < 8 || a.x > this.width - 12 : a.y < 40 || a.y > this.height - 15)) return a;
        if (a.x > 8 && a.x < this.width - 12 && a.y > 40 && a.y < this.height - 15) return a;
        if (hasContinuation(p, this.rootId)) {
            const from = this.point(p), to = this.point(p, true);
            if (this.orientation === "horizontal" && from.y > pad && from.y < this.height - 30 && from.x < this.width - pad && to.x > pad) return {
                x: clamp(Math.max(pad, from.x), Math.min(to.x, this.width - pad), this.width - pad),
                y: from.y,
                pinned: true
            };
            if (this.orientation === "vertical" && from.x > pad && from.x < this.width - pad && Math.max(from.y, to.y) > pad && Math.min(from.y, to.y) < this.height - 30) return {
                x: from.x,
                y: clamp(pad, to.y, this.height - 30),
                pinned: true
            };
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
        this.onViewChange?.();
    }
    syncColumnCaptions() {
        if (!this.columns) return;
        const terminal = !!this.geometry?.terminalWindow;
        this.container.classList.toggle("terminal-captions", terminal && this.orientation === "vertical");
        if (this.orientation !== "vertical" || !terminal && (!this.allBranches || !this.virtualBatch || this.virtualBatch.empty)) {
            this.columns.hidden = true;
            this.columnKey = null;
            return;
        }
        this.columns.hidden = false;
        const labelled = new Set(this.hits.map(h => h.id)), cols = [ ...this.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor && !labelled.has(p.id)).map(p => ({
            p: p,
            a: this.markerPoint(p)
        })).filter(({a: a}) => a.x > (terminal ? 40 : -70) && a.x < this.width - 15).sort((a, b) => a.a.x - b.a.x), key = cols.map(({p: p, a: a}) => p.id + ":" + Math.round(a.x) + ":" + (a.y < 28 ? "above" : a.y > this.height - 12 ? "below" : "within") + ":" + this.videoCount(p.n)).join("|");
        if (key === this.columnKey) return;
        this.columnKey = key;
        this.columns.replaceChildren();
        for (let i = 0; i < cols.length; i++) {
            const {p: p, a: a} = cols[i], left = Math.max(52, a.x - 12), next = cols[i + 1] ? Math.max(52, cols[i + 1].a.x - 12) : this.width - 8, available = terminal ? Math.min(this.width - left - 8, next - left - 5) : this.width - left - 8;
            if (terminal && available < 24) continue;
            const row = document.createElement("div");
            row.className = "column-caption";
            row.style.left = left + "px";
            row.style.width = Math.max(terminal ? 24 : 50, Math.min(COLUMN - 18, available)) + "px";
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
            row.dataset.taxon = p.id;
            const name = document.createElement("button");
            name.className = "column-name";
            name.textContent = p.n.name;
            name.title = p.n.scientific + (a.y < 28 ? " · точка ветви выше текущего экрана" : a.y > this.height - 12 ? " · точка ветви ниже текущего экрана" : " · точка ветви на текущем экране");
            name.onclick = () => this.onSelect?.(p.id);
            const hint = document.createElement("small");
            hint.textContent = a.y < 28 ? "Точка выше" : a.y > this.height - 12 ? "Точка ниже" : "На карте";
            row.append(name, hint);
            this.columns.append(row);
        }
    }
    globalTimeReference() {
        if (!this.globalTimeAges && this.nodes?.has(this.rootId)) {
            const view = compactOverview(this.nodes, this.rootId, {
                maxNamed: 80
            }).nodes, geometry = layoutTree(view, this.rootId, 4600);
            this.globalTimeAges = new Map([ ...geometry.positions ].map(([id, p]) => [ id, p.age ]));
        }
        return this.globalTimeAges;
    }
    maxAge() {
        const n = this.nodes.get(this.scope);
        if (this.scope === this.rootId) return 4600;
        const source = n?.layoutAge || n?.age || n?.fossilOlder || n?.firstRecord;
        if (source > 0) {
            const lineage = this.lineages?.get(this.scope), chain = lineage?.complete && lineage.nodes?.at(-1)?.id === this.scope ? lineage.nodes.slice(0, -1) : [], parent = railLineageAges(chain, this.globalTimeReference?.()).filter(x => !x.hidden).at(-1), explicit = n?.layoutAge > 0 || n?.age > 0;
            return explicit && parent ? focusedTimeMaximum(source, parent.railDisplayAge) : Math.max(.001, source * 1.14);
        }
        if (this.scopeAgeHint > 0) return Math.max(.001, this.scopeAgeHint * 1.14, this.scopeTimeRangeHint || 0);
        return 114;
    }
    setScope(id, {fit: fit = false} = {}) {
        const changed = id !== this.scope || !this.geometry, previous = changed && !this.geometry?.schematic ? this.positions?.get(id) : null;
        this.scope = id;
        if (changed) {
            this.selectionViewport = null;
            this.terminalWindowAbort?.abort();
            this.terminalBatch = null;
            this.terminalTarget = null;
            this.terminalLoading = false;
            this.terminalCache?.clear();
            for (const terminalId of this.terminalInjected || []) if (terminalId !== this.selected) this.nodes.delete(terminalId);
            this.terminalInjected?.clear();
            this.scopeAgeHint = previous?.age > 0 ? previous.age : null;
            this.scopeTimeRangeHint = previous?.age > 0 && previous.age < (this.geometry?.maxAge || 0) * .01 ? this.geometry.maxAge : null;
            this.ancestryRail?.setScope(id);
            this.drawTimes = [];
            this.virtualSerial++;
            this.windowAbort?.abort();
            this.overviewAbort?.abort();
            this.clearLoadError();
            this.virtualBatch = null;
            this.overviewBatch = null;
            this.virtual = false;
            this.windowTarget = null;
            delete this.container.dataset.loadingWindow;
            this.layoutHeight = id === this.rootId ? 2400 : 6e3;
            this.relayout();
            if (this.ancestryRail) this.resizeCanvas();
            this.laneStretch = this.orientation === "vertical" ? Math.max(.01, (this.width - 130) / (this.geometry.height * .32)) : 1;
            this.setSpace();
            this.home({
                automatic: true
            });
            if (this.allBranches) {
                this.onStatus?.("Раскрываем полное дерево…");
                this.loadWindow(0, true);
            } else {
                this.onStatus?.("Компактный обзор");
                if (id !== this.rootId || this.videoMode === "only") this.loadOverview();
            }
        } else {
            if (this.failedRequest && !this.container.dataset.loadingWindow) this.retryLoad();
            this.requestRender();
        }
    }
    relayout(anchor) {
        const old = this.positions?.get(anchor), sx = this.zoomProbe?.scope === this.scope ? this.zoomProbe.x : this.width / 2, sy = this.zoomProbe?.scope === this.scope ? this.zoomProbe.y : this.height / 2, at = old && this.geometry ? this.worldAt(sx, sy) : null;
        const view = this.allBranches && this.virtualBatch ? null : this.displayNodes();
        this.geometry = this.allBranches && this.virtualBatch ? virtualGeometry(windowWithCurrentEvidence(this.virtualBatch, this.nodes), this.maxAge(), this.mode, (nodes, id, age, mode) => layoutTree(nodes, id, age, mode, undefined, undefined, this.scopeAgeHint)) : layoutTree(view, this.scope, this.maxAge(), this.mode, this.layoutHeight || 2400, this.weightCache, this.scopeAgeHint);
        if (this.allBranches && !this.virtualBatch) expandRows(this.geometry);
        if (view?.terminalWindow) placeTerminalRows(this.geometry, this.scope, view.terminalWindow);
        this.geometry = withAncestry(this.geometry, this.lineages?.get(this.scope), this.scope);
        if (this.videoMode !== "only") this.geometry = addSelectionGeometry(this.geometry, this.nodes.get(this.scope), this.selection, {
            allBranches: this.allBranches,
            window: this.selectionViewport
        });
        this.positions = this.geometry.positions;
        if (!this.allBranches) this.annotateCoverage();
        this.setSpace();
        if (old && at && this.positions.has(anchor)) {
            const next = this.positions.get(anchor), lane = expandedLane(at.y, old.bandTop, old.bandBottom, next.bandTop, next.bandBottom);
            this.center(at.x, lane, sx, sy);
        }
        this.requestRender();
    }
    annotateCoverage() {
        const range = p => this.overviewBatch ? [ p.n.virtualStart, p.n.virtualEnd ] : [ p.n.indexStart ?? p.n.virtualStart, p.n.indexEnd ?? p.n.virtualEnd ], named = [ ...this.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor && Number.isFinite(range(p)[0])), starts = [ ...new Set(named.map(p => range(p)[0])) ].sort((a, b) => a - b), lower = v => {
            let a = 0, b = starts.length;
            while (a < b) {
                const m = a + b >>> 1;
                if (starts[m] < v) a = m + 1; else b = m;
            }
            return a;
        };
        for (const p of named) {
            const [start, end] = range(p);
            if (!Number.isFinite(end)) continue;
            const shown = lower(end) - lower(start);
            p.n.overviewRemaining = Math.max(0, end - start - shown);
            p.n.overviewHasMore = p.n.overviewRemaining > 0;
        }
    }
    laneFactor() {
        return this.allBranches ? (this.orientation === "vertical" ? COLUMN / ROW : 1) / this.scale : this.laneStretch || 1;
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
        this.familyLimited = false;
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
        return this.unproject(((this._paint?.left ?? this.scrollLeft) + x - this.ox) / this.scale, ((this._paint?.top ?? this.scrollTop) + y - this.oy) / this.scale);
    }
    center(x, y, sx = this.width / 2, sy = this.height / 2) {
        const p = this.project(x, y);
        this.scrollLeft = p.x * this.scale + this.ox - sx;
        this.scrollTop = p.y * this.scale + this.oy - sy;
    }
    updateLegendBounds() {
        const legend = this.container.querySelector?.(".map-legend");
        if (!legend) return;
        const r = legend.getBoundingClientRect(), outer = this.container.getBoundingClientRect();
        this.legendBounds = r.width && r.height ? {
            x: Math.max(0, r.left - outer.left - 4),
            y: Math.max(0, r.top - outer.top - 4),
            w: r.width + 8,
            h: r.height + 8
        } : null;
    }
    resizeCanvas() {
        const w = this.scroll.clientWidth || this.container.clientWidth, h = this.scroll.clientHeight || this.container.clientHeight;
        if (!w || !h) return false;
        const ratio = Math.min(devicePixelRatio || 1, matchMedia("(max-width:800px)").matches ? 1.5 : 2), pixelWidth = Math.round(w * ratio), pixelHeight = Math.round(h * ratio);
        if (w === this.width && h === this.height && pixelWidth === this.canvas.width && pixelHeight === this.canvas.height) return false;
        const anchor = this.positions?.get(this.selected), point = anchor ? this.markerPoint(anchor) : null, anchorVisible = point && point.x >= 0 && point.x < this.width && point.y >= 0 && point.y < this.height;
        const wasFit = !!this.geometry && atOverview(this.scale, this.fitScale), oldWorld = this.geometry ? this.worldAt() : null, oldWidth = this.width || 0, oldHeight = this.height || 0;
        this.width = w;
        this.height = h;
        this.ox = w * .55;
        this.oy = h * .55;
        this.ratio = ratio;
        this.updateLegendBounds?.();
        if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
        if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
        this.canvas.style.width = w + "px";
        this.canvas.style.height = h + "px";
        this.baseGeometry = null;
        const scopedChanged = this.geometry && this.scope !== this.rootId && this.overviewBatch && !this.allBranches && this.videoMode !== "only" && this.scopedOverviewBudget !== scopedOverviewCapacity(w, h, this.orientation);
        if (scopedChanged) this.relayout(); else this.setSpace();
        if (wasFit) {
            this.fit({
                automatic: true
            });
            if (this.allBranches && oldWorld && oldWidth && oldHeight) this.center(this.worldAt().x, oldWorld.y);
        } else if (oldWorld) {
            this.center(oldWorld.x, oldWorld.y);
            if (w < oldWidth && anchorVisible) this.keepSelectionVisible();
        }
        if (this.geometry) {
            this.paintRequested = false;
            this.render();
            this.container.dataset.resizePaints = String(Number(this.container.dataset.resizePaints || 0) + 1);
        } else {
            this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            this.ctx.fillStyle = posterColor(4600);
            this.ctx.fillRect(0, 0, w, h);
        }
        return true;
    }
    captionReserve() {
        return this.allBranches ? clamp(90, this.width * .35, 360) : clamp(100, this.width * .17, 220);
    }
    setSpace() {
        if (!this.geometry || !this.width) return;
        const left = this.scrollLeft, top = this.scrollTop, span = this.geometry.scaleAge(0) - this.geometry.scaleAge(this.geometry.maxAge), timeFit = this.orientation === "horizontal" ? Math.max(60, this.width - (this.allBranches ? 96 : 48) - this.captionReserve()) / span : Math.max(60, this.height - (this.geometry.majorOverviewRoot ? 140 : 90)) / span;
        this.fitScale = this.wide && !this.allBranches ? timeExtent(this.orientation, this.width, this.height, this.captionReserve(), true) / span : timeFit;
        const bounds = cameraBounds(this), x = scrollAxis(this.width + Math.max(0, bounds.x.max - bounds.x.min), this.width), y = scrollAxis(this.height + Math.max(0, bounds.y.max - bounds.y.min), this.height);
        this.scrollMinX = bounds.x.min;
        this.scrollMinY = bounds.y.min;
        this.scrollFactorX = x.factor;
        this.scrollFactorY = y.factor;
        this.space.style.width = Math.ceil(x.physical) + "px";
        this.space.style.height = Math.ceil(y.physical) + "px";
        if (this.container?.dataset) this.container.dataset.compactFit = String(!this.wide && !this.allBranches && !this.geometry.hasSelectionBranches && !this.geometry.terminalWindow && atOverview(this.scale, this.fitScale));
        this.scrollLeft = left;
        this.scrollTop = top;
    }
    home(options) {
        if (this.geometry) this.fit(options);
    }
    fit({automatic: automatic = false} = {}) {
        if (!this.geometry) return;
        if (!automatic) this.cameraRevision = (this.cameraRevision || 0) + 1;
        this.setSpace();
        this.scale = this.fitScale;
        if (!this.allBranches) {
            this.laneStretch = fitLane(this.geometry, this.orientation, this.width, this.height, this.scale, this.wide);
            if (this.geometry.hasSelectionBranches || this.geometry.terminalWindow) this.laneStretch = Math.max(this.laneStretch, (this.orientation === "vertical" ? 140 : 28) / (Math.max(.001, this.scale) * 90));
        }
        this.setSpace();
        if (this.allBranches) {
            if (this.orientation === "horizontal") this.center((this.geometry.scaleAge(this.geometry.maxAge) + this.geometry.scaleAge(0)) / 2, 64, this.width / 2 - this.captionReserve() / 2 + 24, 64); else this.center((this.geometry.scaleAge(this.geometry.maxAge) + this.geometry.scaleAge(0)) / 2, 64, 64, this.height / 2);
        } else {
            const lanes = laneRange(this.geometry), horizontal = this.orientation === "horizontal", time = this.wide ? horizontal ? isClade(this.positions.get(this.scope)?.n) ? this.positions.get(this.scope).x : this.positions.get(this.scope)?.endX ?? this.geometry.scaleAge(this.geometry.maxAge) : this.geometry.scaleAge(0) : (this.geometry.scaleAge(this.geometry.maxAge) + this.geometry.scaleAge(0)) / 2;
            const spacious = this.wide && horizontal && this.geometry.majorOverviewRoot && this.scope === this.rootId;
            this.center(spacious ? this.geometry.scaleAge(0) : time, spacious ? lanes.low + Math.max(1, this.height / 2 - 90) / (Math.max(1e-6, this.scale) * Math.max(1e-6, this.laneStretch || 1)) : lanes.middle, horizontal ? this.wide ? spacious ? this.width - this.captionReserve() - 24 : 48 : this.width / 2 - this.captionReserve() / 2 : this.width / 2 - 5, horizontal ? this.height / 2 - 13 : this.wide ? 48 : this.height / 2);
        }
        if (this.geometry.terminalWindow && !this.geometry.hasSelectionBranches) {
            const h = this.orientation === "horizontal", first = [ ...this.positions.values() ].find(p => p.n.terminalRow === 0);
            if (first) this.center((this.geometry.scaleAge(this.geometry.maxAge) + this.geometry.scaleAge(0)) / 2, first.y, h ? this.width / 2 - this.captionReserve() / 2 : 110, h ? 110 : this.height / 2);
        }
        if (this.geometry.hasSelectionBranches) {
            const group = [ ...this.positions.values() ].find(p => p.n.selectionType === "group" && p.children.length), first = group && this.positions.get(group.children[0]);
            if (first) {
                const h = this.orientation === "horizontal";
                this.center((group.x + first.x) / 2, first.y, h ? this.width * .45 : 110, h ? 110 : this.height * .55);
            }
        }
        raiseScopeOrigin(this);
        this.enforceScrollBounds();
        this.requestRender();
    }
    syncRoutes() {
        if (this.routeGeometry !== this.geometry || this.routeStyle !== this.routingStyle) {
            this.routeGeometry = this.geometry;
            this.routeStyle = this.routingStyle;
            this.routeScene = treeRoutes(this.positions, {
                style: this.routingStyle,
                rootId: this.rootId,
                continues: hasContinuation
            });
        }
        return this.routeScene;
    }
    setRoutingStyle(value) {
        value = routeStyle(value);
        if (value === this.routingStyle) return;
        this.routingStyle = value;
        this.vectorScene = null;
        this.baseGeometry = null;
        this.edgeIndexKey = null;
        this.edgeGrid = null;
        this.hideTooltip();
        this.requestRender();
    }
    setWide(value) {
        if (this.wide === value) return;
        this.wide = value;
        this.zoomProbe = null;
        if (this.scope === this.rootId && this.geometry?.majorOverviewRoot && !this.allBranches) this.relayout();
        this.fit();
    }
    setOrientation(value) {
        if (![ "horizontal", "vertical" ].includes(value) || this.orientation === value) return;
        this.orientation = value;
        this.laneStretch = value === "vertical" ? Math.min(1, Math.max(220, this.width - 80) / (this.geometry.height * .32)) : 1;
        if (this.scope !== this.rootId && this.overviewBatch && !this.allBranches && this.videoMode !== "only" && this.scopedOverviewBudget !== scopedOverviewCapacity(this.width, this.height, value)) this.relayout();
        this.setSpace();
        this.home();
    }
    setTimeMode(mode) {
        if (this.mode === mode) return;
        const at = this.worldAt(), age = this.geometry.inverseAge(at.x);
        this.mode = mode;
        this.relayout();
        this.center(this.geometry.scaleAge(age), at.y);
        this.requestRender();
    }
    zoomBy(factor, x = this.width / 2, y = this.height / 2) {
        if (!this.geometry) return;
        this.cameraRevision = (this.cameraRevision || 0) + 1;
        if (factor < 1 && this.scale * factor <= this.fitScale * 1.02) {
            if (atOverview(this.scale, this.fitScale)) return;
            this.zoomProbe = null;
            this.fit();
            return;
        }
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
        if ((this.geometry?.hasSelectionBranches || this.geometry?.terminalWindow) && !e.ctrlKey && !e.metaKey && !e.altKey) {
            this.zoomProbe = null;
            if (this.orientation === "vertical") this.scrollBy({
                left: e.deltaX || e.deltaY,
                top: 0
            }); else this.scrollBy({
                left: e.shiftKey ? e.deltaY : e.deltaX,
                top: e.shiftKey ? 0 : e.deltaY
            });
            return;
        }
        if ((this.allBranches || this.wide || this.orientation === "vertical") && !e.ctrlKey && !e.metaKey && !e.altKey) {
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
        if (e.target.closest(".zoom-controls,.map-reset,#column-captions,#present-groups,#selection-popover,#selection-map-search")) return;
        this.presentPicker?.remove();
        this.presentPicker = null;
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
                this.cameraRevision = (this.cameraRevision || 0) + 1;
                this.zoomProbe = null;
                this.scrollLeft = this.drag.left - dx;
                this.scrollTop = this.drag.top - dy;
                this.container.classList.add("dragging");
            }
            return;
        }
        this.pendingHover = {
            x: e.clientX,
            y: e.clientY,
            taxon: e.target.closest("[data-taxon]")?.dataset.taxon
        };
        this.queueFrame();
    }
    pointerUp(e) {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) this.pinch = null;
        const drag = this.drag;
        this.drag = null;
        this.container.classList.remove("dragging");
        if (!drag || drag.moved) return;
        const r = this.container.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = [ ...this.videoHits, ...(this.markerHits || []).filter(h => h.action === "pointGroup"), ...this.hits, ...this.markerHits || [], ...this.bandHits || [] ].find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h), line = hit ? null : this.lineAt(x, y, null, true);
        if (hit?.action === "pointGroup") {
            this.showMarkerPicker(hit);
            return;
        }
        if (line && (this.positions.get(line.id)?.n || this.nodes.get(line.id))?.hidden) return;
        const id = hit?.id || line?.id;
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
    lineAt(x, y, current = null, includeHidden = false) {
        if (y < 28 || this.container.dataset.empty === "true") return null;
        if (!this.allBranches && this.vectorScene) return this.vectorScene.hit(x, y, this, current, includeHidden);
        if (!this.edgeGrid) this.edgeGrid = new CurveIndex(this.visibleEdges || []);
        const edges = this.edgeGrid.query(x, y, 7.5);
        if (includeHidden) {
            if (!this.hiddenHoverGrid) this.hiddenHoverGrid = new CurveIndex(this.hiddenHoverEdges || []);
            edges.push(...this.hiddenHoverGrid.query(x, y, 7.5));
        }
        return routeHit(edges.map(edge => ({
            id: edge.id,
            kind: edge.kind,
            parent: edge.parent,
            depth: edge.depth,
            distance: curveDistance(x, y, edge)
        })), current);
    }
    hoverAt(cx, cy, targetTaxon = null) {
        const r = this.container.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, point = stableBox(x, y, this.markerHits || [], this.hovered), box = point?.action === "pointGroup" ? point : stableBox(x, y, this.hits || [], this.hovered) || point || stableBox(x, y, this.bandHits || [], this.hovered);
        const line = box || targetTaxon ? null : this.lineAt(x, y, this.hovered, true), boundary = box || targetTaxon || line ? null : this.boundaryAt(x, y);
        if (boundary) {
            this.showBoundary(x, y, boundary);
            return;
        }
        if (this.hoverBoundary !== null && this.hoverBoundary !== undefined) {
            this.hoverBoundary = null;
            this.requestRender();
        }
        if (box?.action === "pointGroup") {
            const names = box.ids.map(id => this.positions.get(id)?.n?.name).filter(Boolean);
            if (!names.length) return;
            if (this.hovered !== box.id) {
                this.hovered = box.id;
                this.requestRender();
            }
            if (!this.tooltip) return;
            this.tooltip.replaceChildren();
            const title = document.createElement("strong");
            title.textContent = "Группы рядом";
            this.tooltip.append(title);
            const detail = document.createElement("span");
            detail.textContent = names.join(" · ") + " — нажмите, чтобы выбрать";
            this.tooltip.append(detail);
            if (box.ids.some(id => {
                const p = this.positions.get(id);
                return p && timePlacementNote(p.n, p, !!this.geometry?.schematic);
            })) {
                const note = document.createElement("span");
                note.textContent = "Некоторые положения на шкале условны; выберите группу для подробностей.";
                this.tooltip.append(note);
            }
            this.tooltip.dataset.markerGroup = "true";
            this.tooltip.hidden = false;
            this.tooltip.style.left = clamp(12, x + 14, this.width - 245) + "px";
            this.tooltip.style.top = clamp(12, y + 16, this.height - Math.max(100, this.tooltip.offsetHeight + 8)) + "px";
            return;
        }
        const id = targetTaxon || box?.id || line?.id, n = this.positions.get(id)?.n || this.nodes.get(id), hiddenLine = n?.hidden && line?.id === id && line.kind === "branch" && (n.uncertain || n.placementNote);
        if (!n || n.hidden && !hiddenLine) {
            this.hideTooltip();
            return;
        }
        if (n.selectionBranch) {
            this.tooltip.replaceChildren();
            const title = document.createElement("strong");
            title.textContent = n.name;
            const detail = document.createElement("span");
            detail.textContent = n.selectionType === "group" || n.selectionType === "record-group" ? "Каталожная классификация: " + fmtRecords(n.childCount) + " записей. Нажмите, чтобы раскрыть или свернуть. Время условно; это не доказанная родословная." : n.selectionType === "page" ? "Нажмите, чтобы перейти к другой странице." : "Группа, полученная отбором человеком. Время условно; это не датированная ветвь родства.";
            this.tooltip.append(title, detail);
            this.tooltip.dataset.taxon = id;
            this.tooltip.hidden = false;
            this.tooltip.style.left = clamp(12, x + 14, this.width - 245) + "px";
            this.tooltip.style.top = clamp(12, y + 16, this.height - Math.max(100, this.tooltip.offsetHeight + 8)) + "px";
            return;
        }
        delete this.tooltip?.dataset.boundary;
        delete this.tooltip?.dataset.markerGroup;
        if (this.hovered !== id) {
            this.hovered = id;
            this.requestRender();
        }
        if (!this.tooltip) return;
        if (hiddenLine) {
            this.tooltip.replaceChildren();
            const title = document.createElement("strong");
            title.textContent = "Схематичная развилка";
            this.tooltip.append(title);
            const detail = document.createElement("span");
            detail.textContent = hiddenUncertaintyNote(this.positions, id);
            this.tooltip.append(detail);
            this.tooltip.dataset.uncertainRelation = "true";
            this.tooltip.dataset.taxon = id;
            this.tooltip.hidden = false;
            this.tooltip.style.left = clamp(12, x + 14, this.width - 245) + "px";
            this.tooltip.style.top = clamp(12, y + 16, this.height - Math.max(100, this.tooltip.offsetHeight + 8)) + "px";
            return;
        }
        this.tooltip.replaceChildren();
        const title = document.createElement("strong");
        title.textContent = (n.rank === "species" ? "Вид" : n.rank === "genus" ? "Род" : n.rank === "order" ? "Отряд" : isClade(n) ? "Группа" : "Таксон") + " · " + n.name;
        this.tooltip.append(title);
        if (n.scientific !== n.name) {
            const small = document.createElement("small");
            small.textContent = n.scientific;
            this.tooltip.append(small);
        }
        const details = [ statusHoverText(n) ];
        if (this.selection?.count(n)) details.push("Дополнительные ветви отбора: " + fmtRecords(this.selection.count(n)));
        if (n.overviewConnector) {
            if (Number.isSafeInteger(n.descendantTotal) && n.descendantTotal > 0) details.push(fmtRecords(n.descendantTotal) + " записей в ветви");
            details.push("Нажмите, чтобы открыть группу");
        }
        if (n.directVideoCount) details.push(n.directVideoCount + " видео об этом таксоне");
        const shown = this.displayAsset(n);
        if (shown?.assetKind === "genus") details.push("изображён другой представитель этого рода"); else if (shown?.assetKind === "representative") details.push("изображён представитель группы, не общий предок");
        if (shown?.partial) details.push("частичное изображение");
        if (shown?.groupOnly) details.push("вид на изображении в источнике не указан");
        const summary = details.filter(Boolean).join(" · ");
        if (summary) {
            const detail = document.createElement("span");
            detail.textContent = summary;
            this.tooltip.append(detail);
        }
        const meaning = taxonMeaning(n);
        if (meaning) {
            const note = document.createElement("span");
            note.textContent = meaning;
            this.tooltip.append(note);
        }
        if (n.topologyConflictNote) {
            const note = document.createElement("span");
            note.textContent = n.topologyConflictNote;
            this.tooltip.append(note);
        }
        const timeNote = timePlacementNote(n, this.positions.get(id), !!this.geometry?.schematic);
        if (timeNote) {
            const note = document.createElement("span");
            note.textContent = timeNote;
            this.tooltip.append(note);
        }
        const occurrence = lastOccurrence(n);
        if (occurrence) {
            const note = document.createElement("span");
            note.textContent = "Последний интервал находок PBDB: " + occurrenceRangeText(occurrence) + ". Это не дата вымирания." + (occurrence.younger === 0 ? " Нулевая граница не подтверждает современный статус." : "");
            this.tooltip.append(note);
        }
        const relation = !line || line.kind === "branch" ? uncertaintyNote(this.positions, id) : "", previous = !line || line.kind === "branch" ? hiddenUncertaintyNote(this.positions, id) : "";
        if (relation || previous) {
            for (const text of [ relation, previous ].filter(Boolean)) {
                const note = document.createElement("span");
                note.textContent = text;
                this.tooltip.append(note);
            }
            this.tooltip.dataset.uncertainRelation = "true";
        } else delete this.tooltip.dataset.uncertainRelation;
        this.tooltip.dataset.taxon = id;
        this.tooltip.hidden = false;
        this.tooltip.style.left = clamp(12, x + 14, this.width - 245) + "px";
        this.tooltip.style.top = clamp(12, y + 16, this.height - Math.max(100, this.tooltip.offsetHeight + 8)) + "px";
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
    labelCandidates(limit) {
        if (this.labelOrderGeometry !== this.geometry || this.labelOrderRevision !== (this.contentRevision || 0)) {
            this.labelOrderGeometry = this.geometry;
            this.labelOrderRevision = this.contentRevision || 0;
            const visible = [ ...this.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor).map(p => {
                p.priority = labelPriority(p, {
                    scope: this.scope
                });
                return p;
            }).sort((a, b) => b.priority - a.priority);
            this.labelOrder = visible.filter(p => !p.n.overviewConnector);
            this.connectorOrder = visible.filter(p => p.n.overviewConnector);
            this.fairLabelOrder = fairLabels(this.labelOrder, true);
        }
        const order = this.scale < this.fitScale * 1.8 ? this.fairLabelOrder : this.labelOrder, out = [], buckets = new Map, seen = new Set, seeds = [ this.positions.get(this.selected) ].filter(p => p && !p.contextAncestor), clustered = new Set((this.markerHits || []).filter(h => h.action === "pointGroup").flatMap(h => h.ids));
        for (const p of [ ...seeds, ...order, ...this.allBranches ? [] : this.connectorOrder ]) {
            if (seen.has(p.id)) continue;
            seen.add(p.id);
            if (p.n.overviewConnector && clustered.has(p.id) && !seeds.includes(p)) continue;
            const a = this.labelAnchor(p);
            if (a.x <= -60 || a.x >= this.width - 8 || a.y <= 40 || a.y >= this.height - 12) continue;
            if (!this.allBranches) {
                const key = Math.floor(a.x / 20) + ":" + Math.floor(a.y / 20), used = buckets.get(key) || 0;
                if (used >= 2 && p.priority < 1e6 && !seeds.includes(p)) continue;
                buckets.set(key, used + 1);
            }
            p.screen = a;
            out.push(p);
            if (out.length >= limit) break;
        }
        return out;
    }
    drawFocus(ctx) {
        const id = this.hovered || this.selected, ids = ancestryIds(this.positions, id);
        this.container.dataset.focusPath = ids.join(",");
        this.container.dataset.focusRoot = ids.at(-1) || "";
        this.container.dataset.contextAncestors = String(this.geometry.contextNodes?.filter(n => !n.hidden).length || 0);
        for (const b of document.querySelectorAll("#breadcrumbs [data-taxon]")) b.classList.toggle("in-lineage", ids.includes(b.dataset.taxon));
        this.ancestryRail?.sync(ids);
        this.ancestryRail?.drawConnector(ctx, ids);
        this.container.dataset.focusNamedDots = "0";
        if (!this.positions.has(id) || this.container.dataset.empty === "true") return;
        const routes = focusRoutes(this.syncRoutes(), this.positions, id);
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const dashed of [ false, true ]) {
            ctx.beginPath();
            for (const r of routes) {
                const item = this.positions.get(r.id);
                if (routeDashed(item?.n, r.kind) !== dashed) continue;
                const a = this.point(r.a), b = this.point(r.b), c1 = this.point(r.c1), c2 = this.point(r.c2);
                ctx.moveTo(a.x, a.y);
                ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
            }
            ctx.setLineDash(dashed ? [ 4, 4 ] : []);
            ctx.strokeStyle = "#f4fff4";
            ctx.lineWidth = 4.8;
            ctx.stroke();
            ctx.strokeStyle = "#123e32";
            ctx.lineWidth = 2.4;
            ctx.stroke();
        }
        ctx.setLineDash([]);
        const markers = focusMarkers(this, ids);
        for (const marker of markers) {
            const position = this.positions.get(marker.id);
            ctx.beginPath();
            ctx.arc(marker.x, marker.y, markerRadius, 0, Math.PI * 2);
            ctx.fillStyle = position?.originUndated ? this.geometry.schematic ? "#e1e5e3" : posterColor(position.n.selectionBranch ? this.geometry.inverseAge(position.x) : position.age) : "#123e32";
            ctx.fill();
            ctx.strokeStyle = position?.originUndated ? "#123e32" : "#f4fff4";
            ctx.lineWidth = 1.25;
            ctx.stroke();
        }
        this.container.dataset.focusNamedDots = String(markers.length);
        if (this.positions.get(id).contextAncestor) {
            ctx.restore();
            return;
        }
        const p = this.point(this.positions.get(id), !isClade(this.positions.get(id).n) && !this.positions.get(id).contextAncestor);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#f4fff4";
        ctx.stroke();
        ctx.restore();
    }
    select(id, emphasis = false) {
        this.contentRevision = (this.contentRevision || 0) + 1;
        this.selected = id;
        this.emphasis = emphasis;
        this.selectedAtEnd = false;
        this.requestRender();
    }
    enforceScrollBounds() {
        if (!this.geometry || !this.width) return;
        this.scrollLeft = this.scrollLeft;
        this.scrollTop = this.scrollTop;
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
        return n.visualAsset ?? null;
    }
    detailedVerticalLabel(ctx, p, dark) {
        const a = p.screen, n = p.n, asset = mapLabelAsset(n, this.displayAsset(n)), label = (n.extinct ? "† " : n.statusUnknown || n.statusProvisional ? "? " : "") + n.name + (n.selectionType === "group" || n.selectionType === "record-group" ? " +" + fmtRecords(n.childCount) : ""), img = asset ? this.image(asset) : null, aspect = asset ? (asset.width || 1) / (asset.height || 1) : 1, iw = img ? Math.min(24, 24 * aspect) : 0, ih = img ? iw / aspect : 0;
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
        for (let k = 0; k < parts.length; k++) {
            const lineY = base + k * 15;
            this.textBackdrop(ctx, tx - 2, lineY - 12.35, this.measure(ctx, parts[k]) + 4, 15.6);
            ctx.fillText(parts[k], tx, lineY);
        }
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
        detail.textContent = boundary.age === 538.8 ? "Начало кембрия · кембрийский взрыв" : boundary.age === 0 ? "Настоящее: голоцен, четвертичный период, кайнозойская эра" : band ? "Начало интервала «" + band[3] + "»" : "";
        this.tooltip.append(detail);
        this.tooltip.hidden = false;
        this.tooltip.dataset.boundary = String(boundary.age);
        delete this.tooltip.dataset.taxon;
        this.tooltip.style.left = clamp(8, x + 14, this.width - 245) + "px";
        this.tooltip.style.top = clamp(8, y + 16, this.height - 100) + "px";
        this.hoverBoundary = boundary.age;
        this.requestRender();
    }
    drawBands() {
        this.bandHits = [];
    }
    drawTimeBoundaries(ctx) {
        this.backdropTicks = [];
        if (this.geometry.schematic) {
            if (!this.geometry.hasSelectionBranches) {
                this.container.dataset.timeBoundaries = "0";
                delete this.container.dataset.presentPosition;
                return;
            }
            const now = this.point({
                x: this.geometry.scaleAge(0),
                y: 0
            }), v = this.orientation === "horizontal" ? now.x : now.y;
            ctx.save();
            ctx.strokeStyle = presentLineInk();
            ctx.lineWidth = 2;
            ctx.beginPath();
            if (this.orientation === "horizontal") {
                ctx.moveTo(v, 0);
                ctx.lineTo(v, this.height);
            } else {
                ctx.moveTo(0, v);
                ctx.lineTo(this.width, v);
            }
            ctx.stroke();
            if (this.orientation === "vertical" && v >= 0 && v < this.height - 16) {
                ctx.fillStyle = labelInk(0);
                ctx.font = "10px Atlas,Arial,sans-serif";
                ctx.fillText("Сейчас", Math.max(8, this.width - 60), v + 13);
            }
            ctx.restore();
            this.backdropTicks.push({
                v: v,
                color: presentLineInk(),
                width: 2
            });
            this.container.dataset.timeBoundaries = "1";
            this.container.dataset.presentPosition = String(v);
            return;
        }
        ctx.save();
        let total = 0;
        const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
        for (const age of [ ...new Set([ 0, ...POSTER_BANDS.map(b => b[0]) ]) ]) {
            if (age > this.geometry.maxAge) continue;
            const p = this.point({
                x: this.geometry.scaleAge(age),
                y: 0
            }), v = this.orientation === "horizontal" ? p.x : p.y, max = this.orientation === "horizontal" ? this.width : this.height;
            if (v < 0 || v > max) continue;
            ctx.lineWidth = age === 0 ? 3.2 : this.hoverBoundary === age ? 1 : .45;
            ctx.strokeStyle = age === 0 ? presentLineInk(dark) : this.hoverBoundary === age ? "#536967" : "#7c898566";
            ctx.beginPath();
            if (this.orientation === "horizontal") {
                ctx.moveTo(v, 0);
                ctx.lineTo(v, this.height);
            } else {
                ctx.moveTo(0, v);
                ctx.lineTo(this.width, v);
            }
            ctx.stroke();
            this.backdropTicks.push({
                v: v,
                color: ctx.strokeStyle,
                width: ctx.lineWidth
            });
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
        if (!this.allBranches && this.vectorScene) {
            this.vectorScene.drawMarkers(ctx, this);
            return;
        }
        const dark = document.documentElement.dataset.theme === "dark", key = this.edgeIndexKey + "|" + dark;
        let cached = this.markerCache;
        if (!cached || cached.geometry !== this.geometry || cached.key !== key) {
            this.markerHits = [];
            let count = 0;
            const paths = new Map, rings = new Map;
            for (const p of this.positions.values()) for (const q of markerLocations(p, this.rootId, this.selected, this.hovered)) {
                const a = this.point(q);
                if (a.x < 0 || a.x > this.width || a.y < 29 || a.y > this.height - 7) continue;
                const color = labelInk(q.origin ? p.age : p.endAge, dark);
                if (q.undated) {
                    const background = this.geometry.schematic ? "#e1e5e3" : posterColor(p.n.selectionBranch ? this.geometry.inverseAge(p.x) : p.age), key = color + ":" + background;
                    if (!rings.has(key)) rings.set(key, {
                        color: color,
                        background: background,
                        path: new Path2D
                    });
                    const path = rings.get(key).path;
                    path.moveTo(a.x + markerRadius, a.y);
                    path.arc(a.x, a.y, markerRadius, 0, Math.PI * 2);
                } else {
                    if (!paths.has(color)) paths.set(color, new Path2D);
                    const path = paths.get(color);
                    path.moveTo(a.x + markerRadius, a.y);
                    path.arc(a.x, a.y, markerRadius, 0, Math.PI * 2);
                }
                count++;
                this.markerHits.push({
                    id: p.id,
                    x: a.x - 5,
                    y: a.y - 5,
                    w: 10,
                    h: 10
                });
            }
            cached = this.markerCache = {
                key: key,
                geometry: this.geometry,
                paths: paths,
                rings: rings,
                count: count
            };
        }
        ctx.save();
        for (const [color, path] of cached.paths) {
            ctx.fillStyle = color;
            ctx.fill(path);
        }
        for (const ring of cached.rings.values()) {
            ctx.fillStyle = ring.background;
            ctx.fill(ring.path);
            ctx.strokeStyle = ring.color;
            ctx.lineWidth = 1.2;
            ctx.stroke(ring.path);
        }
        ctx.restore();
        this.container.dataset.drawnMarkers = String(cached.count);
        this.container.dataset.markerRadius = String(markerRadius);
    }
    renderPeriods() {
        const el = document.querySelector("#period-axis");
        if (!el || !this.geometry) return;
        const dark = document.documentElement.dataset.theme === "dark", key = [ this.scale, this._paint?.left ?? this.scrollLeft, this._paint?.top ?? this.scrollTop, this.width, this.height, this.orientation, dark ].join("|");
        if (this.periodGeometry === this.geometry && this.periodKey === key) return;
        this.periodGeometry = this.geometry;
        this.periodKey = key;
        el.setAttribute("viewBox", `0 0 ${this.width} 28`);
        el.style.width = this.width + "px";
        if (this.geometry.schematic) {
            el.innerHTML = '<text x="12" y="19" style="fill:' + labelInk(0, dark) + '">Схема родства · без временной шкалы</text>';
            return;
        }
        if (this.orientation === "vertical") {
            const at = this.worldAt(this.width / 2, this.height / 2), age = this.geometry.inverseAge(at.x), band = POSTER_BANDS.find(([old, young]) => age <= old && age >= young);
            el.innerHTML = '<text x="12" y="19" style="fill:' + this.screenInk(12, this.height - 24, dark) + '">' + (band?.[3] || "История жизни") + " · " + ageText(age) + " назад</text>";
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
            return "<g><title>" + title + '</title><rect x="' + left + '" y="0" width="' + (right - left) + '" height="28" fill="' + color + '" fill-opacity=".3"/>' + (right - left > 70 ? '<text x="' + (left + 8) + '" y="19" style="fill:' + labelInk((old + young) / 2, dark) + '">' + (old === 538.8 && right - left > 150 ? "Кембрий · взрыв" : name) + "</text>" : "") + "</g>";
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
        this.paintRequested = true;
        this.scheduleWindow();
        this.queueFrame();
    }
    queueFrame() {
        if (!this.frame) this.frame = requestAnimationFrame(() => {
            const point = this.pendingHover;
            this.pendingHover = null;
            if (point && !this.drag) this.hoverAt(point.x, point.y, point.taxon);
            this.frame = 0;
            if (this.paintRequested) {
                this.paintRequested = false;
                this.render();
            }
        });
    }
    imageFailed(file) {
        const retryAt = this.failedImages.get(file);
        if (retryAt && retryAt > Date.now()) return true;
        if (retryAt) this.failedImages.delete(file);
        return false;
    }
    markImageFailed(file) {
        if (!file) return;
        const img = this.images.peek(file);
        if (img?.complete && img.naturalWidth) return;
        if (img) {
            img.onload = null;
            img.onerror = null;
            if (!img.complete) img.removeAttribute("src");
            this.images.delete(file);
        }
        this.failedImages.set(file, Date.now() + failedImageRetryMs);
    }
    clearImageFailure(file) {
        this.failedImages.delete(file);
    }
    image(asset) {
        if (!asset?.file || this.imageFailed(asset.file)) return null;
        const key = asset.file;
        let img = this.images.get(key);
        if (!img) {
            img = new Image;
            img.onload = () => {
                if (this.images.peek(key) !== img) return;
                img.onload = null;
                img.onerror = null;
                this.clearImageFailure(key);
                this.requestRender();
            };
            img.onerror = () => {
                if (this.images.peek(key) !== img) return;
                this.markImageFailed(key);
                this.requestRender();
            };
            this.images.set(key, img);
            img.src = key;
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
            this.ctx.fillStyle = this.geometry.schematic ? "#e1e5e3" : posterColor(this.geometry.maxAge);
            this.ctx.fillRect(0, 0, this.width, this.height);
            return;
        }
        const empty = !!(this.allBranches ? this.virtualBatch?.empty : this.overviewBatch?.empty), emptyBox = this.container.querySelector("#map-empty");
        if (emptyBox) emptyBox.hidden = !empty;
        this.container.dataset.videoMode = this.videoMode;
        this.container.dataset.empty = String(empty);
        const selectionLegend = this.container.querySelector("#selection-map-legend");
        if (selectionLegend) selectionLegend.hidden = !this.geometry.hasSelectionBranches;
        const started = performance.now(), left = this.scrollLeft, top = this.scrollTop, ctx = this.ctx, w = this.width, h = this.height, dark = document.documentElement.dataset.theme === "dark";
        this._paint = {
            left: left,
            top: top
        };
        ctx.setTransform(this.ratio || 1, 0, 0, this.ratio || 1, 0, 0);
        raiseScopeOrigin(this);
        this.syncRoutes();
        const baseKey = [ this.routingStyle, this.scope, this.scale, this.laneFactor(), left, top, w, h, dark, this.emphasis, this.contentRevision || 0 ].join("|"), baseReady = this.baseGeometry === this.geometry && this.baseKey === baseKey;
        let edgeCount = baseReady ? this.cachedEdgeCount : 0, bandTime = started, edgeTime = started, markerTime = started;
        if (baseReady) {
            ctx.drawImage(this.baseLayer, 0, 0, w, h);
        } else {
            const backdropBase = this.geometry.schematic ? "#e1e5e3" : posterColor(this.geometry.maxAge);
            this.backdropRects = [ {
                x: 0,
                y: 0,
                w: w,
                h: h,
                color: backdropBase
            } ];
            ctx.fillStyle = backdropBase;
            ctx.fillRect(0, 0, w, h);
            for (const [older, younger, color] of POSTER_BANDS) {
                if (this.geometry.schematic) break;
                if (younger > this.geometry.maxAge) continue;
                const a = this.project(this.geometry.scaleAge(Math.min(older, this.geometry.maxAge)), 0), b = this.project(this.geometry.scaleAge(younger), 0);
                ctx.fillStyle = color;
                if (this.orientation === "horizontal") {
                    const x = a.x * this.scale + this.ox - left, width = (b.x - a.x) * this.scale;
                    if (x < w && x + width > 0) {
                        const bandWidth = Math.ceil(width) + 1;
                        ctx.fillRect(x, 0, bandWidth, h);
                        this.backdropRects.push({
                            x: x,
                            y: 0,
                            w: bandWidth,
                            h: h,
                            color: color
                        });
                    }
                } else {
                    const y = b.y * this.scale + this.oy - top, height = (a.y - b.y) * this.scale;
                    if (y < h && y + height > 0) {
                        const bandHeight = Math.ceil(height) + 1;
                        ctx.fillRect(0, y, w, bandHeight);
                        this.backdropRects.push({
                            x: 0,
                            y: y,
                            w: w,
                            h: bandHeight,
                            color: color
                        });
                    }
                }
            }
            const end = this.project(this.geometry.scaleAge(0), 0);
            ctx.fillStyle = this.geometry.schematic ? "#e1e5e3" : posterColor(0);
            if (this.orientation === "horizontal") {
                const x = end.x * this.scale + this.ox - left, start = Math.max(0, x), span = Math.max(0, w - start);
                ctx.fillRect(start, 0, span, h);
                this.backdropRects.push({
                    x: start,
                    y: 0,
                    w: span,
                    h: h,
                    color: ctx.fillStyle
                });
            } else {
                const y = end.y * this.scale + this.oy - top, span = Math.max(0, Math.min(h, y));
                ctx.fillRect(0, 0, w, span);
                this.backdropRects.push({
                    x: 0,
                    y: 0,
                    w: w,
                    h: span,
                    color: ctx.fillStyle
                });
            }
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, w, h);
            ctx.clip();
            const edgeKey = [ this.routingStyle, this.scope, this.scale, left, top, this.geometry.height, this.width, this.height, this.orientation, this.nodes.size, this.allBranches ].join(":");
            if (this.edgeIndexKey !== edgeKey) {
                this.edgeIndexKey = edgeKey;
                this.edgeGrid = null;
            }
            this.visibleEdges = [];
            this.hiddenHoverEdges = [];
            this.hiddenHoverGrid = null;
            this.drawBands(ctx);
            bandTime = performance.now();
            const oldest = this.point({
                x: this.geometry.scaleAge(this.geometry.maxAge),
                y: 0
            }), present = this.point({
                x: this.geometry.scaleAge(0),
                y: 0
            }), lineGradient = branchGradient(ctx, this.geometry, oldest, present);
            const batches = new Map;
            edgeCount = 0;
            const screen = (x, y) => {
                const p = this.project(x, y);
                return {
                    x: p.x * this.scale + this.ox - left,
                    y: p.y * this.scale + this.oy - top
                };
            };
            if (!this.allBranches) {
                if (!empty) {
                    if (!this.vectorScene?.matches(this)) {
                        this.vectorScene = new VectorScene(this, {
                            color: age => labelInk(this.geometry.schematic ? 0 : age, dark),
                            background: age => this.geometry.schematic ? "#e1e5e3" : posterColor(age ?? 0),
                            continues: hasContinuation
                        });
                    }
                    edgeCount = this.vectorScene.drawLines(ctx, this);
                }
            } else {
                const curve = route => {
                    const p = this.positions.get(route.id), stem = route.kind !== "branch", from = route.a, to = route.b, a = screen(from.x, from.y), b = screen(to.x, to.y);
                    if (Math.max(a.x, b.x) < -40 || Math.min(a.x, b.x) > w + 40 || Math.max(a.y, b.y) < -40 || Math.min(a.y, b.y) > h + 40) return;
                    const c1 = screen(route.c1.x, route.c1.y), c2 = screen(route.c2.x, route.c2.y), direct = p.n.directVideoCount > 0, highlight = false;
                    let alpha = route.kind === "trunk" ? .45 : .76;
                    if (!highlight) {
                        const row = (p.bandBottom - p.bandTop) * this.scale * this.laneFactor();
                        alpha *= clamp(.12, row / 3, 1);
                    }
                    if (this.emphasis && !direct) alpha *= .17;
                    alpha = Math.max(.035, Math.round(alpha * 16) / 16);
                    const color = highlight ? "#153c36" : this.emphasis && direct ? "#643941" : lineGradient, dashed = routeDashed(p.n, route.kind), key = color + ":" + alpha + ":" + dashed + ":" + highlight;
                    let batch = batches.get(key);
                    if (!batch) {
                        batch = {
                            path: new Path2D,
                            color: color,
                            alpha: alpha,
                            dashed: dashed,
                            width: highlight ? 2.2 : direct && this.emphasis ? 1.8 : 1.05
                        };
                        batches.set(key, batch);
                    }
                    batch.path.moveTo(a.x, a.y);
                    batch.path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
                    const edge = {
                        id: p.id,
                        kind: route.kind,
                        parent: route.parent,
                        depth: p.depth,
                        a: a,
                        c1: c1,
                        c2: c2,
                        b: b
                    };
                    if (!p.n.hidden) this.visibleEdges.push(edge); else if (route.kind === "branch" && (p.n.uncertain || p.n.placementNote)) this.hiddenHoverEdges.push(edge);
                    edgeCount++;
                };
                if (!empty) for (const route of this.routeScene.routes) curve(route);
                this.edgesById = new Map;
                for (const edge of this.visibleEdges) {
                    if (!this.edgesById.has(edge.id)) this.edgesById.set(edge.id, []);
                    this.edgesById.get(edge.id).push(edge);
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
            }
            edgeTime = performance.now();
            this.drawTimeBoundaries(ctx);
            if (!empty) {
                this.drawMarkers(ctx);
                if (!this.allBranches) this.markerHits = clusterOverviewMarkers(this.markerHits, this.positions);
            } else this.markerHits = [];
            markerTime = performance.now();
            ctx.restore();
            this.baseLayer ??= document.createElement("canvas");
            if (this.baseLayer.width !== this.canvas.width || this.baseLayer.height !== this.canvas.height) {
                this.baseLayer.width = this.canvas.width;
                this.baseLayer.height = this.canvas.height;
            }
            this.baseLayer.getContext("2d").drawImage(this.canvas, 0, 0);
            this.baseKey = baseKey;
            this.baseGeometry = this.geometry;
            this.cachedEdgeCount = edgeCount;
        }
        this.drawFocus(ctx);
        this.videoHits = [];
        const hits = [], modern = this.modernGroups(baseKey), modernBoxes = modern.map(g => this.orientation === "horizontal" ? {
            x: g.edge + 14,
            y: g.lane - 13,
            w: this.width - g.edge - 14,
            h: 26
        } : {
            x: g.lane - 64,
            y: g.edge - 22,
            w: 128,
            h: 20
        }), font = this.allBranches ? 13 : this.geometry.majorOverviewRoot ? 13 : 14, occupied = [ {
            x: 0,
            y: 28,
            w: 64,
            h: 160
        }, {
            x: w - 58,
            y: 0,
            w: 58,
            h: 66
        }, ...this.geometry.terminalWindow && this.orientation === "vertical" ? [ {
            x: 0,
            y: 34,
            w: w - 16,
            h: 38
        } ] : [], ...this.geometry.majorOverviewScoped && this.legendBounds ? [ this.legendBounds ] : [ {
            x: 0,
            y: h - 78,
            w: w,
            h: 78
        } ], ...modernBoxes ], labelBudget = this.allBranches ? Infinity : Math.max(80, Math.min(220, Math.ceil(w * h / 4200))), candidates = empty ? [] : this.labelCandidates(labelBudget);
        const markerObstacles = (this.markerHits || []).map(h => ({
            x: h.x,
            y: h.y,
            w: h.w,
            h: h.h
        })), routeObstacles = !this.allBranches && this.routingStyle !== "curve" ? this.syncRoutes().routes.map(r => {
            const a = this.point(r.a), b = this.point(r.b);
            return {
                x: Math.min(a.x, b.x) - 1,
                y: Math.min(a.y, b.y) - 1,
                w: Math.abs(a.x - b.x) + 2,
                h: Math.abs(a.y - b.y) + 2
            };
        }).filter(b => b.x < this.width && b.y < this.height && b.x + b.w > 0 && b.y + b.h > 28) : [];
        let attempted = 0;
        for (const p of candidates) {
            attempted++;
            const obstacles = p.n.overviewConnector && p.id !== this.selected ? [ ...occupied, ...markerObstacles, ...routeObstacles ] : occupied, box = this.drawLabel(ctx, p, dark, obstacles, font);
            if (box) {
                occupied.push(box);
                hits.push(box);
            }
        }
        const labelTime = performance.now();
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
        this.syncPresentGroups(modern);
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
            scopeNodes: String(this.allBranches && this.virtualBatch ? this.virtualBatch.total : [ ...this.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor && !p.n.selectionBranch).length),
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
            labelAttempts: String(attempted),
            labelCandidates: String(candidates.length),
            routingStyle: this.routingStyle || "step",
            hovered: this.hovered || "",
            viewMode: this.allBranches ? "all" : this.wide ? "wide" : "compact",
            laneStretch: String(this.laneFactor()),
            laneTop: String(this.point({
                x: 0,
                y: laneRange(this.geometry).low
            }).y),
            laneBottom: String(this.point({
                x: 0,
                y: laneRange(this.geometry).high
            }).y),
            gridStartY: "0",
            renderedEdges: String(edgeCount),
            frameMs: (this.drawTimes.reduce((a, b) => a + b, 0) / this.drawTimes.length).toFixed(2),
            frameLastMs: this.drawTimes.at(-1).toFixed(2),
            familyLimited: String(!!this.familyLimited),
            renderer: "retained-canvas",
            geometryReused: String(baseReady),
            textCacheBytes: String(this.textTiles?.bytes || 0)
        });
        const named = this.allBranches && this.virtualBatch ? this.virtualBatch.total : [ ...this.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor && !p.n.selectionBranch).length, detail = document.querySelector("#loaded-detail");
        if (detail) detail.textContent = fmtRecords(named) + (this.allBranches ? " записей · все ветви · прокрутка" : " узлов в этом обзоре");
        const coverage = document.querySelector("#scope-coverage"), shown = [ ...this.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor && !p.n.selectionBranch).length, total = this.allBranches && this.virtualBatch ? this.virtualBatch.total : this.overviewBatch ? this.overviewBatch.total : this.scope === this.rootId ? this.globalNamedRecords || shown : (this.nodes.get(this.scope)?.descendantTotal ?? shown - 1) + 1;
        if (coverage) {
            const terminal = this.geometry.terminalWindow, value = terminal ? fmtRecords(terminal.total) + " · прокрутка" : coverageText({
                all: this.allBranches,
                shown: shown,
                total: total,
                complete: !!this.overviewBatch?.overviewComplete && !this.familyLimited
            });
            if (coverage.textContent !== value) coverage.textContent = value;
            coverage.title = terminal ? "Показаны ближайшие именованные записи группы с сохранением промежуточных связей. Прокручивайте список; вложенные ветви открываются при выборе." : this.familyLimited ? this.scope === this.rootId ? "Обзор показывает отобранные крупные группы и их связи. Выберите группу или нажмите «Раскрыть», чтобы увидеть подробности." : "В обзоре показана часть подгрупп по доступному месту. Выберите ветвь или нажмите «Раскрыть», чтобы увидеть остальные записи." : this.allBranches ? "Все доступные потомки включены. Браузер подгружает видимый участок." : this.overviewBatch?.overviewComplete ? "Все отображаемые ветви показаны. В исходном справочнике также могут быть исторические и служебные записи." : shown < total ? "В обзоре показана часть ветви. Нажмите, чтобы раскрыть всех потомков." : "Все доступные подгруппы этой ветви показаны.";
        }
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
        if (this.geometry.schematic || this.allBranches || this.scope !== this.rootId || this.height < 300 || this.scale < this.fitScale * 2) return;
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
    modernGroups(key) {
        if (this.presentGeometry !== this.geometry || this.presentCameraKey !== key) {
            this.presentGeometry = this.geometry;
            this.presentCameraKey = key;
            this.presentCaptions = presentGroups(this).filter(g => !g.n?.selectionBranch && !(this.geometry.hasSelectionBranches && g.id === this.scope));
        }
        return this.presentCaptions;
    }
    syncPresentGroups(groups) {
        if (!this.presentLayer) return;
        this.presentLayer.dataset.orientation = this.orientation;
        const horizontal = this.orientation === "horizontal", key = groups.map(g => g.id + ":" + Math.round(g.lane) + ":" + Math.round(g.anchorLane) + ":" + Math.round(g.edge) + ":" + (presentExpansion(g)?.count || 0) + ":" + (g.choices || []).map(c => c.id).join(",") + ":" + (g.n?.visualAsset?.file || "") + ":" + (g.assets || []).map(a => a.file).join(",")).join("|") + "|" + this.orientation + "|" + this.width;
        if (key === this.presentKey) return;
        this.presentKey = key;
        this.presentPicker = null;
        this.presentLayer.replaceChildren();
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.classList.add("present-connectors");
        svg.setAttribute("viewBox", `0 0 ${this.width} ${this.height}`);
        svg.setAttribute("aria-hidden", "true");
        for (const g of groups) {
            if (Math.abs(g.anchorLane - g.lane) < 5) continue;
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.classList.add("present-connector");
            if (horizontal) {
                const x = g.edge + 18;
                path.setAttribute("d", `M${g.edge + 2},${g.anchorLane} C${g.edge + 8},${g.anchorLane} ${g.edge + 11},${g.lane} ${x},${g.lane}`);
            } else {
                path.setAttribute("d", `M${g.anchorLane},${g.edge - 2} C${g.anchorLane},${g.edge - 7} ${g.lane},${g.edge - 7} ${g.lane},${g.edge - 12}`);
            }
            svg.append(path);
        }
        this.presentLayer.append(svg);
        for (const g of groups) {
            const expansion = presentExpansion(g), b = document.createElement("button");
            b.type = "button";
            if (!g.summaryOnly) b.dataset.taxon = g.id; else {
                b.dataset.summary = g.id;
                b.setAttribute("aria-haspopup", "true");
                b.setAttribute("aria-expanded", "false");
            }
            b.className = "present-group" + (g.summaryOnly ? " present-summary" : "");
            b.title = expansionDescription(g, expansion);
            b.setAttribute("aria-label", b.title);
            const left = horizontal ? g.edge + 20 : g.lane - 62, top = horizontal ? g.lane - 11 : g.edge - 22;
            b.style.left = left + "px";
            b.style.top = top + "px";
            b.style.width = (horizontal ? Math.min(230, this.width - left - 7) : 124) + "px";
            const assets = presentVisualAssets(g, n => this.displayAsset(n), file => this.imageFailed(file));
            for (const asset of assets) {
                const img = document.createElement("img");
                img.onerror = () => {
                    this.markImageFailed(asset.file);
                    img.hidden = true;
                    if (g.summaryOnly) {
                        this.presentKey = null;
                        this.requestRender();
                    }
                };
                img.src = asset.file;
                img.alt = "";
                img.title = asset.caption || "";
                b.append(img);
            }
            const span = document.createElement("span");
            span.className = "present-label";
            span.textContent = g.name;
            b.append(span);
            if (Number.isSafeInteger(expansion?.count) && expansion.count > 0) {
                const count = document.createElement("small");
                count.className = "present-count";
                count.textContent = "+" + fmtRecords(expansion.count);
                b.append(count);
            }
            b.onclick = () => g.summaryOnly ? this.showPresentPicker(g, b, expansion) : this.onFocus?.(g.id);
            this.presentLayer.append(b);
        }
        this.container.dataset.presentGroups = groups.map(g => g.id).join(",");
    }
    showMarkerPicker(hit) {
        if (!this.presentLayer || !hit?.ids?.length) return;
        this.presentPicker?.remove();
        const choices = hit.ids.map(id => this.positions.get(id)).filter(p => p && !p.n.hidden).sort((a, b) => a.depth - b.depth);
        if (!choices.length) return;
        const menu = document.createElement("div");
        menu.className = "present-picker marker-picker";
        menu.dataset.markerGroup = "true";
        menu.setAttribute("role", "group");
        menu.setAttribute("aria-label", "Выбрать группу на этой точке");
        const height = Math.min(240, Math.max(70, this.height - 80), Math.max(70, choices.length * 32 + 12));
        menu.style.maxHeight = height + "px";
        menu.style.overflowY = "auto";
        menu.style.left = clamp(8, hit.x + 14, this.width - 222) + "px";
        menu.style.top = clamp(38, hit.y + 14, this.height - height - 8) + "px";
        for (const p of choices) {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.taxon = p.id;
            button.textContent = p.n.name + (Number.isSafeInteger(p.n.descendantTotal) && p.n.descendantTotal > 0 ? " +" + fmtRecords(p.n.descendantTotal) : "");
            button.title = Number.isSafeInteger(p.n.descendantTotal) ? "Записей потомков в индексе: " + fmtRecords(p.n.descendantTotal) : "";
            button.onclick = () => {
                menu.remove();
                this.presentPicker = null;
                this.onSelect?.(p.id);
            };
            menu.append(button);
        }
        menu.onkeydown = e => {
            if (e.key === "Escape") {
                menu.remove();
                this.presentPicker = null;
            }
        };
        this.presentLayer.append(menu);
        this.presentPicker = menu;
        if (this.tooltip) this.tooltip.hidden = true;
    }
    showPresentPicker(group, anchor, expansion) {
        if (this.presentPicker?.dataset.summary === group.id) {
            this.presentPicker.remove();
            this.presentPicker = null;
            anchor.setAttribute("aria-expanded", "false");
            return;
        }
        this.presentPicker?.remove();
        if (!expansion?.choices?.length) return;
        const menu = document.createElement("div");
        menu.className = "present-picker";
        menu.dataset.summary = group.id;
        menu.setAttribute("role", "group");
        menu.setAttribute("aria-label", "Ветви: " + group.name);
        const x = parseFloat(anchor.style.left) || 0, y = parseFloat(anchor.style.top) || 0;
        menu.style.left = clamp(8, x - 222, this.width - 230) + "px";
        menu.style.top = clamp(38, y, this.height - 40 - expansion.choices.length * 30) + "px";
        for (const choice of expansion.choices) {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.taxon = choice.id;
            button.textContent = choice.name + (Number.isSafeInteger(choice.descendantTotal) && choice.descendantTotal > 0 ? " +" + fmtRecords(choice.descendantTotal) : "");
            button.title = Number.isSafeInteger(choice.descendantTotal) ? "Записей потомков в индексе: " + fmtRecords(choice.descendantTotal) : "";
            button.onfocus = () => this.hoverTaxon(choice.id);
            button.onblur = () => this.hoverTaxon(null);
            button.onclick = () => {
                menu.remove();
                this.presentPicker = null;
                this.onFocus?.(choice.id);
            };
            menu.append(button);
        }
        menu.onkeydown = e => {
            if (e.key === "Escape") {
                menu.remove();
                this.presentPicker = null;
                anchor.setAttribute("aria-expanded", "false");
                anchor.focus();
            }
        };
        this.presentLayer.append(menu);
        this.presentPicker = menu;
        anchor.setAttribute("aria-expanded", "true");
    }
    syncButtons() {
        const keep = new Set, labelIds = new Set(this.hits.map(h => h.id)), dots = [ ...new Map((this.markerHits || []).filter(h => h.action === "pointGroup" ? h.ids.some(id => this.positions.get(id)?.n.overviewConnector && !labelIds.has(id)) : this.positions.get(h.id)?.n.overviewConnector && !labelIds.has(h.id)).map(h => [ h.id, h ])).values() ];
        for (const h of [ ...this.hits, ...dots, ...this.videoHits ]) {
            const play = h.action === "videos", pointGroup = h.action === "pointGroup", key = play ? "play:" + h.id : pointGroup ? "points:" + h.ids.join(",") : h.id;
            keep.add(key);
            let b = this.buttons.get(key);
            if (!b) {
                b = document.createElement("button");
                b.type = "button";
                b.className = "map-node" + (play ? " map-play" : "");
                b.dataset.taxon = h.id;
                b.onfocus = () => this.hoverTaxon(h.id);
                b.onblur = () => this.hoverTaxon(null);
                b.dataset.action = play ? "videos" : "taxon";
                b.onclick = e => {
                    if (e.detail === 0) {
                        if (b.atlasHit?.action === "pointGroup") this.showMarkerPicker(b.atlasHit); else (play ? this.onVideo : this.onSelect)?.(h.id);
                    }
                };
                this.layer.append(b);
                this.buttons.set(key, b);
            }
            b.atlasHit = h;
            const n = this.positions.get(h.id)?.n || this.nodes.get(h.id);
            if (!n) continue;
            const relation = play ? "" : [ uncertaintyNote(this.positions, h.id), hiddenUncertaintyNote(this.positions, h.id), this.positions.get(h.id)?.originUndated ? timePlacementNote(n, this.positions.get(h.id), !!this.geometry?.schematic) : "" ].filter(Boolean).join(" "), label = play ? "Видео: " + n.name + " · " + h.count + " видео" : pointGroup ? "Группы: " + h.ids.map(id => this.positions.get(id)?.n?.name).filter(Boolean).join(", ") + ". Нажмите, чтобы выбрать." : n.name + (n.scientific && n.scientific !== n.name ? " · " + n.scientific : "") + (relation ? ". " + relation : ""), title = play ? "Показать " + h.count + " видео" : "", box = b.atlasBox || {};
            if (b.atlasLabel !== label) {
                b.atlasLabel = label;
                b.setAttribute("aria-label", label);
            }
            if (b.atlasTitle !== title) {
                b.atlasTitle = title;
                b.title = title;
            }
            if (box.x !== h.x || box.y !== h.y) b.style.transform = "translate(" + h.x + "px," + h.y + "px)";
            if (box.w !== h.w) b.style.width = h.w + "px";
            if (box.h !== h.h) b.style.height = h.h + "px";
            b.atlasBox = {
                x: h.x,
                y: h.y,
                w: h.w,
                h: h.h
            };
        }
        for (const [id, b] of this.buttons) if (!keep.has(id)) {
            b.remove();
            this.buttons.delete(id);
        }
    }
    axisBackground() {
        const base = this.geometry.schematic ? "#e1e5e3" : posterColor(this.geometry.maxAge), horizontal = this.orientation === "horizontal" && !this.geometry.schematic, dark = document.documentElement.dataset.theme === "dark";
        let out = '<rect width="100%" height="38" fill="' + base + '"/>';
        if (horizontal) {
            for (const [old, young, color] of POSTER_BANDS) {
                if (young > this.geometry.maxAge) continue;
                const a = this.point({
                    x: this.geometry.scaleAge(Math.min(old, this.geometry.maxAge)),
                    y: 0
                }).x, b = this.point({
                    x: this.geometry.scaleAge(young),
                    y: 0
                }).x;
                out += '<rect x="' + a + '" y="0" width="' + Math.max(0, b - a + 1) + '" height="38" fill="' + color + '"/>';
            }
            const now = this.point({
                x: this.geometry.scaleAge(0),
                y: 0
            }).x;
            out += '<rect x="' + Math.max(0, now) + '" y="0" width="' + Math.max(0, this.width - Math.max(0, now)) + '" height="38" fill="' + posterColor(0) + '"/>';
        }
        if (horizontal) {
            for (const age of [ ...new Set([ 0, ...POSTER_BANDS.map(b => b[0]) ]) ]) {
                if (age > this.geometry.maxAge) continue;
                const x = this.point({
                    x: this.geometry.scaleAge(age),
                    y: 0
                }).x;
                if (x >= 0 && x <= this.width) out += '<path d="M' + x + ' 25V38" style="stroke:' + (age === 0 ? presentLineInk(dark) : "#6a7a75") + ";stroke-width:" + (age === 0 ? 2.4 : .5) + '"/>';
            }
        }
        return out;
    }
    renderAxis() {
        const el = document.querySelector("#time-axis");
        if (!el || !this.geometry) return;
        if (this.orientation === "horizontal") {
            const key = [ this.scale, this._paint?.left ?? this.scrollLeft, this._paint?.top ?? this.scrollTop, this.width, this.height, this.scope, this.contentRevision || 0, document.documentElement.dataset.theme ].join("|");
            if (this.axisGeometry === this.geometry && this.axisKey === key) return;
            this.axisGeometry = this.geometry;
            this.axisKey = key;
        }
        el.setAttribute("viewBox", `0 0 ${this.width} 38`);
        el.style.width = this.width + "px";
        const scope = this.nodes.get(this.scope), axisBackground = this.axisBackground();
        if (this.geometry.schematic) {
            const now = this.point({
                x: this.geometry.scaleAge(0),
                y: 0
            }), x = now.x, mark = this.geometry.hasSelectionBranches && this.orientation === "horizontal" && x > 35 && x < this.width - 25 ? '<text x="' + x + '" y="23" text-anchor="middle" style="fill:' + labelInk(0) + '">Сейчас</text><path d="M' + x + ' 25v13" style="stroke:' + presentLineInk() + ';stroke-width:2"/>' : "";
            el.innerHTML = axisBackground + '<text x="68" y="24" style="fill:' + labelInk(0, document.documentElement.dataset.theme === "dark") + '">Схема родства · время условно</text>' + mark;
            return;
        }
        if (this.orientation === "vertical") {
            el.innerHTML = '<text x="68" y="24">Сейчас сверху · вниз к древней жизни</text>';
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
        }).x, priorityAges = this.geometry.contextNodes ? [ 0, this.geometry.maxAge ] : [ 0, 538.8, 298.9 ], priorityX = priorityAges.map(a => this.point({
            x: this.geometry.scaleAge(a),
            y: 0
        }).x).filter(x => x > 30 && x < this.width - 25);
        el.innerHTML = axisBackground + focalAxisAges(this.geometry, all).map(a => ({
            a: a,
            x: this.point({
                x: this.geometry.scaleAge(a),
                y: 0
            }).x
        })).filter(p => p.x > 30 && p.x < this.width - 25).filter(p => priorityAges.includes(p.a) || priorityX.every(x => Math.abs(p.x - x) > 76)).filter(p => {
            if (p.x - last < 76) return false;
            last = p.x;
            return true;
        }).map(p => `<text x="${p.x.toFixed(1)}" y="23" text-anchor="middle" style="fill:${labelInk(p.a, document.documentElement.dataset.theme === "dark")}">${ageText(p.a).replace(" лет", "")}</text><path d="M${p.x.toFixed(1)} 25v13" style="stroke:${p.a === 0 ? presentLineInk() : "#6a7a75"};stroke-width:${p.a === 0 ? 2.4 : .6}"/>`).join("");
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
    autoExpand() {}
}