const moduleBase = new URL(".", import.meta.url);

export function routeURL(value, base = moduleBase) {
    return new URL(String(value).replace(/^\/+/, ""), base).href;
}

export function assetURL(value, base = moduleBase) {
    return typeof value === "string" && value.startsWith("/assets/") ? routeURL(value, base) : value;
}

export function assetURLs(value, base = moduleBase) {
    if (typeof value === "string") return assetURL(value, base);
    if (Array.isArray(value)) return value.map(v => assetURLs(v, base));
    if (value && typeof value === "object") for (const k of Object.keys(value)) value[k] = assetURLs(value[k], base);
    return value;
}