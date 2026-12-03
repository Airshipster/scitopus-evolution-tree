export function hasDescendants(n) {
    if (!n) return false;
    if (Number.isFinite(n.descendantTotal)) return n.descendantTotal > 0;
    if (Number.isFinite(n.virtualEnd) && Number.isFinite(n.virtualStart)) return n.virtualEnd - n.virtualStart > 1;
    return (n.childCount || 0) > 0 || (n.children?.length || 0) > 0;
}