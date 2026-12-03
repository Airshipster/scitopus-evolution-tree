import fs from "node:fs";

import path from "node:path";

export function loadCuratedCatalog(root) {
    return JSON.parse(fs.readFileSync(path.join(root, "work/catalog.json"), "utf8"));
}