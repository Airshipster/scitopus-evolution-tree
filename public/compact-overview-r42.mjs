import { overviewShouldDefer } from "./taxon-placement-r42.mjs";

import { PRESENT_COLLECTIONS } from "./present-collections-r60.mjs";

export const mapLabelAsset = (node, asset) => [ "domain", "kingdom" ].includes(node?.rank) || node?.rank === "no rank" && node?.descendantTotal > 1e5 ? null : asset;

export function taxonMeaning(node) {
    if (node?.id === "carnivores" && node.scientific === "Carnivora") return "Хищные — отряд млекопитающих, а не все животные, питающиеся мясом. Например, большая панда входит в этот отряд, но питается преимущественно бамбуком. Травоядность и всеядность описывают питание, а не отдельные ветви общего происхождения. Рукокрылые — другая ветвь плацентарных; при переходе к общей группе можно увидеть и их.";
    if (node?.scientific === "Sauropsida") return "Завропсиды включают современных рептилий: черепах, чешуйчатых, крокодилов и птиц. Границы названия в разных научных классификациях могут различаться.";
    return "";
}

export function overviewLabelPlacement(anchor, width, height, occupied, viewport) {
    const xs = viewport.forwardOnly ? [ anchor.x + 10, anchor.x + 30, anchor.x + 60, anchor.x + 100 ] : [ anchor.x + 10, anchor.x - width - 10, anchor.x + 30, anchor.x - width - 30, anchor.x + 60, anchor.x - width - 60, anchor.x + 100, anchor.x - width - 100 ];
    if (viewport.extended) xs.push(...viewport.forwardOnly ? [ anchor.x + 160, anchor.x + 220 ] : [ anchor.x + 160, anchor.x - width - 160, anchor.x + 220, anchor.x - width - 220 ]);
    const overlaps = (a, b) => a.x < b.x + b.w + 3 && a.x + a.w + 3 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y;
    const low = Number.isFinite(viewport.low) ? viewport.low : anchor.y, high = Number.isFinite(viewport.high) ? viewport.high : anchor.y;
    for (const delta of [ 0, -12, 12, -24, 24, -36, 36, -48, 48, -60, 60 ]) {
        const center = anchor.y + delta;
        if (center < low || center > high) continue;
        const y = center - height / 2;
        const box = xs.map(x => ({
            x: x,
            y: y,
            w: width,
            h: height
        })).find(b => b.x >= 5 && b.y >= 36 && b.x + b.w <= viewport.w - 8 && b.y + b.h <= viewport.h - 8 && !occupied.some(o => overlaps(b, o)));
        if (box) return box;
    }
}

export function connectorLabelPlacement(anchor, width, height, occupied, viewport) {
    const overlaps = (a, b) => a.x < b.x + b.w + 3 && a.x + a.w + 3 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y;
    const xs = [ anchor.x + 9, anchor.x - width - 9 ];
    const ys = [ anchor.y - height - 9, anchor.y + 9 ];
    for (const x of xs) for (const y of ys) {
        const box = {
            x: x,
            y: y,
            w: width,
            h: height
        };
        if (x >= 5 && y >= 36 && x + width <= viewport.w - 8 && y + height <= viewport.h - 8 && !occupied.some(o => overlaps(box, o))) return box;
    }
    return null;
}

export function scopedOverviewCapacity(width, height, orientation = "horizontal") {
    const extent = orientation === "vertical" ? width : height;
    if (!Number.isFinite(extent) || extent <= 0) return 22;
    const count = orientation === "vertical" ? Math.floor((extent - 120) / 100) : Math.min(Math.floor((extent - 84) / 20), Number.isFinite(width) && width > 0 ? Math.floor((width - 60) / 36) : 42);
    return Math.max(orientation === "vertical" ? 5 : 6, Math.min(42, count));
}

const terminalRanks = new Set([ "species", "subspecies", "variety", "varietas", "form", "forma" ]);

const rankOrder = new Map([ "domain", "kingdom", "phylum", "class", "order", "family", "genus", "species", "subspecies" ].map((rank, i) => [ rank, i ]));

const groupRanks = new Set([ "domain", "kingdom", "phylum", "subphylum", "superphylum", "class", "subclass", "infraclass", "superorder", "order", "suborder", "infraorder", "parvorder", "superfamily", "family", "subfamily", "tribe", "subtribe", "genus", "subgenus" ]);

