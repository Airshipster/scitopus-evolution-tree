export function safeCreditURL(value) {
    try {
        const u = new URL(String(value || ""));
        return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
    } catch {
        return null;
    }
}

export function licenseLabel(value) {
    try {
        const u = new URL(value);
        if (!/(^|\.)creativecommons\.org$/i.test(u.hostname)) return "Лицензия";
        const parts = u.pathname.split("/").filter(Boolean);
        if (parts[0] === "licenses" && parts[1] && parts[2]) return "CC " + parts[1].toUpperCase() + " " + parts[2];
        if (parts[0] === "publicdomain" && parts[1] === "zero") return "CC0 " + (parts[2] || "");
        if (parts[0] === "publicdomain" && parts[1] === "mark") return "Public Domain Mark " + (parts[2] || "");
        return "Лицензия";
    } catch {
        return "Лицензия";
    }
}

export function imageCreditDetails(asset) {
    const source = safeCreditURL(asset?.source), license = safeCreditURL(asset?.license), author = typeof asset?.author === "string" && asset.author.trim() ? asset.author.trim() : typeof asset?.attribution === "string" && asset.attribution.trim() ? asset.attribution.trim() : "Автор не указан";
    return {
        source: source,
        license: license,
        author: author,
        licenseLabel: license ? licenseLabel(license) : "Лицензия не указана"
    };
}

export function renderImageCredit(container, asset) {
    const d = container.ownerDocument, info = imageCreditDetails(asset), text = s => d.createTextNode(s), link = (url, label) => {
        const a = d.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = label;
        return a;
    }, sourceLabel = info.source && /(^|\.)phylopic\.org$/i.test(new URL(info.source).hostname) ? "PhyloPic" : "источник", author = info.author === "Автор не указан" ? info.author : "Автор: " + info.author;
    container.replaceChildren();
    container.append(text("Силуэт: "));
    container.append(info.source ? link(info.source, sourceLabel) : text("источник не указан"));
    container.append(text(" · " + author + " · "));
    container.append(info.license ? link(info.license, info.licenseLabel) : text(info.licenseLabel));
    container.append(text(". Цвет может изменяться для контраста на карте и в тёмной теме."));
    if (info.license && /^https:\/\/creativecommons\.org\/licenses\/by-sa\/(?:3|4)\.0\/?$/.test(info.license)) container.append(text(" При изменении цвета эта версия силуэта распространяется по той же лицензии."));
    container.hidden = false;
}