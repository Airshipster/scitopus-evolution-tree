export function laneRange(geometry) {
    if (geometry.laneRange) return geometry.laneRange;
    const values = [ ...geometry.positions?.values() || [] ].filter(p => !p.n?.hidden).map(p => p.y).filter(Number.isFinite);
    const low = values.length ? Math.min(...values) : 60, high = values.length ? Math.max(...values) : geometry.height - 60;
    return geometry.laneRange = {
        low: low,
        high: high,
        span: Math.max(1, high - low),
        middle: (low + high) / 2
    };
}

export function fitLane(geometry, orientation, width, height, timeScale, wide = false) {
    const range = laneRange(geometry);
    let space = orientation === "horizontal" ? Math.max(40, height - (geometry.majorOverviewRoot ? 170 : geometry.majorOverviewScoped ? 180 : 114)) : Math.max(60, width - 114);
    if (wide && geometry.majorOverviewRoot && orientation === "horizontal") {
        const leaves = [ ...geometry.positions?.values() || [] ].filter(p => !p.contextAncestor && !p.n?.hidden && !p.children?.length).length;
        space = Math.max(space, Math.max(1, leaves - 1) * 34);
    }
    if (geometry.majorOverviewScoped) {
        const leaves = [ ...geometry.positions?.values() || [] ].filter(p => !p.contextAncestor && !p.n?.hidden && !p.children?.length).length;
        space = Math.min(space, Math.max(120, Math.max(1, leaves - 1) * (orientation === "horizontal" ? 56 : 130)));
    }
    return range.high - range.low < 1 ? 1 : space / (range.span * Math.max(1e-6, timeScale));
}

export function timeExtent(orientation, width, height, caption, wide = false) {
    const normal = orientation === "horizontal" ? Math.max(60, width - 48 - caption) : Math.max(60, height - 90);
    return wide ? Math.max(normal * 3, (orientation === "horizontal" ? height : width) * 4.1) : normal;
}

export function coverageText({all: all = false, shown: shown = 0, total: total = shown, complete: complete = false}) {
    const fmt = n => Number(n).toLocaleString("ru-RU").replaceAll(" ", " ");
    return all ? "Все " + fmt(total) + " · видимый участок" : complete ? fmt(shown) + " · все ветви" : shown < total ? fmt(shown) + " из " + fmt(total) + " · раскрыть" : fmt(total) + " · все подгруппы";
}