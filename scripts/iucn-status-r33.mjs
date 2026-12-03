import fs from "node:fs";

import path from "node:path";

import { createHash } from "node:crypto";

const norm = value => String(value || "").normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const kinds = new Set([ "extant", "extinct", "captive", "stale-captive", "critical-unqualified", "data-deficient", "unassessed", "stale" ]);

const alive = new Set([ "extant", "captive" ]);

const extinctFlag = /(?:^|,)extinct(?:,|$)/;

const riskRu = {
    "Least Concern": "находящийся под наименьшей угрозой",
    "least concern": "находящийся под наименьшей угрозой",
    "Near Threatened": "близкий к уязвимому положению",
    "near threatened": "близкий к уязвимому положению",
    Vulnerable: "уязвимый",
    Endangered: "под угрозой исчезновения"
};

export class IucnStatusReview {
    constructor(root) {
        const data = JSON.parse(fs.readFileSync(path.join(root, "data/iucn-status-r33.json"), "utf8"));
        if (data.schema !== 1 || data.version !== "2026-1" || data.license !== "CC BY 4.0" || data.taxonomyManifestSha256 !== hash(path.join(root, "work/full-tree/index-manifest.json")) || data.indexManifestSha256 !== hash(path.join(root, "work/full-expanded-r22/manifest.json")) || !Array.isArray(data.records) || !Array.isArray(data.ancestorEvidence)) throw Error("IUCN review does not match the pinned taxonomy and index");
        this.dataset = "https://doi.org/10.15468/0qnb58";
        this.records = new Map;
        this.ancestorEvidence = new Map(data.ancestorEvidence);
        for (const item of data.records) {
            if (!Number.isSafeInteger(item.ott) || item.ott < 1 || typeof item.name !== "string" || !item.name || !kinds.has(item.kind) || !Number.isInteger(item.year) || item.year < 1900 || item.year > 2026 || !/^https:\/\/www\.iucnredlist\.org\/species\/\d+\/\d+$/.test(item.url) || this.records.has(item.ott)) throw Error("Invalid IUCN status record");
            this.records.set(item.ott, item);
        }
        for (const [code, ott] of this.ancestorEvidence) if (!Number.isSafeInteger(code) || !alive.has(this.records.get(ott)?.kind)) throw Error("Invalid IUCN ancestor evidence");
    }
    apply(node, code, store) {
        if (!node || !code || store.within(code, store.meta.coreCodes.birds) || store.within(code, store.meta.coreCodes.mammals)) return node;
        const item = node.rank === "species" && Number.isSafeInteger(node.ott) ? this.records.get(node.ott) : null;
        const matched = item && norm(item.name) === norm(node.scientific) ? item : null;
        const directExtinct = extinctFlag.test(node.sourceFlags || "") || store.rawByCode.get(code)?.ext === "0" || !!node.referenceExtinct;
        let n = {
            ...node
        };
        if (matched) {
            const kind = matched.kind, isAlive = alive.has(kind), isExtinct = kind === "extinct", conflict = isAlive && directExtinct;
            const year = matched.year, dated = `По оценке МСОП ${year} года`, caveat = "Это оценка на указанную дату, а не гарантия современного состояния.";
            const explanation = kind === "extinct" ? `${dated}, вид вымер. Дата исчезновения в этом наборе не указана; положение на шкале может быть условным. ${caveat}` : kind === "captive" ? `${dated}, вид исчез в дикой природе, но сохранялся вне её. Поэтому линия доходит до настоящего времени. ${caveat}` : kind === "stale-captive" ? `${dated}, вид исчез в дикой природе, но сохранялся вне её. Оценка старше десяти лет; современное состояние не подтверждено.` : kind === "critical-unqualified" ? `${dated}, вид находится на грани исчезновения. В этой выгрузке отсутствует уточнение о возможном вымирании, поэтому текущий статус остаётся неопределённым.` : kind === "data-deficient" ? `${dated}, для оценки вида недостаточно данных. Это не утверждение, что вид вымер или не изучен.` : kind === "stale" ? `${dated}, вид оценивался как ${riskRu[matched.risk] || matched.risk}. Оценка старше десяти лет; современное состояние не подтверждено.` : kind === "unassessed" ? `${dated}, указанная категория требует уточнения; современное состояние в этой выгрузке не подтверждено.` : `${dated}, вид оценивался как ${riskRu[matched.risk] || matched.risk}. ${caveat}` + (conflict ? " Другой источник карты помечает вид вымершим; расхождение требует проверки." : "");
            if (n.note?.startsWith("В полной таксономии нет подтверждённого") || isAlive && n.note?.startsWith("Вымерший таксон")) n.note = "";
            return {
                ...n,
                extinct: isExtinct,
                statusUnknown: !isAlive && !isExtinct,
                statusSourceConflict: conflict,
                statusEvidenceReviewed: true,
                confirmedExtantFromIUCN: isAlive,
                confirmedExtinctFromIUCN: isExtinct,
                iucnStatusKind: kind,
                iucnCategory: matched.risk,
                iucnYear: year,
                iucnUrl: matched.url,
                iucnDatasetUrl: this.dataset,
                statusSource: matched.url,
                statusReviewRevision: 33,
                statusExplanation: explanation
            };
        }
        const evidence = node.rank !== "species" ? this.records.get(this.ancestorEvidence.get(code)) : null;
        if (evidence) {
            const conflict = directExtinct;
            return {
                ...n,
                extinct: false,
                statusUnknown: false,
                statusSourceConflict: conflict,
                statusEvidenceReviewed: true,
                statusReviewRevision: 33,
                iucnUrl: evidence.url,
                iucnDatasetUrl: this.dataset,
                statusSource: evidence.url,
                statusExplanation: `В выбранном дереве группа включает вид ${evidence.name}, который по оценке МСОП ${evidence.year} года сохранялся. Это не означает, что все виды группы существуют сейчас.` + (conflict ? " Другой источник помечает группу вымершей; расхождение требует проверки." : "")
            };
        }
        return node;
    }
}