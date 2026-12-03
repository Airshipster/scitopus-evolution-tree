export const recordNumber = n => new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 0
}).format(n).replaceAll(" ", " ");

export function lastOccurrence(n) {
    const older = n?.lastOccurrenceOlderMa, younger = n?.lastOccurrenceYoungerMa, count = n?.lastOccurrenceCount, source = n?.lastOccurrenceSource;
    return Number.isFinite(older) && Number.isFinite(younger) && older >= younger && younger >= 0 && Number.isInteger(count) && count > 0 && typeof source === "string" && source.startsWith("https://paleobiodb.org/") ? {
        older: older,
        younger: younger,
        count: count,
        source: source
    } : null;
}

export function occurrenceRangeText(occurrence) {
    const age = a => a === 0 ? "0 млн лет" : a >= 1e3 ? (a / 1e3).toLocaleString("ru-RU", {
        maximumFractionDigits: 6
    }) + " млрд лет" : a < 1 ? (a * 1e3).toLocaleString("ru-RU", {
        maximumFractionDigits: 3
    }) + " тыс. лет" : a.toLocaleString("ru-RU", {
        maximumFractionDigits: 3
    }) + " млн лет";
    return (occurrence.older === occurrence.younger ? age(occurrence.older) : age(occurrence.older) + " – " + age(occurrence.younger)) + " назад";
}

export function terminalAge(n, origin, schematic = false) {
    if (n.extinct) return schematic ? origin : n.displayEndAge > 0 ? Math.min(origin, n.displayEndAge) : n.fossilYounger > 0 ? Math.min(origin, n.fossilYounger) : origin;
    if (n.statusUnknown || n.statusProvisional) {
        const occurrence = !schematic && lastOccurrence(n), boundary = occurrence && (occurrence.younger > 0 ? occurrence.younger : occurrence.older > 0 ? occurrence.older : null);
        return boundary ? Math.min(origin, boundary) : origin;
    }
    return 0;
}

export function videoBranchNodes(nodes, rootId, count = n => n.videoCount || 0) {
    const byId = nodes instanceof Map ? nodes : new Map(nodes.map(n => [ n.id, n ]));
    const keep = new Set([ rootId ]);
    for (const n of byId.values()) if (count(n) > 0) {
        let p = n, seen = new Set;
        while (p && !seen.has(p.id)) {
            seen.add(p.id);
            keep.add(p.id);
            if (p.id === rootId) break;
            p = byId.get(p.parent);
        }
    }
    return new Map([ ...byId ].filter(([id]) => keep.has(id)).map(([id, n]) => [ id, {
        ...n,
        children: (n.children || []).filter(c => keep.has(c))
    } ]));
}

export function referenceState(n) {
    if (n.wikiLanguage === "en") return "Проверено: в языковых ссылках статьи не найден русский вариант. Доступна английская статья.";
    if (n.wikiLanguage === "ru-search") return "Точная статья автоматически не сопоставлена. Это не означает, что статьи нет. Ссылка открывает поиск в русской Википедии.";
    if (n.wiki?.startsWith("https://ru.wikipedia.org/wiki/")) return /[А-Яа-яЁё]/.test(n.name) ? "" : "Русская статья найдена; у этого таксона сохранено научное название.";
    return "Русское название и точная статья для этой записи ещё не проверены. Латинское название взято из таксономического источника.";
}

export const unknownStatusText = "Современный статус не подтверждён в источниках карты";

export function statusHoverText(n) {
    if (n?.extinct) return n.rank === "species" ? "Вымерший вид" : "Вымершая группа";
    if (n?.statusUnknown || n?.statusProvisional) return "Современный статус не установлен";
    if (n?.statusEvidenceReviewed || n?.confirmedExtantFromMDD || n?.confirmedExtantFromAviList || n?.confirmedExtantFromIUCN || n?.confirmedExtantFromAnchor) return n.rank === "species" ? "Современный вид" : "Есть современные представители";
    return "";
}

export function statusCardText(n) {
    if (n?.statusSourceConflict || n?.statusDateConflict) return n.statusExplanation || "Сведения о статусе требуют проверки.";
    if (n?.statusUnknown || n?.statusProvisional) return "Современный статус не установлен. Это не означает вымирания.";
    return n?.statusExplanation || "";
}