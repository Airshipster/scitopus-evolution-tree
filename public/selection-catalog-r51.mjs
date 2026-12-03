import { routeURL } from "./route-base.mjs";

export function selectionGroups(catalog, node) {
    if (!node || node.id === "life") return catalog.groups;
    const ott = Number(node.ott) || null, ncbi = Number(node.ncbi) || null;
    const alias = (catalog.aliases || []).find(item => (item.aliases || []).includes(node.scientific));
    return catalog.groups.filter(g => ott && (g.ott === ott || (g.ancestors || []).includes(ott)) || ncbi && g.ncbi === ncbi || alias && g.ncbi === alias.ncbi);
}

export function selectionDirectGroups(catalog, node) {
    if (!catalog || !node || node.id === "life") return [];
    const ott = Number(node.ott) || null, ncbi = Number(node.ncbi) || null;
    const alias = (catalog.aliases || []).find(item => (item.aliases || []).includes(node.scientific));
    return catalog.groups.filter(g => ott && g.ott === ott || ncbi && g.ncbi === ncbi || alias && g.ncbi === alias.ncbi);
}

export function selectionRecords(catalog, node, {breeds: breeds = false, cultivars: cultivars = false, query: query = ""} = {}) {
    const q = query.trim().toLocaleLowerCase("ru"), result = [];
    for (const group of selectionGroups(catalog, node)) for (const [kind, enabled] of [ [ "breeds", breeds ], [ "cultivars", cultivars ] ]) if (enabled) {
        for (const [id, original, russian, meta] of group[kind] || []) if (!q || `${original} ${russian || ""} ${group.scientific} ${id}`.toLocaleLowerCase("ru").includes(q)) result.push({
            kind: kind,
            id: id,
            name: russian || original,
            original: original,
            russian: russian,
            scientific: group.scientific,
            meta: meta
        });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name, "ru") || a.id.localeCompare(b.id));
}

