import { hasDescendants } from "./branch-state-r13.mjs";

const belowFamily = new Set([ "subfamily", "tribe", "subtribe", "genus", "subgenus", "species group", "species subgroup", "species", "subspecies", "variety", "varietas", "form", "forma", "strain", "isolate", "serotype", "no rank - terminal" ]);

const rank = n => String(n?.rank || "").trim().toLowerCase();

export function compactFamilyView(nodes, scope) {
    const root = nodes.get(scope);
    if (!root || rank(root) === "family" || belowFamily.has(rank(root))) return {
        nodes: nodes,
        limited: false
    };
    const out = new Map, seen = new Set;
    let limited = false;
    const mark = owner => {
        if (!owner) return;
        limited = true;
        owner.overviewHasMore = true;
        const total = owner.descendantTotal;
        if (Number.isFinite(total) && total > 0) owner.overviewRemaining = total; else delete owner.overviewRemaining;
        owner.childCount = Math.max(owner.childCount || 0, 1);
    };
    function visit(id, owner) {
        const original = nodes.get(id);
        if (!original || seen.has(id)) return false;
        seen.add(id);
        if (id !== scope && (belowFamily.has(rank(original)) || original.hidden && rank(original) === "family")) {
            mark(owner);
            return false;
        }
        const n = {
            ...original,
            children: []
        };
        out.set(id, n);
        const nextOwner = n.hidden ? owner : n;
        if (id !== scope && rank(n) === "family") {
            if (hasDescendants(original)) mark(n);
            return true;
        }
        let children = (original.children || []).filter(c => nodes.has(c));
        if (id === "archaeal-eukaryotic-lineage" && children.includes("archaea") && children.includes("eukaryotes")) children = [ ...children ].sort((a, b) => (a === "archaea" ? -1 : a === "eukaryotes" ? 1 : 0) - (b === "archaea" ? -1 : b === "eukaryotes" ? 1 : 0));
        for (const child of children) if (visit(child, nextOwner)) n.children.push(child);
        if (n.hidden && !n.children.length && id !== scope) {
            out.delete(id);
            return false;
        }
        return true;
    }
    visit(scope, null);
    return {
        nodes: out,
        limited: limited
    };
}