export function collectionRecordCount(choices) {
    const ranges = [];
    for (const choice of choices) {
        const {indexStart: start, indexEnd: end, descendantTotal: total} = choice;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || !Number.isSafeInteger(total) || start < 0 || end < start + 1 || total !== end - start - 1) return null;
        if (total) ranges.push([ start + 1, end ]);
    }
    ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let result = 0, low = -1, high = -1;
    for (const [start, end] of ranges) {
        if (start > high) {
            if (high >= 0) result += high - low;
            low = start;
            high = end;
        } else high = Math.max(high, end);
    }
    if (high >= 0) result += high - low;
    return result;
}

export function presentExpansion(group) {
    if (group?.summaryOnly) {
        const choices = (group.choices || []).filter(x => x.id && x.name);
        return choices.length ? {
            count: collectionRecordCount(choices),
            kind: "choices",
            choices: choices
        } : null;
    }
    const n = group?.n;
    if (!n) return null;
    if (Number.isSafeInteger(n.descendantTotal) && n.descendantTotal > 0) return {
        count: n.descendantTotal,
        kind: "records"
    };
    if (Number.isSafeInteger(n.childCount) && n.childCount > 0) return {
        count: n.childCount,
        kind: "subgroups"
    };
    return null;
}

export function expansionDescription(group, expansion) {
    if (!expansion) return group.detail || "Современная группа: " + group.name + " · открыть";
    if (expansion.kind === "choices") return (group.detail || group.name) + (expansion.count === null ? " Число записей уточняется." : " Записей потомков в этих ветвях: " + expansion.count + ". Это не число видов.");
    const scope = group.proxy && group.n?.scientific ? " · " + group.n.scientific : "", base = (group.detail || "Современная группа: " + group.name).replace(/[.\s]+$/u, "");
    return base + scope + ". " + (expansion.kind === "subgroups" ? "Дочерних записей" : "Записей потомков") + " в индексе: " + expansion.count + ". Это не число современных видов. По нажатию откроется обзор группы, подробности доступны через «Раскрыть».";
}