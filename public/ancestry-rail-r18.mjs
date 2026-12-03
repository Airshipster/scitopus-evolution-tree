import { ancestryIds } from "./atlas-ancestry-r17.mjs";

const clamp = (lo, v, hi) => Math.max(lo, Math.min(hi, v));

export const rankText = {
    family: "семейство",
    subfamily: "подсемейство",
    superfamily: "надсемейство",
    tribe: "триба",
    subtribe: "подтриба",
    genus: "род",
    species: "вид",
    order: "отряд",
    class: "класс",
    phylum: "тип",
    kingdom: "царство",
    domain: "домен"
};

const shortRank = {
    family: "сем.",
    subfamily: "подсем.",
    superfamily: "надсем.",
    tribe: "триба",
    subtribe: "подтриба",
    genus: "род",
    species: "вид",
    order: "отряд",
    class: "класс"
};

export function lineageLabels(nodes) {
    return nodes.map((n, i) => {
        const stem = String(n.name || "").toLocaleLowerCase("ru").slice(0, 6), similar = stem.length >= 6 && [ nodes[i - 1], nodes[i + 1] ].some(p => p && String(p.name || "").toLocaleLowerCase("ru").startsWith(stem)), rank = rankText[n.rank] || "";
        return {
            ...n,
            rankHint: similar ? shortRank[n.rank] || rank : "",
            title: [ n.name, rank, n.scientific !== n.name ? n.scientific : "" ].filter(Boolean).join(" · ")
        };
    });
}

export function railLineageAges(chain, reference = new Map) {
    let parent = null;
    return chain.map(n => {
        const source = Number(n.layoutAge || n.age), hasSource = source > 0, overview = Number(reference.get(n.id)), unclamped = overview > 0 ? overview : hasSource ? source : parent === null ? 4600 * .93 : parent * .76, age = Math.min(4600, parent === null ? unclamped : Math.min(unclamped, parent * .998));
        const estimated = !hasSource || n.positionEstimated === true || n.scopeAgeInherited || Math.abs(age - source) > 1e-6;
        parent = age;
        return {
            ...n,
            railDisplayAge: age,
            railDisplayEstimated: estimated
        };
    });
}

export function railBand(n, map) {
    const p = map.positions?.get(n.id), displayAge = Number(n.railDisplayAge || p?.age), sourceAge = Number(n.layoutAge || n.age), raw = displayAge > 0 ? displayAge : sourceAge;
    if (!(raw > 0)) return null;
    const age = Math.min(4600, raw), estimated = n.railDisplayAge > 0 ? n.railDisplayEstimated : raw !== age || !(sourceAge > 0) || n.positionEstimated === true || n.scopeAgeInherited || p?.contextAgeEstimated || Math.abs(age - sourceAge) > 1e-6;
    return {
        color: map.ageColor(age),
        ink: map.ageInk(age),
        period: map.agePeriod(age),
        age: age,
        estimated: estimated
    };
}

export function railAnchor(point, width, height) {
    const x = clamp(0, point.x, width), y = clamp(48, point.y, Math.max(48, height - 20));
    return {
        x: x,
        y: y,
        offscreen: x !== point.x || y !== point.y
    };
}

export function railSize(count, height) {
    const gap = clamp(12, (height - 60) / Math.max(1, count), 22);
    return {
        gap: gap,
        maxOrigin: Math.max(48, height - count * gap - 8)
    };
}

export function raiseScopeOrigin(map) {
    const g = map.geometry, p = g?.positions.get(map.scope), count = g?.contextNodes?.filter(n => !n.hidden).length || 0;
    if (!p || !count) return false;
    const original = p.readingOriginalY ?? p.y;
    p.readingOriginalY = original;
    const band = p.readingOriginalBand ?? {
        top: p.bandTop,
        bottom: p.bandBottom,
        lo: p.lo,
        hi: p.hi
    };
    p.readingOriginalBand = band;
    let next = original, top = band.top;
    if (map.orientation === "horizontal" && !map.allBranches) {
        const {maxOrigin: maxOrigin} = railSize(count, map.height), at = map.point({
            ...p,
            y: original
        });
        if (at.y > maxOrigin) {
            next = map.worldAt(at.x, maxOrigin).y;
            top = Math.min(band.top, next);
        }
    }
    if (Math.abs(next - p.y) < 1e-7 && p.bandTop === top) return false;
    p.y = next;
    p.bandTop = top;
    p.lo = band.lo + (top - band.top);
    for (const q of g.positions.values()) if (q.contextAncestor) q.y = next;
    map.geometry = {
        ...g
    };
    map.routeGeometry = null;
    map.vectorScene = null;
    map.baseGeometry = null;
    map.edgeIndexKey = null;
    map.edgeGrid = null;
    return true;
}