const namedGroup = n => !!n && !n.hidden && !terminalRanks.has(n.rank) && (groupRanks.has(n.rank) || n.childCount > 0 || n.children?.length > 0);

const overviewTier = n => n?.hidden ? 4 : !namedGroup(n) ? 0 : groupRanks.has(n.rank) && ![ "genus", "subgenus" ].includes(n.rank) ? 3 : n.rank === "genus" || n.rank === "subgenus" ? 2 : 1;

const reviewedLiving = n => !!n && !n.hidden && !n.extinct && !n.statusUnknown && !n.statusProvisional && !!(n.statusEvidenceReviewed || n.confirmedExtantFromMDD || n.confirmedExtantFromAviList || n.confirmedExtantFromIUCN || n.confirmedExtantFromAnchor);

function livingDescendants(nodes) {
    const memo = new Map, visiting = new Set;
    function has(id) {
        if (memo.has(id)) return memo.get(id);
        if (visiting.has(id)) return false;
        visiting.add(id);
        const n = nodes.get(id);
        const yes = !!n && !n.extinct && (reviewedLiving(n) || (n.children || []).some(has));
        visiting.delete(id);
        memo.set(id, yes);
        return yes;
    }
    return has;
}

const knownAge = n => n?.age > 0 && !n.positionEstimated ? n.age : n?.fossilOlder > 0 ? n.fossilOlder : 0;

const compareOverviewItems = (a, b) => overviewTier(b.n) - overviewTier(a.n) || knownAge(b.n) - knownAge(a.n) || a.index - b.index;

const ambiguousName = n => /(?:^|\s)(?:aff\.?|cf\.?|sp\.?|spp\.?|indet\.?)(?=\s|$)/i.test(String(n.scientific || n.name || ""));

function reviewedUncertainSpecies(n, parent) {
    const flags = String(n.sourceFlags || "").split(",").map(x => x.trim()), forbidden = [ "unplaced", "major_rank_conflict", "unclassified", "inconsistent" ];
    return flags.includes("incertae_sedis") && !flags.some(flag => forbidden.some(f => flag === f || flag === f + "_inherited")) && n.uncertain === true && n.rank === "species" && parent?.rank === "genus" && String(n.scientific || "").split(/\s+/)[0] === parent.scientific && Number.isFinite(n.fossilOlder) && n.fossilOlder > 0 && Number.isFinite(n.fossilYounger) && n.fossilYounger >= 0 && n.fossilYounger <= n.fossilOlder && typeof n.note === "string" && n.note.length > 10;
}

function eligibleChild(n, parent) {
    if (n.hidden) return !n.historicalName && !n.aliasOf;
    const parentRank = rankOrder.get(parent?.rank), childRank = rankOrder.get(n.rank);
    if (Number.isFinite(parentRank) && Number.isFinite(childRank) && childRank < parentRank) return false;
    if (ambiguousName(n)) return false;
    return !overviewShouldDefer(n) || reviewedUncertainSpecies(n, parent);
}

function focusedUncertainRecord(n) {
    const flags = String(n?.sourceFlags || "").split(",").map(s => s.trim());
    return !n?.hidden && !n?.historicalName && !n?.aliasOf && n?.rank === "no rank" && !(n.children || []).length && !(n.childCount > 0) && !ambiguousName(n) && flags.includes("incertae_sedis") && !flags.some(f => /^(?:unplaced|major_rank_conflict|unclassified|inconsistent)(?:_inherited)?$/.test(f));
}

const forbiddenFocusedPath = n => String(n?.sourceFlags || "").split(",").some(f => /^(?:unplaced|major_rank_conflict|unclassified|inconsistent)(?:_inherited)?$/.test(f.trim()));

function pathToKept(nodes, scope, id, keep, {allowSpeciesChildren: allowSpeciesChildren = false} = {}) {
    const path = [], seen = new Set;
    let n = nodes.get(id);
    while (n && !keep.has(n.id) && !seen.has(n.id) && path.length < 160) {
        seen.add(n.id);
        const parent = nodes.get(n.parent);
        if (!parent?.children?.includes(n.id) || !eligibleChild(n, parent)) return null;
        if (!allowSpeciesChildren && parent.id !== scope && terminalRanks.has(parent.rank)) return null;
        path.push(n);
        n = parent;
    }
    return n && keep.has(n.id) ? path.reverse() : null;
}

