import { laneRange } from "./atlas-view-r11.mjs";

import { ROW, COLUMN } from "./virtual-tree-r6.mjs";

export function cameraBounds(m) {
    const g = m.geometry, old = m.project(g.scaleAge(g.maxAge), 0), now = m.project(g.scaleAge(0), 0), lanes = laneRange(g), factor = m.laneFactor() * m.scale, normal = (a, b, tolerance = 0) => b - a <= tolerance ? {
        min: b,
        max: b
    } : {
        min: a,
        max: b
    };
    if (m.orientation === "horizontal") return {
        x: normal(old.x * m.scale + m.ox - 32, now.x * m.scale + m.ox + m.captionReserve() + 24 - m.width, 12),
        y: m.allBranches ? normal(m.oy, g.height + m.oy - 16 - m.height) : normal(lanes.low * factor + m.oy - 44, lanes.high * factor + m.oy + (g.majorOverviewRoot ? 100 : g.majorOverviewScoped ? 90 : 70) - m.height, 1)
    };
    return {
        x: m.allBranches ? normal(64 * COLUMN / ROW + m.ox - 64, g.hasSelectionBranches ? lanes.high * factor + m.ox + 140 - m.width : Math.max(0, g.expandedRows - 1) * COLUMN + 64 * COLUMN / ROW + m.ox + 220 - m.width) : normal(lanes.low * factor + m.ox - 52, lanes.high * factor + m.ox + (g.hasSelectionBranches || g.terminalWindow ? 150 : 62) - m.width, 1),
        y: normal(now.y * m.scale + m.oy - 48, old.y * m.scale + m.oy + 42 - m.height, 1)
    };
}