export function focusMarkers(map, ids) {
    const out = [];
    for (const id of ids) {
        const p = map.positions.get(id);
        if (!p || p.contextAncestor || p.n.hidden) continue;
        const at = map.point(p);
        if (at.x < 0 || at.x > map.width || at.y < 38 || at.y > map.height - 7) continue;
        out.push({
            id: id,
            ...at
        });
    }
    return out;
}

export function railPaths(width, anchorY, rows, up = false) {
    if (!rows.length) return {
        bridge: "",
        stem: "",
        active: ""
    };
    const x = rows[0].x, end = up ? Math.min(anchorY, rows[0].y) : Math.max(anchorY, rows.at(-1).y);
    return {
        bridge: `M${width},${anchorY}H${x}`,
        stem: `M${x},${anchorY}V${end}`,
        activeFrom: id => {
            const row = rows.find(r => r.id === id);
            return row ? `M${x},${up ? Math.min(anchorY, row.y) : Math.max(anchorY, row.y)}V${end}` : "";
        }
    };
}

export function visibleRailEdgeBands(rows, top, bottom) {
    const visible = bottom > top ? rows.filter(r => r.bottom > top && r.top < bottom && r.band) : [];
    return {
        top: visible[0]?.band || null,
        bottom: visible.at(-1)?.band || null
    };
}

const attr = (el, key, value) => {
    value = String(value);
    if (el.getAttribute(key) !== value) el.setAttribute(key, value);
}, text = (el, value) => {
    if (el.textContent !== value) el.textContent = value;
};

