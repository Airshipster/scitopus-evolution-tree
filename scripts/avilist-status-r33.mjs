import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

const norm = value => String(value || "").normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const kinds = new Set([ "extant", "extinct", "possibly-extinct", "unassessed-extinct", "captive", "possibly-captive", "reintroduced", "unassessed" ]);

const alive = new Set([ "extant", "captive", "possibly-captive", "reintroduced" ]);

const extinctFlag = /(?:^|,)extinct(?:,|$)/;

export class BirdStatusReview {
    constructor(root) {
        const data = JSON.parse(fs.readFileSync(path.join(root, "data/avilist-status-r33.json"), "utf8"));
        if (data.schema !== 1 || data.version !== "2026" || data.license !== "CC BY 4.0" || data.taxonomyManifestSha256 !== hash(path.join(root, "work/full-tree/index-manifest.json")) || data.indexManifestSha256 !== hash(path.join(root, "work/full-expanded-r22/manifest.json")) || !Array.isArray(data.records) || !Array.isArray(data.livingAncestors)) throw Error("AviList review does not match the pinned taxonomy and index");
        this.source = "https://www.avilist.org/checklist/v2026/";
        this.records = new Map;
        this.livingAncestors = new Set(data.livingAncestors);
        for (const item of data.records) {
            if (!Number.isSafeInteger(item.ott) || item.ott < 1 || typeof item.name !== "string" || !item.name || !kinds.has(item.kind) || this.records.has(item.ott) || item.birdlifeUrl && !/^https:\/\/datazone\.birdlife\.org\/species\/factsheet\/\d+\/?$/.test(item.birdlifeUrl)) throw Error("Invalid AviList status record");
            this.records.set(item.ott, item);
        }
    }
    apply(node, code, store) {
        if (!node || !code || !store.within(code, store.meta.coreCodes.birds)) return node;
        const item = node.rank === "species" && Number.isSafeInteger(node.ott) ? this.records.get(node.ott) : null;
        const matched = item && norm(item.name) === norm(node.scientific) ? item : null;
        const directFossil = extinctFlag.test(node.sourceFlags || "") || store.rawByCode.get(code)?.ext === "0", directExtinct = directFossil || !!node.referenceExtinct;
        let n = {
            ...node
        };
        if (matched) {
            const kind = matched.kind, isAlive = alive.has(kind), isExtinct = kind === "extinct";
            const conflict = isAlive && directExtinct;
            const explanation = kind === "extinct" ? "AviList v2026 и указанный в нём Красный список МСОП относят этот вид к вымершим. Точная дата исчезновения в используемой записи не указана; положение на шкале может быть условным." : kind === "possibly-extinct" ? "AviList v2026 отмечает этот вид как возможно вымерший. Современное существование и вымирание не подтверждены окончательно." : kind === "unassessed-extinct" ? "В AviList v2026 вид отмечен как вымерший, но в этой записи нет подтверждённой оценки МСОП. Статус остаётся условным." : kind === "captive" ? "По AviList v2026 вид исчез в дикой природе, но сохранился в неволе. Поэтому линия доходит до настоящего времени." : kind === "possibly-captive" ? "По AviList v2026 вид сохранился в неволе и, возможно, исчез в дикой природе. Поэтому линия доходит до настоящего времени." : kind === "reintroduced" ? "По AviList v2026 вид ранее исчезал в дикой природе, но был реинтродуцирован." : kind === "unassessed" ? "Для этого вида в используемом снимке AviList нет однозначной оценки современного статуса МСОП. Поэтому линия не продлена до настоящего времени." : conflict ? "AviList v2026 приводит для вида современную оценку МСОП, хотя другой источник карты помечает его вымершим. Здесь показана оценка AviList; расхождение сохранено для проверки." : "";
            if (n.note?.startsWith("В полной таксономии нет подтверждённого") || isAlive && n.note?.startsWith("Вымерший таксон")) n.note = "";
            return {
                ...n,
                extinct: isExtinct,
                statusUnknown: !isAlive && !isExtinct,
                statusSourceConflict: conflict,
                statusEvidenceReviewed: true,
                confirmedExtantFromAviList: isAlive,
                confirmedExtinctFromAviList: isExtinct,
                birdStatusKind: kind,
                statusReviewRevision: 33,
                statusSource: this.source,
                avilistUrl: this.source,
                birdlifeUrl: matched.birdlifeUrl || null,
                statusExplanation: explanation
            };
        }
        if (node.rank !== "species" && this.livingAncestors.has(code)) {
            const conflict = directExtinct;
            return {
                ...n,
                extinct: false,
                statusUnknown: false,
                statusSourceConflict: conflict,
                statusEvidenceReviewed: true,
                statusReviewRevision: 33,
                statusSource: this.source,
                avilistUrl: this.source,
                statusExplanation: conflict ? "В выбранной таксономии группа включает современные виды, подтверждённые AviList v2026, хотя другой источник помечает группу вымершей. Расхождение требует проверки." : ""
            };
        }
        if (directFossil) return {
            ...n,
            extinct: true,
            statusUnknown: false,
            statusEvidenceReviewed: true
        };
        if (n.note?.startsWith("В полной таксономии нет подтверждённого")) n.note = "";
        if (n.statusSource?.startsWith("https://tree.opentreeoflife.org/")) delete n.statusSource;
        return {
            ...n,
            extinct: false,
            statusUnknown: true,
            statusEvidenceReviewed: true,
            statusReviewRevision: 33,
            statusExplanation: "В доступных источниках карты современный статус этой записи пока не подтверждён. Поэтому линия не продлена до настоящего времени."
        };
    }
}