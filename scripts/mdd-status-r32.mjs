import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

const norm = value => String(value || "").normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

export class MammalStatusReview {
    constructor(root) {
        const file = path.join(root, "data/mdd-status-r32.json");
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        const taxonomy = hash(path.join(root, "work/full-tree/index-manifest.json"));
        const index = hash(path.join(root, "work/full-expanded-r22/manifest.json"));
        if (data.schema !== 1 || data.version !== "2.5" || data.taxonomyManifestSha256 !== taxonomy || data.indexManifestSha256 !== index || !Array.isArray(data.records)) throw Error("MDD review does not match the pinned taxonomy and index");
        this.records = new Map;
        for (const item of data.records) {
            if (!Number.isSafeInteger(item.ott) || item.ott < 1 || typeof item.name !== "string" || !item.name || !/^\d+$/.test(item.mddId) || typeof item.extinct !== "boolean" || this.records.has(item.ott)) throw Error("Invalid MDD status record");
            this.records.set(item.ott, item);
        }
    }
    apply(node) {
        if (!node || node.rank !== "species" || !Number.isSafeInteger(node.ott)) return node;
        const item = this.records.get(node.ott);
        if (!item || norm(item.name) !== norm(node.scientific)) return node;
        const conflict = !!node.statusSourceConflict || (item.extinct ? node.confirmedExtantFromMDD === true : !!node.extinct || !!node.referenceExtinct || /(?:^|,)extinct(?:,|$)/.test(node.sourceFlags || ""));
        const explanation = item.extinct ? "MDD v2.5 относит этот вид к вымершим после 1500 года. Точная дата исчезновения в используемой записи не указана; положение на шкале может быть условным." : conflict ? "MDD v2.5 считает этот вид современным, хотя в другом источнике карты он помечен вымершим. Здесь показан статус MDD; расхождение сохранено для проверки." : "";
        let note = node.note;
        if (note?.startsWith("В полной таксономии нет подтверждённого")) note = "";
        return {
            ...node,
            extinct: item.extinct,
            statusUnknown: false,
            confirmedExtantFromMDD: !item.extinct,
            confirmedExtinctFromMDD: item.extinct,
            statusSourceConflict: conflict,
            statusReviewRevision: 32,
            mddUrl: "https://www.mammaldiversity.org/taxon/" + item.mddId + "/",
            statusSource: "https://www.mammaldiversity.org/taxon/" + item.mddId + "/",
            statusExplanation: explanation,
            note: note
        };
    }
}