export class SelectionBranches {
    constructor(catalog = null) {
        this.catalog = catalog;
        this.enabled = false;
        this.open = new Set;
        this.initialized = new Set;
        this.queries = new Map;
        this.items = new Map;
        this.cache = new Map;
        this.graphCache = new Map;
        this.viewCache = new Map;
    }
    setCatalog(catalog) {
        if (catalog?.schema !== 1 || !Array.isArray(catalog.groups)) throw Error("Некорректный каталог селекции");
        this.catalog = catalog;
        this.cache.clear();
        this.graphCache.clear();
        this.viewCache.clear();
    }
    setEnabled(enabled) {
        this.enabled = !!enabled;
        if (!enabled) {
            this.open.clear();
            this.initialized.clear();
            this.queries.clear();
            this.items.clear();
            this.cache.clear();
            this.graphCache.clear();
            this.viewCache.clear();
        }
    }
    setQuery(scope, value) {
        this.queries.set(scope, String(value || ""));
        this.viewCache.clear();
    }
    records(node, kind) {
        if (!this.enabled || !this.catalog || !node || node.selectionBranch) return [];
        const key = [ node.id, node.ott, node.ncbi, node.scientific, kind ].join("|");
        if (this.cache.has(key)) return this.cache.get(key);
        const unique = new Map;
        for (const group of selectionDirectGroups(this.catalog, node)) {
            const parents = new Map(kind === "breeds" ? group.breedParents || [] : []);
            for (const [id, original, russian, meta] of group[kind] || []) {
                if (!unique.has(id)) unique.set(id, {
                    kind: kind,
                    id: id,
                    name: russian || original,
                    original: original,
                    russian: russian,
                    scientific: group.scientific,
                    meta: meta,
                    parentId: parents.get(id) || null
                });
            }
        }
        const rows = [ ...unique.values() ].sort((a, b) => a.name.localeCompare(b.name, "ru") || a.id.localeCompare(b.id));
        this.cache.set(key, rows);
        return rows;
    }
    count(node) {
        return this.records(node, "breeds").length + this.records(node, "cultivars").length;
    }
    index(node, kind) {
        const key = [ node.id, node.ott, node.ncbi, node.scientific, kind ].join("|");
        if (this.graphCache.has(key)) return this.graphCache.get(key);
        const rows = this.records(node, kind), byId = new Map(rows.map(r => [ r.id, r ])), children = new Map;
        for (const row of rows) {
            const parent = byId.has(row.parentId) && row.parentId !== row.id ? row.parentId : null;
            if (!children.has(parent)) children.set(parent, []);
            children.get(parent).push(row);
        }
        const index = {
            rows: rows,
            byId: byId,
            children: children
        };
        this.graphCache.set(key, index);
        if (this.graphCache.size > 8) this.graphCache.delete(this.graphCache.keys().next().value);
        return index;
    }
    isNode(id) {
        return typeof id === "string" && id.startsWith("selection:");
    }
    activate(id) {
        const item = this.items.get(id);
        if (!item) return null;
        if (item.type === "group" || item.type === "record-group") {
            if (this.open.has(id)) this.open.delete(id); else this.open.add(id);
            this.viewCache.clear();
            return {
                changed: true,
                anchorId: id
            };
        }
        return item.type === "record" ? {
            record: item.record
        } : null;
    }
    view(node) {
        if (!this.count(node)) return {
            rows: [],
            byId: new Map,
            items: new Map
        };
        const key = [ node.id, node.ott, node.ncbi, node.scientific ].join("|");
        if (this.viewCache.has(key)) return this.viewCache.get(key);
        const result = [], items = new Map;
        for (const [kind, label] of [ [ "breeds", "Породы" ], [ "cultivars", "Сорта" ] ]) {
            const {rows: allRows, byId: byId, children: children} = this.index(node, kind);
            if (!allRows.length) continue;
            const displayLabel = kind === "breeds" ? selectionDirectGroups(this.catalog, node).find(g => g.breedLabel)?.breedLabel || label : label;
            const query = (this.queries.get(node.id) || "").trim().toLocaleLowerCase("ru"), matches = new Set, direct = new Set;
            if (query) for (const row of allRows) {
                if ((row.name + " " + row.original + " " + row.id).toLocaleLowerCase("ru").includes(query)) {
                    direct.add(row.id);
                    let r = row, seen = new Set;
                    while (r && !seen.has(r.id)) {
                        seen.add(r.id);
                        matches.add(r.id);
                        r = byId.get(r.parentId);
                    }
                }
            }
            if (query) {
                const queue = [ ...direct ], seen = new Set(queue);
                for (let i = 0; i < queue.length; i++) for (const child of children.get(queue[i]) || []) {
                    matches.add(child.id);
                    if (!seen.has(child.id)) {
                        seen.add(child.id);
                        queue.push(child.id);
                    }
                }
            }
            const id = "selection:group:" + node.id + ":" + kind;
            if (!this.initialized.has(id)) {
                this.initialized.add(id);
                this.open.add(id);
            }
            const opened = this.open.has(id), group = {
                id: id,
                parent: node.id,
                name: displayLabel,
                scientific: displayLabel,
                rank: "selection-group",
                selectionBranch: true,
                selectionType: "group",
                childCount: allRows.length,
                descendantTotal: allRows.length,
                children: [],
                statusUnknown: false
            };
            const add = (child, item, parent) => {
                child.selectionRow = result.length;
                child.selectionDepth = parent ? parent.selectionDepth + 1 : 1;
                result.push(child);
                if (parent) parent.children.push(child.id);
                items.set(child.id, item);
            };
            add(group, {
                type: "group"
            });
            if (!opened) continue;
            const append = (parent, parentRecord, seen) => {
                let rows = children.get(parentRecord) || [];
                if (query) rows = rows.filter(r => matches.has(r.id));
                if (!rows.length && parent === group) {
                    const emptyId = id + ":empty";
                    add({
                        id: emptyId,
                        parent: id,
                        name: "Ничего не найдено",
                        scientific: "",
                        rank: "selection-control",
                        selectionBranch: true,
                        selectionType: "empty",
                        children: []
                    }, {
                        type: "empty"
                    }, parent);
                }
                for (const row of rows) {
                    if (seen.has(row.id)) continue;
                    const childId = "selection:record:" + kind + ":" + row.id, sub = (children.get(row.id) || []).length;
                    const child = {
                        id: childId,
                        parent: parent.id,
                        name: row.name,
                        scientific: row.original,
                        rank: kind === "breeds" ? "breed" : "cultivar",
                        selectionBranch: true,
                        selectionType: sub ? "record-group" : "record",
                        childCount: sub,
                        children: [],
                        statusUnknown: false
                    };
                    add(child, {
                        type: child.selectionType,
                        record: row
                    }, parent);
                    if (sub && (query || this.open.has(childId))) append(child, row.id, new Set([ ...seen, row.id ]));
                }
            };
            append(group, null, new Set);
        }
        const view = {
            rows: result,
            byId: new Map(result.map(n => [ n.id, n ])),
            items: items,
            maxDepth: result.reduce((max, n) => Math.max(max, n.selectionDepth), 1)
        };
        this.viewCache.set(key, view);
        if (this.viewCache.size > 8) this.viewCache.delete(this.viewCache.keys().next().value);
        return view;
    }
    nodes(node, {start: start = 0, end: end = Infinity} = {}) {
        const view = this.view(node);
        this.items = view.items;
        const selected = new Map;
        for (const n of view.rows.slice(Math.max(0, start), Math.min(view.rows.length, end))) {
            let current = n;
            while (current && !selected.has(current.id)) {
                selected.set(current.id, current);
                current = view.byId.get(current.parent);
            }
        }
        const rows = [ ...selected.values() ].sort((a, b) => a.selectionRow - b.selectionRow).map(n => ({
            ...n,
            children: []
        })), byId = new Map(rows.map(n => [ n.id, n ]));
        for (const n of rows) byId.get(n.parent)?.children.push(n.id);
        return rows;
    }
}

