export function resetNeeded({ready: ready, scope: scope, selected: selected, scale: scale, fitScale: fitScale, wide: wide, allBranches: allBranches, videoMode: videoMode, timeMode: timeMode, routingStyle: routingStyle, section: section, search: search, channel: channel, sort: sort, descendants: descendants, selection: selection}) {
    if (!ready) return false;
    const zoomed = Number.isFinite(scale) && Number.isFinite(fitScale) && fitScale > 0 && Math.round(scale / fitScale * 100) !== 100;
    return scope !== "life" || !!selected || zoomed || !!wide || !!allBranches || videoMode !== "all" || timeMode !== "expanded" || routingStyle !== "step" || !!section || !!String(search || "").trim() || !!channel || sort !== "engagement" || descendants === false || !!selection;
}