const visibleCount = (nodes, keep, compressed) => [ ...keep ].reduce((sum, key) => sum + Number(!nodes.get(key)?.hidden && !compressed?.has(key)), 0);

function addPath(nodes, scope, id, keep, maxNamed, {force: force = false, compressed: compressed} = {}) {
    const path = pathToKept(nodes, scope, id, keep, {
        allowSpeciesChildren: force
    });
    if (!path) return false;
    const named = visibleCount(nodes, keep, compressed);
    if (!force && named + path.reduce((sum, n) => sum + Number(!n.hidden), 0) > maxNamed) return false;
    for (const n of path) keep.add(n.id);
    return true;
}

function breadthFirst(nodes, scope, maxNamed, keep, {groupsOnly: groupsOnly = false, compressed: compressed = new Set, living: living = livingDescendants(nodes)} = {}) {
    const visited = new Set;
    let frontier = [ scope ];
    while (frontier.length) {
        const groups = [];
        for (const parentId of frontier) {
            const parent = nodes.get(parentId);
            if (!parent || visited.has(parentId)) continue;
            visited.add(parentId);
            if (parentId !== scope && terminalRanks.has(parent.rank)) continue;
            const pending = (parent.children || []).map(id => ({
                id: id,
                parent: parentId
            })), hiddenSeen = new Set, group = [];
            for (let i = 0; i < pending.length; i++) {
                const {id: id, parent: pid} = pending[i], n = nodes.get(id), p = nodes.get(pid);
                if (!n || !eligibleChild(n, p)) continue;
                if (n.hidden) {
                    if (hiddenSeen.has(id)) continue;
                    hiddenSeen.add(id);
                    for (const child of n.children || []) pending.push({
                        id: child,
                        parent: id
                    });
                } else if (!groupsOnly || !terminalRanks.has(n.rank)) group.push({
                    id: id,
                    n: n,
                    index: group.length
                });
            }
            if (group.length) groups.push({
                parent: parent,
                group: group
            });
        }
        if (!groups.length) break;
        const named = visibleCount(nodes, keep, compressed), remaining = Math.max(0, maxNamed - named);
        if (groups.reduce((sum, g) => sum + g.group.filter(x => !keep.has(x.id) || compressed.has(x.id)).length, 0) > remaining) for (const {parent: parent, group: group} of groups) group.sort((a, b) => Number(living(b.id)) - Number(living(a.id)) || overviewTier(b.n) - overviewTier(a.n) || (parent.rank === "genus" && overviewTier(a.n) === 0 ? (Number(b.n?.directVideoCount) || 0) - (Number(a.n?.directVideoCount) || 0) : knownAge(b.n) - knownAge(a.n)) || a.index - b.index);
        const next = [], seen = new Set, longest = Math.max(...groups.map(g => g.group.length));
        for (let i = 0; i < longest; i++) for (const {group: group} of groups) {
            const item = group[i];
            if (!item || seen.has(item.id)) continue;
            seen.add(item.id);
            if (keep.has(item.id)) {
                if (compressed.has(item.id) && visibleCount(nodes, keep, compressed) < maxNamed) compressed.delete(item.id);
                next.push(item.id);
            } else if (addPath(nodes, scope, item.id, keep, maxNamed, {
                compressed: compressed
            })) next.push(item.id);
        }
        frontier = next;
    }
    return keep;
}

function seedImmediateGroups(nodes, scope, maxNamed, keep, living) {
    const queue = [ scope ], seen = new Set, groups = [];
    while (queue.length) {
        const id = queue.shift(), parent = nodes.get(id);
        if (!parent || seen.has(id)) continue;
        seen.add(id);
        for (const childId of parent.children || []) {
            const n = nodes.get(childId);
            if (!n || !eligibleChild(n, parent)) continue;
            if (n.hidden) queue.push(childId); else if (namedGroup(n)) groups.push({
                id: childId,
                n: n,
                index: groups.length
            });
        }
    }
    for (const {id: id} of groups.sort((a, b) => Number(living(b.id)) - Number(living(a.id)) || compareOverviewItems(a, b))) addPath(nodes, scope, id, keep, maxNamed);
}