export function addSelectionGeometry(geometry, scopeNode, selection, {allBranches: allBranches = false, window: window = null} = {}) {
    const root = geometry?.positions?.get(scopeNode?.id), view = selection?.view(scopeNode), total = view?.rows.length || 0, start = Math.max(0, Math.min(Math.max(0, total - 1), window?.start || 0)), end = Math.max(Math.min(total, start + 1), Math.min(total, window?.end ?? 120)), nodes = selection?.nodes(scopeNode, {
        start: start,
        end: end
    }) || [];
    if (!root || !nodes.length) return geometry;
    const pos = new Map(geometry.positions), parent = {
        ...root,
        children: [ ...root.children ]
    }, now = geometry.scaleAge(0), step = allBranches ? 52 : 90, byId = new Map(nodes.map(n => [ n.id, n ]));
    const extent = Math.abs(now - geometry.scaleAge(geometry.maxAge)), room = Math.min(800, extent > 0 ? extent * .08 : 800), undated = root.n?.positionEstimated === true && !(root.n.age > 0) && !(root.n.fossilOlder > 0) && !(root.n.firstRecord > 0);
    if (undated && room > 0 && parent.x > now - room) {
        parent.x = now - room;
        parent.originX = parent.x;
        parent.originUndated = true;
        parent.timeUncalibrated = true;
    }
    pos.set(parent.id, parent);
    const origin = geometry.virtual ? geometry.height + step : Math.max(root.y + step, ...root.children.map(id => pos.get(id)?.bandBottom + step || 0));
    const depthOf = (n, seen = new Set) => {
        if (!n || n.parent === parent.id || seen.has(n.id)) return 1;
        seen.add(n.id);
        return 1 + depthOf(byId.get(n.parent), seen);
    };
    const maxDepth = view.maxDepth || 1, span = Math.max(.01, now - parent.x), startX = Math.min(now - .001, Math.max(parent.x, now - Math.min(600, span * .8))), available = now - startX;
    for (const n of nodes) {
        const depth = depthOf(n), top = origin + n.selectionRow * step, bottom = top + step, x = startX + available * (.18 + .77 * depth / (maxDepth + 1));
        const p = {
            id: n.id,
            n: n,
            parent: n.parent,
            age: null,
            endAge: null,
            originUndated: true,
            timeUncalibrated: true,
            depth: parent.depth + depth,
            x: x,
            originX: x,
            endX: x,
            y: (top + bottom) / 2,
            lo: top,
            hi: bottom,
            bandTop: top,
            bandBottom: bottom,
            children: n.children
        };
        pos.set(n.id, p);
        if (n.parent === parent.id) parent.children.push(n.id);
    }
    let low = origin, high = origin + Math.max(0, total - .5) * step;
    for (const p of geometry.positions.values()) if (!p.n.hidden && Number.isFinite(p.y)) {
        low = Math.min(low, p.y);
        high = Math.max(high, p.y);
    }
    const laneRange = {
        low: low,
        high: high,
        span: Math.max(1, high - low),
        middle: (low + high) / 2
    }, finish = origin + total * step;
    return {
        ...geometry,
        positions: pos,
        height: Math.max(geometry.height, finish + step),
        expandedRows: allBranches ? Math.max(geometry.expandedRows || 0, Math.ceil(finish / 52) + 2) : geometry.expandedRows,
        laneRange: laneRange,
        hasSelectionBranches: true,
        selectionWindow: {
            start: start,
            end: end,
            total: total,
            origin: origin,
            step: step
        }
    };
}

export function installSelectionCatalog({getSelected: getSelected, onChange: onChange}) {
    const checkbox = document.querySelector("#show-selection"), hint = document.querySelector("#selection-branch-availability"), status = document.querySelector("#selection-load-status");
    const branches = new SelectionBranches;
    let loading = null, serial = 0;
    async function load() {
        if (branches.catalog) return branches.catalog;
        if (!loading) loading = fetch(routeURL("selection-catalog-r51.json")).then(r => {
            if (!r.ok) throw Error("HTTP " + r.status);
            return r.json();
        }).then(x => {
            branches.setCatalog(x);
            return x;
        }).finally(() => loading = null);
        return loading;
    }
    function refresh() {
        const n = getSelected(), count = branches.count(n);
        hint.hidden = !count;
        hint.textContent = count ? "Дополнительные ветви отбора: " + new Intl.NumberFormat("ru-RU").format(count) : "";
        document.documentElement.classList.toggle("selection-card-visible", !!count);
    }
    async function update() {
        const token = ++serial;
        status.hidden = true;
        branches.setEnabled(checkbox.checked);
        if (checkbox.checked) {
            try {
                await load();
            } catch {
                if (token === serial) {
                    checkbox.checked = false;
                    branches.setEnabled(false);
                    status.hidden = false;
                    status.textContent = "Не удалось загрузить ветви отбора. Попробуйте снова.";
                    onChange?.();
                }
                return;
            }
        }
        if (token === serial) {
            refresh();
            onChange?.();
        }
    }
    checkbox.addEventListener("change", update);
    return {
        branches: branches,
        refresh: refresh,
        reset() {
            checkbox.checked = false;
            branches.setEnabled(false);
            status.hidden = true;
            ++serial;
            refresh();
            onChange?.();
        }
    };
}