const svgNS = "http://www.w3.org/2000/svg", svgEl = (name, attrs = {}) => {
    const el = document.createElementNS(svgNS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
};

export class AncestryRail {
    constructor(map) {
        this.map = map;
        this.wrap = document.createElement("div");
        this.wrap.className = "map-story";
        this.plot = document.createElement("div");
        this.plot.className = "story-plot";
        const parent = map.container.parentNode;
        parent.insertBefore(this.wrap, map.container);
        this.plot.append(map.container);
        const periods = parent.querySelector(".period-axis");
        if (periods) this.plot.append(periods);
        this.aside = document.createElement("aside");
        this.aside.id = "ancestry-rail";
        this.aside.className = "ancestry-rail";
        this.aside.hidden = true;
        this.aside.setAttribute("aria-label", "Предшествующие группы до клеточной жизни");
        const header = document.createElement("div");
        header.className = "ancestry-heading";
        const heading = document.createElement("strong");
        heading.textContent = "Откуда эта ветвь";
        this.caption = document.createElement("small");
        this.caption.textContent = "Группы родства · без шкалы времени";
        header.append(heading, this.caption);
        this.nav = document.createElement("nav");
        this.nav.setAttribute("aria-label", "От выбранной группы к клеточной жизни");
        this.list = document.createElement("ol");
        this.nav.append(this.list);
        this.svg = svgEl("svg", {
            "aria-hidden": "true"
        });
        const defs = svgEl("defs"), clip = svgEl("clipPath", {
            id: "lineage-window-r18"
        });
        this.clipRect = svgEl("rect");
        clip.append(this.clipRect);
        defs.append(clip);
        this.bridge = svgEl("path", {
            class: "rail-guide"
        });
        this.bridgeFocus = svgEl("path", {
            class: "rail-highlight"
        });
        const stemGroup = svgEl("g", {
            "clip-path": "url(#lineage-window-r18)"
        });
        this.stem = svgEl("path", {
            class: "rail-guide"
        });
        this.stemFocus = svgEl("path", {
            class: "rail-highlight"
        });
        stemGroup.append(this.stem, this.stemFocus);
        this.svg.append(defs, this.bridge, this.bridgeFocus, stemGroup);
        this.aside.append(header, this.svg, this.nav);
        this.wrap.append(this.aside, this.plot);
        this.rows = [];
        this.nav.addEventListener("scroll", () => {
            this.layoutKey = null;
            map.requestRender();
        }, {
            passive: true
        });
        this.aside.addEventListener("pointerleave", () => map.hoverTaxon(null));
    }
    setScope(id) {
        const show = id !== this.map.rootId;
        this.aside.hidden = !show;
        this.wrap.classList.toggle("has-ancestry", show);
        this.layoutKey = null;
        if (this.scope !== id) {
            this.scope = id;
            this.key = null;
            this.nav.scrollTop = 0;
            this.list.replaceChildren();
            this.rows = [];
            this.anchor = null;
            this.setEdgeBands(null, null);
            for (const p of [ this.bridge, this.bridgeFocus, this.stem, this.stemFocus ]) p.setAttribute("d", "");
            this.caption.textContent = show ? "Загружаем цепочку родства…" : "Группы родства · без шкалы времени";
        }
    }
    setEdgeBands(top, bottom) {
        for (const [key, value] of Object.entries({
            "--rail-top-bg": top?.color,
            "--rail-top-ink": top?.ink,
            "--rail-bottom-bg": bottom?.color
        })) {
            if (value) this.aside.style.setProperty(key, value); else this.aside.style.removeProperty(key);
        }
    }
    sync(ids) {
        const m = this.map;
        this.setScopeIfNeeded();
        if (this.aside.hidden) return;
        const up = m.orientation === "vertical";
        if (this.labelGeometry !== m.geometry || this.labelUp !== up) {
            this.labelGeometry = m.geometry;
            this.labelUp = up;
            const chain = railLineageAges([ ...m.geometry.contextNodes || [] ], m.globalTimeReference?.()).filter(n => !n.hidden);
            this.labels = lineageLabels(up ? chain : chain.reverse());
        }
        const nodes = this.labels, key = m.scope + "|" + up + "|" + nodes.map(n => n.id + n.name + n.rank + n.age + n.positionEstimated + n.railDisplayAge + n.railDisplayEstimated + m.positions?.get(n.id)?.contextAgeEstimated).join("|");
        if (key !== this.key) {
            this.key = key;
            this.activeKey = null;
            this.list.replaceChildren();
            this.rows = [];
            this.setEdgeBands(null, null);
            this.caption.textContent = nodes.length ? "Группы родства · без шкалы времени" : "Загружаем цепочку родства…";
            for (const n of nodes) {
                const li = document.createElement("li"), b = document.createElement("button"), name = document.createElement("span");
                b.type = "button";
                b.dataset.taxon = n.id;
                const band = railBand(n, m);
                if (band) {
                    li.style.setProperty("--rail-row-bg", band.color);
                    li.style.setProperty("--rail-row-ink", band.ink);
                }
                const caption = band ? band.estimated ? "Цвет соответствует условному положению на карте; точное время не установлено" : "Цвет: " + band.period + "; оценка " + band.age.toLocaleString("ru-RU", {
                    maximumFractionDigits: 1
                }) + " млн лет назад" : "Цвет периода не указан: положение на карте не определено";
                b.title = n.title + " · " + caption;
                b.setAttribute("aria-label", n.title + " · " + caption);
                name.textContent = n.name;
                b.append(name);
                if (n.rankHint) {
                    const rank = document.createElement("small");
                    rank.textContent = n.rankHint;
                    b.append(rank);
                }
                b.onmouseenter = b.onfocus = () => m.hoverTaxon(n.id);
                b.onmouseleave = b.onblur = () => m.hoverTaxon(null);
                b.onclick = () => m.onFocus?.(n.id);
                li.append(b);
                this.list.append(li);
                this.rows.push({
                    id: n.id,
                    li: li,
                    b: b,
                    band: band
                });
            }
            this.layoutKey = null;
        }
        attr(this.aside, "data-nodes", nodes.length);
        attr(this.aside, "data-order", nodes.map(n => n.id).join(","));
        const active = new Set(ids), activeKey = ids.join(",");
        if (this.activeKey !== activeKey) {
            this.activeKey = activeKey;
            for (const r of this.rows) r.li.classList.toggle("in-lineage", active.has(r.id));
        }
        const rect = this.aside.getBoundingClientRect();
        this.visible = rect.width > 0 && rect.height > 0;
        attr(this.aside, "data-visible", this.visible);
        if (!this.visible) return;
        const p = m.positions.get(m.scope);
        if (!p || m.container.dataset.empty === "true") {
            this.anchor = null;
            attr(this.bridge, "d", "");
            attr(this.bridgeFocus, "d", "");
            return;
        }
        this.anchor = railAnchor(m.point(p), m.width, m.height);
        const available = up ? this.anchor.y - 48 : rect.height - this.anchor.y - 4, gap = clamp(9, available / Math.max(1, nodes.length), 22), top = up ? Math.max(48, this.anchor.y - nodes.length * gap) : this.anchor.y, listHeight = up ? this.anchor.y - top : rect.height - top;
        for (const [k, v] of Object.entries({
            "--ancestry-origin": top + "px",
            "--ancestry-header": Math.min(48, top) + "px",
            "--ancestry-list-height": listHeight + "px",
            "--ancestry-row": gap + "px"
        })) if (this.aside.style.getPropertyValue(k) !== v) this.aside.style.setProperty(k, v);
        const layoutKey = [ rect.width, rect.height, this.anchor.y, this.nav.scrollTop, this.key ].join("|");
        if (layoutKey !== this.layoutKey) {
            this.layoutKey = layoutKey;
            this.measured = this.rows.map(r => {
                const b = r.b.getBoundingClientRect();
                return {
                    id: r.id,
                    x: b.left - rect.left,
                    y: b.top - rect.top + b.height / 2,
                    top: b.top - rect.top,
                    bottom: b.bottom - rect.top,
                    band: r.band
                };
            });
            const nav = this.nav.getBoundingClientRect();
            this.top = nav.top - rect.top;
            this.bottom = nav.bottom - rect.top;
            const edges = visibleRailEdgeBands(this.measured, this.top, this.bottom);
            this.setEdgeBands(edges.top, edges.bottom);
            attr(this.svg, "viewBox", `0 0 ${rect.width} ${rect.height}`);
            for (const [k, v] of Object.entries({
                x: 0,
                y: this.top,
                width: rect.width,
                height: this.bottom - this.top
            })) attr(this.clipRect, k, v);
        }
        const paths = railPaths(rect.width, this.anchor.y, this.measured, up);
        attr(this.bridge, "d", paths.bridge);
        attr(this.stem, "d", paths.stem);
        attr(this.bridgeFocus, "d", active.has(m.scope) ? paths.bridge : "");
        const first = (up ? [ ...this.rows ].reverse() : this.rows).find(r => active.has(r.id));
        attr(this.stemFocus, "d", first && paths.activeFrom ? paths.activeFrom(first.id) : "");
        attr(this.aside, "data-origin-y", this.anchor.y);
        attr(this.aside, "data-direction", up ? "up" : "down");
        attr(this.aside, "data-origin-offscreen", this.anchor.offscreen);
        text(this.caption, this.anchor.offscreen ? "Начало ветви за краем карты · схема родства" : "Группы родства · без шкалы времени");
    }
    setScopeIfNeeded() {
        if (this.scope !== this.map.scope) this.setScope(this.map.scope);
    }
    drawConnector(ctx, ids) {
        if (!this.rows.length || !this.visible || !this.anchor || this.aside.hidden || this.map.container.dataset.empty === "true") return;
        const {x: x, y: y, offscreen: offscreen} = this.anchor, active = ids.includes(this.map.scope);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(x, y);
        ctx.setLineDash([]);
        ctx.lineCap = "round";
        if (active) {
            ctx.strokeStyle = "#f4fff4";
            ctx.lineWidth = 4.8;
            ctx.stroke();
        }
        ctx.strokeStyle = "#244e42";
        ctx.lineWidth = active ? 2.4 : 1.1;
        ctx.stroke();
        if (offscreen) {
            ctx.beginPath();
            ctx.moveTo(x + 5, y - 4);
            ctx.lineTo(x, y);
            ctx.lineTo(x + 5, y + 4);
            ctx.lineWidth = 1.2;
            ctx.stroke();
        }
        ctx.restore();
    }
}