function scopedOverview(nodes, scope, maxNamed, selected) {
    const keep = new Set([ scope ]), compressed = new Set, anchors = new Set, living = livingDescendants(nodes);
    if (selected && selected !== scope) addPath(nodes, scope, selected, keep, maxNamed, {
        force: true
    });
    seedImmediateGroups(nodes, scope, Math.max(2, Math.ceil(maxNamed * .45)), keep, living);
    const majorRanks = new Map([ [ "class", 0 ], [ "order", 1 ], [ "family", 2 ], [ "genus", 3 ] ]), modern = [ ...nodes.values() ].filter(n => n.id !== scope && namedGroup(n) && reviewedLiving(n) && !overviewShouldDefer(n));
    modern.sort((a, b) => (majorRanks.get(a.rank) ?? 4) - (majorRanks.get(b.rank) ?? 4) || (b.descendantTotal || b.childCount || 0) - (a.descendantTotal || a.childCount || 0) || String(a.id).localeCompare(String(b.id)));
    const chosen = [];
    const beneath = (id, ancestor) => {
        let n = nodes.get(id), seen = new Set;
        while (n && !seen.has(n.id)) {
            if (n.id === ancestor) return true;
            seen.add(n.id);
            n = nodes.get(n.parent);
        }
        return false;
    };
    const anchorLimit = Math.max(1, Math.min(4, Math.floor(maxNamed / 4)));
    for (const n of modern) {
        if (chosen.length >= anchorLimit) break;
        if (chosen.some(id => beneath(n.id, id) || beneath(id, n.id))) continue;
        const path = pathToKept(nodes, scope, n.id, keep);
        if (!path || path.some(p => p.extinct)) continue;
        if (!keep.has(n.id) && visibleCount(nodes, keep, compressed) >= Math.ceil(maxNamed * .7)) break;
        for (const part of path) {
            keep.add(part.id);
            if (part.id !== n.id && !part.hidden) compressed.add(part.id);
        }
        compressed.delete(n.id);
        chosen.push(n.id);
        anchors.add(n.id);
    }
    const extinct = [ ...nodes.values() ].filter(n => n.id !== scope && namedGroup(n) && n.extinct && !overviewShouldDefer(n));
    extinct.sort((a, b) => (majorRanks.get(a.rank) ?? 4) - (majorRanks.get(b.rank) ?? 4) || (b.descendantTotal || b.childCount || 0) - (a.descendantTotal || a.childCount || 0) || knownAge(b) - knownAge(a) || String(a.id).localeCompare(String(b.id)));
    const fossilChosen = [], fossilLimit = Math.min(2, Math.floor(maxNamed / 6));
    for (const n of extinct) {
        if (fossilChosen.length >= fossilLimit) break;
        if (fossilChosen.some(id => beneath(n.id, id) || beneath(id, n.id))) continue;
        const path = pathToKept(nodes, scope, n.id, keep);
        if (!path) continue;
        if (!keep.has(n.id) && visibleCount(nodes, keep, compressed) >= Math.ceil(maxNamed * .8)) break;
        for (const part of path) {
            keep.add(part.id);
            if (part.id !== n.id && !part.hidden) compressed.add(part.id);
        }
        compressed.delete(n.id);
        fossilChosen.push(n.id);
        anchors.add(n.id);
    }
    const pending = [ ...nodes.get(scope)?.children || [] ], seen = new Set;
    let directSpecies = false;
    while (pending.length && !directSpecies) {
        const id = pending.shift(), n = nodes.get(id);
        if (!n || seen.has(id)) continue;
        seen.add(id);
        if (n.hidden) pending.push(...n.children || []); else if (terminalRanks.has(n.rank)) directSpecies = true;
    }
    const groupBudget = Math.max(2, maxNamed - (directSpecies ? Math.min(3, Math.floor(maxNamed / 4)) : 0));
    breadthFirst(nodes, scope, groupBudget, keep, {
        groupsOnly: true,
        compressed: compressed,
        living: living
    });
    breadthFirst(nodes, scope, maxNamed, keep, {
        compressed: compressed,
        living: living
    });
    const uncertainQueue = (nodes.get(scope)?.children || []).map(id => ({
        id: id,
        parent: scope,
        path: []
    })), uncertainSeen = new Set;
    for (let i = 0; i < uncertainQueue.length && visibleCount(nodes, keep, compressed) < maxNamed; i++) {
        const {id: id, parent: parent, path: path} = uncertainQueue[i], n = nodes.get(id);
        if (!n || n.parent !== parent || forbiddenFocusedPath(n) || uncertainSeen.has(id)) continue;
        uncertainSeen.add(id);
        if (n.hidden && !n.historicalName && !n.aliasOf) {
            for (const child of n.children || []) uncertainQueue.push({
                id: child,
                parent: id,
                path: [ ...path, id ]
            });
            continue;
        }
        if (focusedUncertainRecord(n)) {
            for (const join of path) keep.add(join);
            keep.add(id);
        }
    }
    return {
        keep: keep,
        compressed: compressed,
        anchors: anchors
    };
}

