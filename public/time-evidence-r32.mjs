export function timePlacementNote(node, position, schematic = false) {
    if (!schematic && node?.extinct && position?.timeUncalibrated && !(node?.age > 0) && !(node?.fossilOlder > 0) && !(node?.firstRecord > 0)) return "Датировка этой ископаемой записи в источниках карты не установлена. Точка расположена условно рядом с группой и не указывает время жизни.";
    if (position?.originUndated) {
        if (node?.age > 0) return "Положение точки на шкале условно скорректировано относительно исходной оценки. Дата источника сохранена в карточке.";
        if ([ "species", "subspecies", "variety", "varietas", "form", "forma" ].includes(node?.rank)) return "Даты появления вида в источниках карты нет. Линия условно соединяет его с родительской группой и не означает, что вид существовал с этой точки.";
        return "Даты этой развилки нет в источниках карты. Положение точки на шкале условно и не задаёт точную дату.";
    }
    if (position?.timeUncalibrated) return "Даты этой развилки нет в наших источниках. Точка условно расположена у предшествующей группы и не задаёт дату возникновения.";
    if ((node?.positionEstimated || node?.layoutAge > 0) && !(node?.age > 0)) return schematic ? "Даты этой развилки нет в наших источниках. Её положение на схеме условное." : "Даты этой развилки нет в наших источниках. Положение на временной шкале условное и не является датой возникновения.";
    if (!Number.isFinite(node?.age) || node.age <= 0) return "";
    if (schematic) return "В этой области положения точек схематичны и не показывают даты; исходная оценка приведена выше.";
    const moved = Number.isFinite(position?.age) && Math.abs(position.age - node.age) > Math.max(1e-6, node.age * 1e-5);
    return node.positionEstimated || moved ? "Для чтения карты положение точки скорректировано относительно соседних ветвей; исходная оценка сохранена выше." : "";
}