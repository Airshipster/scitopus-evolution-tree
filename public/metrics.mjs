export function erv(v) {
    return Number.isFinite(v.views) && v.views > 0 && Number.isFinite(v.likes) && v.likes >= 0 && Number.isFinite(v.comments) && v.comments >= 0 ? (v.likes + v.comments) / v.views * 100 : null;
}

export function lrv(v) {
    return Number.isFinite(v.views) && v.views > 0 && Number.isFinite(v.likes) && v.likes >= 0 ? v.likes / v.views * 100 : null;
}

export function compact(n) {
    if (!Number.isFinite(n)) return "—";
    const a = Math.abs(n), unit = a >= 1e9 ? "B" : a >= 1e6 ? "M" : a >= 1e3 ? "K" : "";
    return (unit ? (n / (unit === "B" ? 1e9 : unit === "M" ? 1e6 : 1e3)).toLocaleString("ru-RU", {
        maximumFractionDigits: 1
    }) : String(Math.round(n))) + unit;
}