function globalOverview(nodes, scope, maxNamed, selected, wide = false) {
    const keep = new Set([ scope ]), compressed = new Set, anchors = new Set;
    const ranks = wide ? [ "domain", "kingdom", "superphylum", "phylum", "subphylum", "superclass", "class", "superorder", "order", "no rank", "suborder", "family" ] : [ "domain", "kingdom", "superphylum", "phylum", "subphylum", "superclass", "class", "superorder", "order", "suborder", "family", "no rank" ];
    const groups = new Map;
    for (const n of nodes.values()) {
        if (n.id === scope || !n.group || n.hidden || !ranks.includes(n.rank) || overviewShouldDefer(n)) continue;
        let p = n, depth = 0, seen = new Set;
        while (p && p.id !== scope && !seen.has(p.id) && depth < 160) {
            seen.add(p.id);
            p = nodes.get(p.parent);
            depth++;
        }
        if (!p || p.id !== scope) continue;
        if (!groups.has(n.group)) groups.set(n.group, []);
        groups.get(n.group).push({
            n: n,
            depth: depth
        });
    }
    const buckets = [ ...groups.values() ].map(list => {
        const ordered = [];
        for (const rank of ranks) {
            const remaining = list.filter(item => item.n.rank === rank);
            let pick = 0;
            while (remaining.length) {
                remaining.sort((a, b) => pick % 4 === 0 ? (b.n.descendantTotal || b.n.childCount || 0) - (a.n.descendantTotal || a.n.childCount || 0) || a.depth - b.depth : a.depth - b.depth || knownAge(b.n) - knownAge(a.n) || String(a.n.scientific || a.n.name).localeCompare(String(b.n.scientific || b.n.name)));
                ordered.push(remaining.shift());
                pick++;
            }
        }
        return ordered;
    });
    const add = id => {
        const path = pathToKept(nodes, scope, id, keep);
        if (!path) return false;
        for (const part of path) {
            keep.add(part.id);
            if (part.id !== id && !part.hidden) compressed.add(part.id);
        }
        compressed.delete(id);
        anchors.add(id);
        return true;
    };
    for (const collection of PRESENT_COLLECTIONS) for (const id of collection.members) {
        const n = nodes.get(id);
        if (n && !n.extinct && !n.statusUnknown && !n.statusProvisional && !overviewShouldDefer(n)) add(id);
    }
    if (selected && selected !== scope) add(selected);
    if (nodes.has("humans") && !keep.has("humans")) {
        const path = pathToKept(nodes, scope, "humans", keep);
        if (path) for (const part of path) {
            keep.add(part.id);
            if (!part.hidden) compressed.add(part.id);
        }
    }
    const maxRows = Math.max(20, Math.min(80, maxNamed));
    const fossils = [ ...groups.values() ].map(list => list.filter(({n: n}) => n.extinct && (n.fossilOlder > 0 || n.firstRecord > 0 || n.age > 0)).sort((a, b) => (b.n.descendantTotal || b.n.childCount || b.n.children?.length || 0) - (a.n.descendantTotal || a.n.childCount || a.n.children?.length || 0) || knownAge(b.n) - knownAge(a.n) || a.depth - b.depth));
    const fossilLimit = Math.min(16, Math.floor(maxRows * .2));
    let fossilCount = 0;
    for (let round = 0; round < 3 && fossilCount < fossilLimit; round++) for (const bucket of fossils) {
        const item = bucket[round];
        if (item && fossilCount < fossilLimit && add(item.n.id)) fossilCount++;
    }
    let round = 0, added = true;
    const redundantLabel = n => {
        if (!n?.name || n.hidden || n.extinct || n.statusUnknown || n.statusProvisional || n.id === selected) return false;
        const name = n.name.toLocaleLowerCase("ru").trim();
        let p = nodes.get(n.parent), seen = new Set;
        while (p && !seen.has(p.id) && p.id !== scope) {
            seen.add(p.id);
            const base = String(p.name || "").toLocaleLowerCase("ru").trim();
            if (anchors.has(p.id) && !p.extinct && !p.statusUnknown && !p.statusProvisional && p.group && p.group === n.group && [ "order", "suborder", "family", "genus" ].includes(p.rank) && base.length >= 4 && name.endsWith(" " + base)) return true;
            p = nodes.get(p.parent);
        }
        return false;
    };
    while (added && anchors.size < maxRows) {
        added = false;
        for (const bucket of buckets) {
            const item = bucket[round];
            if (item && anchors.size < maxRows) {
                added = true;
                if (!redundantLabel(item.n)) add(item.n.id);
            }
        }
        round++;
    }
    return {
        keep: keep,
        compressed: compressed,
        anchors: anchors
    };
}

