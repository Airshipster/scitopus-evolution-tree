import { PRESENT_COLLECTIONS } from "./present-collections-r60.mjs";

export function overviewWeights(nodes, rootId) {
    const weights = new Map, leaves = [], visited = new Set, buckets = new Map, groups = new Map, assignments = new Map;
    function collect(id) {
        const n = nodes.get(id);
        if (!n || visited.has(id)) return;
        visited.add(id);
        const cs = (n.children || []).filter(c => nodes.has(c));
        if (cs.length) cs.forEach(collect); else leaves.push(n);
    }
    collect(rootId);
    for (const n of leaves) {
        const group = n.group || "other", path = [];
        let p = n, guard = 0;
        while (p && guard++ < 160) {
            if (!p.hidden && (p.group || "other") === group) path.push(p);
            if (p.id === rootId) break;
            p = nodes.get(p.parent);
        }
        const order = path.filter(p => p.rank === "order" && (rootId === "life" || p.id !== rootId)).at(-1), bucket = group + ":" + (order?.id || path.at(-2)?.id || n.id);
        buckets.set(bucket, (buckets.get(bucket) || 0) + 1);
        groups.set(group, (groups.get(group) || 0) + 1);
        assignments.set(n.id, {
            group: group,
            bucket: bucket
        });
    }
    const totals = new Map;
    for (const n of leaves) {
        const {group: group, bucket: bucket} = assignments.get(n.id), w = 1 / Math.pow(buckets.get(bucket), .78);
        weights.set(n.id, w);
        totals.set(group, (totals.get(group) || 0) + w);
    }
    for (const n of leaves) {
        const {group: group} = assignments.get(n.id);
        weights.set(n.id, weights.get(n.id) * Math.pow(groups.get(group), .22) / totals.get(group));
    }
    const active = new Set;
    function sum(id) {
        if (weights.has(id)) return weights.get(id);
        if (active.has(id)) return 0;
        active.add(id);
        const w = (nodes.get(id)?.children || []).reduce((s, c) => s + sum(c), 0);
        weights.set(id, w);
        active.delete(id);
        return w;
    }
    sum(rootId);
    return weights;
}

export function landmarkWeights(nodes, rootId) {
    const weights = new Map, active = new Set;
    function visit(id) {
        if (weights.has(id)) return weights.get(id);
        if (active.has(id)) return 0;
        active.add(id);
        const children = (nodes.get(id)?.children || []).filter(c => nodes.has(c));
        const w = children.length ? children.reduce((sum, c) => sum + visit(c), 0) : 1;
        weights.set(id, w);
        active.delete(id);
        return w;
    }
    visit(rootId);
    return weights;
}

export const atOverview = (scale, fit) => fit > 0 && Math.abs(scale / fit - 1) < 1e-7;

const rankPriority = new Map([ [ "domain", 7 ], [ "kingdom", 7 ], [ "superphylum", 6 ], [ "phylum", 6 ], [ "subphylum", 6 ], [ "superclass", 5 ], [ "class", 5 ], [ "superorder", 4 ], [ "order", 4 ], [ "suborder", 4 ], [ "family", 3 ], [ "genus", 2 ] ]);

const groupPriority = n => (rankPriority.get(n?.rank) || 1) * 100 + Math.min(80, Math.log2(1 + (n?.descendantTotal || n?.childCount || 0)) * 4);

const species = n => [ "species", "subspecies", "variety", "varietas", "form", "forma" ].includes(n.rank);

export function presentVisualAssets(group, displayAsset = () => null, imageFailed = () => false) {
    const assets = group.assets?.length ? group.assets : group.n ? [ displayAsset(group.n) ].filter(Boolean) : [];
    const valid = assets.filter(a => a?.file && !(a.assetKind === "representative" && !a.representativeVerified) && !imageFailed(a.file));
    return group.summaryOnly ? valid.slice(0, 1) : valid;
}

export function presentGroups(map) {
    if (!map.geometry) return [];
    const horizontal = map.orientation === "horizontal", now = map.point({
        x: map.geometry.scaleAge(0),
        y: 0
    }), edge = horizontal ? now.x : now.y, room = horizontal ? map.width - edge : edge;
    if (horizontal ? edge < 0 || room < 78 : edge < 42 || edge > map.height) return [];
    const low = horizontal ? 45 : map.geometry.majorOverviewRoot ? 140 : 64, high = horizontal ? map.height - 25 : map.width - 64, gap = horizontal ? 24 : map.geometry.majorOverviewRoot ? 140 : 112, groups = new Map;
    const centerLane = p => {
        const q = map.point({
            x: p.x,
            y: (p.bandTop + p.bandBottom) / 2
        });
        return horizontal ? q.y : q.x;
    };
    for (const p of map.positions.values()) {
        if (p.id === map.scope || p.contextAncestor || p.n.hidden || p.n.extinct || p.n.statusUnknown || p.n.statusProvisional || p.endAge !== 0 || species(p.n) || !p.n.name || !rankPriority.has(p.n.rank)) continue;
        const a = map.point({
            x: p.x,
            y: p.bandTop
        }), b = map.point({
            x: p.x,
            y: p.bandBottom
        }), lo = horizontal ? Math.min(a.y, b.y) : Math.min(a.x, b.x), hi = horizontal ? Math.max(a.y, b.y) : Math.max(a.x, b.x), span = Math.min(high, hi) - Math.max(low, lo);
        if (span >= gap * .65 || p.n.overviewAnchor && span > 0) groups.set(p.id, {
            p: p,
            lanes: [ centerLane(p) ]
        });
    }
    for (const p of map.positions.values()) {
        if (p.contextAncestor || p.n.hidden || p.n.extinct || p.n.statusUnknown || p.n.statusProvisional || p.endAge !== 0 || !species(p.n) && p.children.length) continue;
        const at = map.point({
            x: p.endX,
            y: p.y
        }), lane = horizontal ? at.y : at.x, a = map.point({
            x: p.x,
            y: p.bandTop
        }), b = map.point({
            x: p.x,
            y: p.bandBottom
        }), bandA = horizontal ? a.y : a.x, bandB = horizontal ? b.y : b.x;
        if ((p.id !== "humans" || map.wide) && (Math.max(bandA, bandB) < low || Math.min(bandA, bandB) > high)) continue;
        let q = p, choice = null, guard = 0;
        while (q && !q.contextAncestor && guard++ < 160) {
            if (!q.n.hidden && !q.n.extinct && !q.n.statusUnknown && !q.n.statusProvisional && !species(q.n) && q.n.name) {
                choice = q;
                break;
            }
            q = map.positions.get(q.parent);
        }
        if (!choice) continue;
        const g = groups.get(choice.id) || {
            p: choice,
            lanes: []
        };
        g.lanes.push(lane);
        groups.set(choice.id, g);
    }
    if (!groups.has("humans") && !map.positions.has("humans")) {
        const human = map.nodes?.get("humans"), living = map.nodes?.get("sapiens");
        let ancestor = human, guard = 0;
        while (ancestor && !map.positions.has(ancestor.id) && guard++ < 160) ancestor = map.nodes?.get(ancestor.parent);
        const p = ancestor && map.positions.get(ancestor.id), lane = p && centerLane(p);
        if (human && living && !human.extinct && !human.statusUnknown && !human.statusProvisional && !living.extinct && !living.statusUnknown && !living.statusProvisional && [ "hominids", "primates" ].includes(p?.id) && !p.contextAncestor && !p.n.hidden && !p.n.extinct && !p.n.statusUnknown && !p.n.statusProvisional && p.endAge === 0 && lane >= low && lane <= high) {
            if (p.id === "hominids") groups.delete(p.id);
            groups.set("humans", {
                p: p,
                id: "humans",
                name: "Человек",
                n: human,
                proxy: true,
                lanes: [ lane ],
                detail: "Современный человек — представитель " + (p.id === "hominids" ? "гоминид" : "приматов") + ". Выберите подпись, чтобы раскрыть его ветвь."
            });
        }
    }
    const focal = map.positions.get(map.scope), focalLane = focal && centerLane(focal);
    if (focal && species(focal.n) && !focal.contextAncestor && !focal.n.hidden && !focal.n.extinct && !focal.n.statusUnknown && !focal.n.statusProvisional && focal.endAge === 0 && focalLane >= low && focalLane <= high) groups.set(focal.id, {
        p: focal,
        lanes: [ focalLane ]
    });
    for (const collection of PRESENT_COLLECTIONS) {
        const available = collection.members.map(id => map.positions.get(id)).filter(p => p && !p.contextAncestor && !p.n.hidden && !p.n.extinct && !p.n.statusUnknown && !p.n.statusProvisional && p.endAge === 0), positions = available.filter(p => centerLane(p) >= low && centerLane(p) <= high);
        if (!positions.length) continue;
        const centers = positions.map(centerLane), top = Math.min(...positions.map(p => {
            const q = map.point({
                x: p.x,
                y: p.bandTop
            });
            return horizontal ? q.y : q.x;
        })), bottom = Math.max(...positions.map(p => {
            const q = map.point({
                x: p.x,
                y: p.bandBottom
            });
            return horizontal ? q.y : q.x;
        }));
        const assets = collection.icons.map(id => positions.find(p => p.id === id && p.n.visualAsset?.representativeVerified)?.n.visualAsset).filter(Boolean);
        const choices = available.map(p => p.n).map(n => ({
            id: n.id,
            name: n.name,
            descendantTotal: n.descendantTotal,
            indexStart: n.indexStart ?? n.virtualStart,
            indexEnd: n.indexEnd ?? n.virtualEnd
        }));
        if (choices.length < 2) continue;
        for (const [id, g] of groups) {
            if (g.summaryOnly || g.proxy) continue;
            let p = g.p, seen = new Set;
            while (p && !seen.has(p.id)) {
                seen.add(p.id);
                if (collection.members.includes(p.id)) {
                    groups.delete(id);
                    break;
                }
                p = map.positions.get(p.parent);
            }
        }
        groups.set(collection.id, {
            p: null,
            id: collection.id,
            name: collection.name,
            n: null,
            assets: assets,
            summaryOnly: true,
            choices: choices,
            priority: Math.max(...positions.map(p => groupPriority(p.n))),
            detail: "Отдельные ветви: " + choices.map(n => n.name).join(", ") + ". Это не единый таксон." + (positions.length < choices.length ? " Не все ветви видны в этой области карты." : "") + (collection.id === "algae" ? " Зелёные водоросли находятся в зелёных растениях." : "") + " Выберите подпись, чтобы открыть список ветвей.",
            lanes: centers,
            customLane: centers.reduce((s, n) => s + n, 0) / centers.length,
            customSpan: bottom - top
        });
    }
    if (groups.size > 1 || map.geometry.schematic && map.width < 640 && focal && !species(focal.n)) groups.delete(map.scope);
    const terminalCategories = new Map, visiting = new Set;
    const categoriesBelow = id => {
        if (terminalCategories.has(id)) return terminalCategories.get(id);
        if (visiting.has(id)) return new Set;
        visiting.add(id);
        const p = map.positions.get(id), out = new Set;
        if (p) {
            const children = (p.children || []).map(c => map.positions.get(c)).filter(Boolean);
            if (!children.length && !p.n.hidden && !p.n.extinct && !p.n.statusUnknown && !p.n.statusProvisional && p.endAge === 0 && p.n.group) out.add(p.n.group);
            for (const child of children) for (const group of categoriesBelow(child.id)) out.add(group);
        }
        visiting.delete(id);
        terminalCategories.set(id, out);
        return out;
    };
    for (const [id, g] of groups) {
        if (g.summaryOnly || g.proxy || id === "humans" || !g.p?.n?.group || !g.p.children.length) continue;
        const categories = categoriesBelow(id);
        if (categories.size && !categories.has(g.p.n.group)) groups.delete(id);
    }
    let selected = [ ...groups.values() ].map(g => {
        if (g.summaryOnly) return {
            ...g,
            lane: Math.max(low, Math.min(high, g.customLane)),
            span: g.customSpan
        };
        const a = map.point({
            x: g.p.x,
            y: g.p.bandTop
        }), b = map.point({
            x: g.p.x,
            y: g.p.bandBottom
        }), start = Math.max(low, horizontal ? a.y : a.x), end = Math.min(high, horizontal ? b.y : b.x), id = g.proxy ? g.id : g.p.id, lane = id === "humans" ? Math.max(low, Math.min(high, centerLane(g.p))) : (start + end) / 2;
        return {
            ...g,
            id: id,
            name: g.proxy ? g.name : id === "humans" ? "Человек" : g.p.n.name,
            n: g.proxy ? g.n : g.p.n,
            lane: lane,
            actualLane: centerLane(g.p),
            span: id === "humans" ? Math.max(24, end - start) : end - start,
            priority: groupPriority(g.p.n)
        };
    }).filter(g => g.span >= (horizontal ? 9 : 24) || g.id === "humans" || g.n?.overviewAnchor && g.span > 0).sort((a, b) => a.lane - b.lane || (a.id === "humans" ? -1 : b.id === "humans" ? 1 : 0));
    const beneath = (child, parent) => {
        let p = map.positions.get(child.p?.parent), seen = new Set;
        while (p && !seen.has(p.id)) {
            if (p.id === parent.p?.id) return true;
            seen.add(p.id);
            p = map.positions.get(p.parent);
        }
        return false;
    };
    const covers = (parent, child) => !parent.summaryOnly && !child.summaryOnly && !parent.proxy && !child.proxy && [ "order", "suborder", "family", "genus" ].includes(parent.n?.rank) && !!parent.n?.group && parent.n.group === child.n?.group && beneath(child, parent);
    selected = selected.filter(child => child.id === "humans" || !selected.some(parent => parent.id !== child.id && covers(parent, child)));
    if (map.scope === "life") {
        selected = selected.filter(parent => {
            if (parent.summaryOnly || parent.proxy || ![ "kingdom", "superphylum", "phylum", "subphylum", "superclass" ].includes(parent.n?.rank)) return true;
            const categories = new Set(selected.filter(child => child !== parent && !child.summaryOnly && child.n?.group && child.n.group !== parent.n?.group && beneath(child, parent)).map(child => child.n.group));
            return categories.size < 2;
        });
    }
    const capacity = Math.max(1, Math.floor((high - low) / gap) + 1);
    while (selected.length > capacity) {
        const categories = new Map;
        for (const g of selected) {
            const key = g.summaryOnly || g.id === "humans" ? g.id : g.n?.group || g.id;
            categories.set(key, (categories.get(key) || 0) + 1);
        }
        const optional = selected.filter(g => g.id !== "humans"), least = [ ...optional.length ? optional : selected ].sort((a, b) => {
            const ak = a.summaryOnly || a.id === "humans" ? a.id : a.n?.group || a.id, bk = b.summaryOnly || b.id === "humans" ? b.id : b.n?.group || b.id;
            return (categories.get(bk) || 0) - (categories.get(ak) || 0) || a.priority - b.priority || a.span - b.span;
        })[0];
        selected = selected.filter(g => g !== least);
    }
    const out = [];
    for (const g of selected) {
        const anchorLane = g.actualLane ?? g.lane, lane = Math.max(low, g.lane, (out.at(-1)?.lane ?? low - gap) + gap);
        out.push({
            id: g.id,
            name: g.name,
            n: g.n,
            assets: g.assets,
            lane: lane,
            anchorLane: anchorLane,
            edge: edge,
            summaryOnly: !!g.summaryOnly,
            proxy: !!g.proxy,
            choices: g.choices,
            detail: g.detail
        });
    }
    for (let i = out.length - 1; i >= 0; i--) out[i].lane = Math.min(out[i].lane, i === out.length - 1 ? high : out[i + 1].lane - gap);
    return out;
}