export function orderMajorOverview(nodes, scope) {
    if (scope !== "life") return;
    function prefer(parent, id) {
        const n = nodes.get(parent);
        if (!n) return;
        const before = n.children.map((value, i) => ({
            id: value,
            i: i
        }));
        n.children = before.sort((a, b) => Number(b.id === id) - Number(a.id === id) || a.i - b.i).map(x => x.id);
    }
    let n = nodes.get("humans"), guard = 0;
    while (n?.parent && guard++ < 160) {
        prefer(n.parent, n.id);
        n = nodes.get(n.parent);
    }
}

function orderScopedOverview(nodes) {
    const living = livingDescendants(nodes);
    for (const n of nodes.values()) n.children = (n.children || []).map((id, index) => ({
        id: id,
        index: index
    })).sort((a, b) => Number(living(b.id)) - Number(living(a.id)) || a.index - b.index).map(x => x.id);
}

export function compactOverview(nodes, scope, {maxNamed: maxNamed = 22, selected: selected = null, wide: wide = false} = {}) {
    if (!nodes.has(scope)) return {
        nodes: nodes,
        limited: false
    };
    let keep, compressed = new Set, anchors = new Set;
    if (scope === "life") ({keep: keep, compressed: compressed, anchors: anchors} = globalOverview(nodes, scope, wide ? 56 : 80, selected, wide)); else {
        maxNamed = Math.max(1, Math.min(80, Math.floor(maxNamed) || 22));
        ({keep: keep, compressed: compressed, anchors: anchors} = scopedOverview(nodes, scope, maxNamed, selected));
    }
    const out = new Map;
    let limited = false;
    for (const id of keep) {
        const n = nodes.get(id);
        if (n) out.set(id, {
            ...n,
            ...scope !== "life" && focusedUncertainRecord(n) ? {
                overviewUnresolvedRecord: true
            } : {},
            ...anchors.has(id) ? {
                overviewAnchor: true
            } : {},
            ...compressed.has(id) && !n.hidden ? {
                overviewConnector: true
            } : {},
            children: (n.children || []).filter(c => keep.has(c) && nodes.has(c))
        });
    }
    let changed = true;
    while (changed) {
        changed = false;
        for (const [id, n] of out) if (id !== scope && n.hidden && !n.children.length) {
            out.delete(id);
            changed = true;
        }
        for (const n of out.values()) n.children = n.children.filter(c => out.has(c));
    }
    for (const [id, n] of out) {
        const original = nodes.get(id);
        if (!(original.children || []).some(c => nodes.has(c) && !out.has(c))) continue;
        limited = true;
        let owner = n, guard = 0;
        while (owner?.hidden && guard++ < 160) owner = out.get(owner.parent);
        if (owner) {
            owner.overviewHasMore = true;
            owner.childCount = Math.max(owner.childCount || 0, 1);
        }
    }
    if (scope === "life") orderMajorOverview(out, scope); else orderScopedOverview(out);
    out.majorOverview = true;
    return {
        nodes: out,
        limited: limited
    };
}