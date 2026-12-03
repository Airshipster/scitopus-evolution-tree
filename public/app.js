import { LifeMap, isClade, isSpecies } from "./life-map-r7.mjs";

import { taxonMeaning } from "./compact-overview-r42.mjs";

import { placementWarningFor } from "./taxon-placement-r42.mjs";

import { installMotionRenderer } from "./motion-render-r1.mjs";

installMotionRenderer(LifeMap);

import { lineageLabels } from "./ancestry-rail-r18.mjs";

import { hasDescendants } from "./branch-state-r13.mjs";

import { compact } from "./metrics.mjs";

import { routeURL, assetURL, assetURLs } from "./route-base.mjs";

import { AutoVideoPages } from "./video-feed-r12.mjs";

import { recordNumber, referenceState, unknownStatusText, statusCardText, lastOccurrence, occurrenceRangeText } from "./atlas-data-r7.mjs";

import { navigationGroups, coniferChoices } from "./atlas-navigation-r10.mjs";

import { taxonSources } from "./taxon-sources-r11.mjs";

import { renderImageCredit, safeCreditURL, licenseLabel } from "./asset-credits-r28.mjs";

import { installReportDialog } from "./report-dialog-r30.mjs";

import { createHashNavigation } from "./hash-navigation-r32.mjs";

import { timePlacementNote } from "./time-evidence-r32.mjs";

import { extinctAfterReference, mergeReviewedStatus } from "./status-merge-r33.mjs";

import { resetNeeded } from "./reset-state-r38.mjs";

import { installSelectionCatalog } from "./selection-catalog-r51.mjs";

"use strict";

const $ = s => document.querySelector(s), $$ = s => [ ...document.querySelectorAll(s) ];

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
}[c]));

const norm = s => String(s || "").toLowerCase().replaceAll("ё", "е").trim();

const numberFormatter = new Intl.NumberFormat("ru-RU", {
    useGrouping: false,
    maximumFractionDigits: 0
});

const fmt = n => Number.isFinite(n) ? recordNumber(n) : "нет данных";

const oldShort = n => n >= 1e6 ? (n / 1e6).toLocaleString("ru-RU", {
    maximumFractionDigits: 1
}) + " млн" : n >= 1e3 ? Math.round(n / 1e3) + " тыс." : fmt(n);

const short = compact;

let mapEngine, fullTreeMeta, searchSerial = 0, searchTimer, directCounts = {}, compactOverviewCount = null;

const plural = (n, one, few, many) => n % 100 >= 11 && n % 100 <= 14 ? many : n % 10 === 1 ? one : n % 10 >= 2 && n % 10 <= 4 ? few : many;

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, mobile = () => matchMedia("(max-width:800px)").matches;

let saved = {};

try {
    saved = JSON.parse(sessionStorage.getItem("scitopus-evolution-state") || "{}");
} catch {}

let data, nodeMap, groupMap, root, positions = new Map, selected = null, lens = "life", linear = !!saved.linear, emphasis = !!saved.emphasis, transform = null, zoom, svg, world, counts = {}, videoAbort, videoSerial = 0, videoOffset = 0, viewVideos = new Map, activeSet = new Set, pageSections = [], resizeObserver, initialReady = false, mapSize = {
    width: 900,
    height: 500
};

const selectionCatalog = installSelectionCatalog({
    getSelected: () => nodeMap?.get(selected),
    onChange: () => {
        syncReset();
        if (!selectionCatalog.branches.enabled) $("#selection-popover")?.remove();
        if (selectionCatalog.branches.enabled && videoMode === "only") {
            $("#video-mode").value = "all";
            $("#video-mode").onchange();
        }
        if (mapEngine) {
            mapEngine.selectionViewport = null;
            const n = nodeMap?.get(selected);
            if (selectionCatalog.branches.enabled && n && selectionCatalog.branches.count(n) && videoMode !== "only") {
                if (lens !== n.id) focusGroup(n.id, false); else refreshSelectionCanvas();
            } else {
                const camera = mapEngine.captureCamera();
                mapEngine.presentKey = null;
                mapEngine.relayout();
                if (camera) mapEngine.restoreCamera(camera);
            }
            syncSelectionSearch();
            syncOrientation();
        }
    }
});

installReportDialog(() => nodeMap?.get(selected));

let orientation = saved.orientation === "vertical" ? "vertical" : "horizontal", timeMode = [ "expanded", "linear", "log" ].includes(saved.timeMode) ? saved.timeMode : "expanded";

let allBranches = saved.version >= 6 && saved.allBranches === true, wide = saved.version >= 11 && saved.wide === true && !allBranches;

let routingStyle = saved.routingStyle === "curve" ? "curve" : "step";

let videoMode = saved.version >= 7 && [ "all", "highlight", "only" ].includes(saved.videoMode) ? saved.videoMode : emphasis ? "highlight" : "all";

emphasis = videoMode === "highlight";

const W = 4900, MARGIN = 180, major = new Set([ "life", "bacteria", "archaea", "eukaryotes", "plants", "fungi", "animals", "arthropods", "vertebrates", "dinosaurs", "birds", "mammals", "hominids" ]);

const rankNames = {
    subspecies: "Подвид",
    tribe: "Триба",
    subtribe: "Подтриба",
    subfamily: "Подсемейство",
    species: "Вид",
    genus: "Род",
    family: "Семейство",
    order: "Отряд",
    class: "Класс",
    phylum: "Тип",
    subphylum: "Подтип",
    kingdom: "Царство",
    domain: "Домен",
    superfamily: "Надсемейство",
    superclass: "Надкласс",
    subclass: "Подкласс"
};

const focusTitles = {
    life: "Вся жизнь",
    dinosaurs: "Динозавры и птицы",
    hominids: "Ветвь человека",
    mammals: "Млекопитающие",
    arthropods: "Членистоногие",
    plants: "Растения",
    fungi: "Грибы"
};

function syncReset() {
    const button = $("#reset-map");
    if (!button) return;
    const show = resetNeeded({
        ready: initialReady && !!mapEngine,
        scope: lens,
        selected: selected,
        scale: mapEngine?.scale,
        fitScale: mapEngine?.fitScale,
        wide: wide,
        allBranches: allBranches,
        videoMode: videoMode,
        timeMode: timeMode,
        routingStyle: routingStyle,
        section: $("#section-filter").value,
        search: $("#taxon-search").value,
        channel: $("#channel-filter").value,
        sort: $("#video-sort").value,
        descendants: $("#include-descendants").checked,
        selection: $("#show-selection").checked
    });
    if (button.hidden === show) button.hidden = !show;
}

function persist() {
    try {
        sessionStorage.setItem("scitopus-evolution-state", JSON.stringify({
            version: 23,
            routingStyle: routingStyle,
            orientation: orientation,
            timeMode: timeMode,
            allBranches: allBranches,
            wide: wide,
            videoMode: videoMode,
            theme: document.documentElement.dataset.theme,
            linear: linear,
            emphasis: emphasis,
            section: $("#section-filter").value,
            sort: $("#video-sort").value,
            channel: $("#channel-filter").value,
            descendants: $("#include-descendants").checked,
            lens: lens
        }));
    } catch {}
    syncReset();
}

function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const button = $("#theme-button"), label = theme === "dark" ? "Включить светлую тему" : "Включить тёмную тему";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.setAttribute("aria-pressed", String(theme === "dark"));
    mapEngine?.requestRender();
    if (initialReady) persist();
}

setTheme(saved.theme === "dark" || !saved.theme && matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light");

$("#theme-button").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");

function toast(text) {
    const box = $("#toast");
    delete box.dataset.sourceWarning;
    box.textContent = text;
    box.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => box.hidden = true, 2600);
}

function dismissSourceWarning() {
    const box = $("#toast");
    if (box.dataset.sourceWarning) {
        clearTimeout(toast.timer);
        delete box.dataset.sourceWarning;
        box.hidden = true;
    }
}

function showUnresolvedSource(error) {
    if (error?.status !== 409 || !error.source) return;
    let url;
    try {
        url = new URL(error.source);
    } catch {
        return;
    }
    if (url.protocol !== "https:" || url.hostname !== "paleobiodb.org" || url.pathname !== "/classic/basicTaxonInfo" || !/^\d+$/.test(url.searchParams.get("taxon_no") || "")) return;
    const box = $("#toast"), link = document.createElement("a");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Открыть запись PBDB ";
    link.style.color = "inherit";
    link.style.textDecoration = "underline";
    box.replaceChildren(document.createTextNode("Запись PBDB пока нельзя надёжно сопоставить с древом. "), link);
    box.dataset.sourceWarning = "true";
    box.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => box.hidden = true, 12e3);
}

async function json(url, signal) {
    const r = await fetch(routeURL(url), {
        signal: signal
    });
    if (!r.ok) {
        if (r.status === 409) {
            let data;
            try {
                data = await r.json();
            } catch {}
            if (data?.requestedTaxonId && data?.source) {
                const error = new Error(data.error || "Неоднозначная запись PBDB");
                error.status = 409;
                error.source = data.source;
                throw error;
            }
        }
        throw Error("HTTP " + r.status);
    }
    return assetURLs(await r.json());
}

function descIds(id) {
    const n = nodeMap.get(id);
    return n ? [ id, ...n.children.flatMap(descIds) ] : [];
}

function ancestors(id) {
    const a = [];
    let n = nodeMap.get(id);
    while (n) {
        a.push(n.id);
        n = nodeMap.get(n.parent);
    }
    return a;
}

function color(n) {
    if (n.group) return groupMap.get(n.group)?.color || "#81988a";
    const child = n.children.map(id => nodeMap.get(id)).find(c => c.group);
    return child ? groupMap.get(child.group)?.color : "#95a69a";
}

function duration(s) {
    if (!Number.isFinite(s)) return "";
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = Math.floor(s % 60);
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0") : m + ":" + String(sec).padStart(2, "0");
}

function ageText(a, precision = 2) {
    if (a === 0) return "современность";
    if (a >= 1e3) return (a / 1e3).toLocaleString("ru-RU", {
        maximumFractionDigits: precision
    }) + " млрд лет";
    if (a < 1) return (a * 1e3).toLocaleString("ru-RU", {
        maximumFractionDigits: a < .01 ? 1 : 0
    }) + " тыс. лет";
    return a.toLocaleString("ru-RU", {
        maximumFractionDigits: a < 10 ? 1 : 0
    }) + " млн лет";
}

function ageShort(a) {
    return a >= 1e3 ? (a / 1e3).toLocaleString("ru-RU", {
        maximumFractionDigits: 1
    }) + " млрд" : a === 0 ? "Сейчас" : a < 1 ? (a * 1e3).toLocaleString("ru-RU", {
        maximumFractionDigits: 0
    }) + " тыс." : a.toLocaleString("ru-RU", {
        maximumFractionDigits: a < 10 ? 1 : 0
    }) + " млн";
}

const geometryEvidenceKeys = [ "extinct", "statusUnknown", "statusProvisional", "statusEvidenceReviewed", "referenceExtinct", "age", "layoutAge", "fossilOlder", "fossilYounger", "displayEndAge", "displayPositionMinAge", "lastOccurrenceOlderMa", "lastOccurrenceYoungerMa", "lastOccurrenceCount", "lastOccurrenceSource" ];

function geometryEvidenceKey(n) {
    return JSON.stringify(geometryEvidenceKeys.map(k => n[k]));
}

function refreshEvidenceGeometry(id) {
    if (!mapEngine) return;
    mapEngine.virtualCache?.clear();
    mapEngine.relayout(id);
}

function renderTaxonTiming(n) {
    const occurrence = lastOccurrence(n), range = Number.isFinite(n.fossilOlder) && Number.isFinite(n.fossilYounger) && n.fossilOlder >= n.fossilYounger && n.fossilYounger >= 0;
    let age = "";
    if (n.extinct) {
        if (range && !(occurrence && n.fossilOlder === occurrence.older && n.fossilYounger === occurrence.younger)) age = "<strong>Справочный диапазон находок</strong>" + esc(occurrenceRangeText({
            older: n.fossilOlder,
            younger: n.fossilYounger
        })) + "<small>Первая и последняя находки сами по себе не определяют даты возникновения и вымирания.</small>"; else if (!occurrence) age = "<strong>В нашей базе нет датировки находок</strong><small>Положение на карте условное. См. источник и пояснение ниже.</small>";
    } else if (n.age === 0) {
        age = n.statusUnknown || n.statusProvisional ? "<strong>Датировка развилки не установлена</strong><small>Нулевая отметка не подтверждает, что таксон существует сегодня; положение точки условное.</small>" : isClade(n) ? "<strong>В нашей базе нет датировки развилки</strong><small>Нулевая отметка свёрнутой ветви не является датой происхождения группы.</small>" : "<strong>Современная конечная ветвь</strong><small>Нулевая отметка исходного дерева не является датой возникновения вида.</small>";
    } else if (Number.isFinite(n.age) && n.age > 0) {
        age = "<strong>Расхождение представленных линий</strong>≈ " + esc(ageText(n.age)) + " назад";
        if (n.ageStudyCount > 1) age += "<small>Диапазон исходных оценок: " + esc(ageText(n.ageMin) + " – " + ageText(n.ageMax)) + "</small>";
        age += "<small>" + fmt(n.ageStudyCount) + " " + (n.ageStudyCount === 1 ? "исходное дерево" : "исходных деревьев") + " · медиана оценок</small>";
        if (n.ageSources?.length) {
            const study = n.ageSources[0].split("@");
            age += '<a href="https://tree.opentreeoflife.org/curator/study/view/' + encodeURIComponent(study[0]) + "?tab=trees&tree=" + encodeURIComponent(study[1]) + '" target="_blank" rel="noopener">Исходное исследование</a>';
        }
    } else age = "<strong>" + (n.firstRecord ? "Ранние известные представители" : "В нашей базе нет датировки развилки") + "</strong>" + (n.firstRecord ? "Около " + esc(ageText(n.firstRecord)) + " назад" : "Положение точки на временной шкале условное.") + "<small>Подробнее о датах: «О древе».</small>";
    if (occurrence) age += "<strong>Последний интервал находок PBDB</strong>" + esc(occurrenceRangeText(occurrence)) + "<small>Границы геологического интервала, а не дата вымирания." + (occurrence.younger === 0 ? " Нулевая граница не подтверждает современный статус." : "") + " Всего записей находок PBDB: " + fmt(occurrence.count) + '; они могут включать потомков группы.</small><a href="' + esc(occurrence.source) + '" target="_blank" rel="noopener">Источник PBDB</a>';
    $("#age-info").innerHTML = age;
    let note = [ n.note, n.topologyNote, n.placementNote ].filter(Boolean).join(" ").replaceAll("датировки находок уточняются", "датировки находок не заданы в источниках");
    const meaning = taxonMeaning(n);
    if (meaning) note += (note ? " " : "") + meaning;
    const relationWarning = placementWarningFor(n);
    if (relationWarning) note += (note ? " " : "") + relationWarning;
    const placement = timePlacementNote(n, mapEngine?.positions?.get(n.id), mapEngine?.geometry?.schematic);
    if (placement) note += (note ? " " : "") + placement;
    $("#science-note").hidden = !note;
    $("#science-note").textContent = note;
    const guide = $("#science-context-guide"), tab = [ "archaea", "bacteria", "eukaryotes", "plants", "cyanobacteria" ].includes(n.id) ? "cells" : [ "vertebrates", "tetrapods", "amphibians" ].includes(n.id) ? "tetrapods" : null;
    guide.hidden = !tab;
    guide.textContent = tab === "cells" ? "Схема: происхождение эукариот и пластид" : "Схема: ранние четвероногие и земноводные";
    guide.onclick = tab ? () => openScienceGuide(tab) : null;
}

function syncScalePicker() {
    const global = lens === "life";
    $(".scale-picker").hidden = !global;
    $("#scale-select").disabled = !global;
    $("#scale-select").value = timeMode;
}

function draw() {
    mapEngine?.setScope(lens, {
        fit: false
    });
    renderBreadcrumbs();
    syncScalePicker();
    syncOrientation();
}

function syncBranchDisplay() {
    $(".map-legend").hidden = allBranches;
    $(".map-legend span:nth-child(2)").hidden = allBranches;
    for (const b of $$("#branch-display button")) b.setAttribute("aria-pressed", String(b.dataset.branch === (allBranches ? "all" : wide ? "wide" : "compact")));
    syncExpandButton();
}

function syncOrientation() {
    for (const b of $$("#orientation-controls button")) b.setAttribute("aria-pressed", String(b.dataset.orientation === orientation));
    $(".gesture-hint").textContent = mapEngine?.geometry?.hasSelectionBranches || mapEngine?.geometry?.terminalWindow ? "Колесо: прокрутка списка · Ctrl + колесо: масштаб" : wide ? "Колесо: вверх и вниз · Shift + колесо: по времени · Ctrl + колесо: масштаб" : allBranches ? "Колесо: прокрутка · Ctrl + колесо: масштаб" : orientation === "vertical" ? "Колесо: прокрутка · Ctrl + колесо: масштаб" : "Колесо: масштаб · Shift + колесо: по горизонтали";
}

for (const b of $$("#orientation-controls button")) b.onclick = () => {
    orientation = b.dataset.orientation;
    mapEngine?.setOrientation(orientation);
    syncOrientation();
    persist();
};

function renderTaxonAsset(n) {
    const candidate = mapEngine ? mapEngine.displayAsset(n) : n.visualAsset, a = candidate && typeof candidate.file === "string" && candidate.file ? candidate : null, image = $("#taxon-image"), caption = $("#representative-caption"), credit = $("#image-credit"), missing = $("#image-availability");
    missing.textContent = "Для этой записи нет проверенного силуэта. Чужое изображение не подставляется.";
    if (a) {
        const expected = a.file, previous = image.getAttribute("src"), retryAt = Number(image.dataset.imageRetryAt || 0), failed = previous === expected && retryAt > Date.now(), retry = previous === expected && retryAt > 0 && !failed;
        image.dataset.assetFile = expected;
        image.alt = a.caption || "Силуэт: " + (a.name || n.name);
        image.title = image.alt;
        caption.textContent = a.caption || "На рисунке: " + (a.name || n.name);
        caption.hidden = a.assetKind === "exact" && !a.partial && !a.groupOnly && !n.extinct && !a.sourceName;
        renderImageCredit(credit, a);
        image.hidden = failed;
        missing.hidden = !failed;
        if (failed) {
            caption.hidden = true;
            credit.hidden = true;
            missing.textContent = "Силуэт временно недоступен.";
        }
        let expectedURL = "";
        try {
            expectedURL = new URL(expected, document.baseURI).href;
        } catch {}
        const isCurrent = () => image.dataset.assetFile === expected && (!expectedURL || !image.currentSrc || image.currentSrc === expectedURL);
        image.onload = () => {
            if (isCurrent()) {
                delete image.dataset.imageRetryAt;
                mapEngine?.clearImageFailure(expected);
            }
        };
        image.onerror = () => {
            if (!isCurrent()) return;
            image.dataset.imageRetryAt = String(Date.now() + 5 * 60 * 1e3);
            mapEngine?.markImageFailed(expected);
            image.hidden = true;
            caption.hidden = true;
            credit.hidden = true;
            missing.textContent = "Силуэт временно недоступен.";
            missing.hidden = false;
        };
        if (!failed && (previous !== expected || retry)) {
            delete image.dataset.imageRetryAt;
            if (retry) image.removeAttribute("src");
            image.src = expected;
        }
    } else {
        image.hidden = true;
        image.onload = null;
        image.onerror = null;
        image.removeAttribute("src");
        image.alt = "";
        image.title = "";
        delete image.dataset.assetFile;
        delete image.dataset.imageRetryAt;
        caption.hidden = true;
        caption.textContent = "";
        credit.hidden = true;
        credit.replaceChildren();
        missing.hidden = false;
    }
    $("#reference-status").textContent = referenceState(n);
    $("#reference-status").hidden = !$("#reference-status").textContent;
    const statusText = statusCardText(n);
    $("#status-info").textContent = statusText;
    $("#status-info").hidden = !statusText;
}

function updateReferences(n) {
    $("#taxon-name").textContent = n.name;
    $("#taxon-scientific").textContent = n.scientific;
    $("#taxon-summary").textContent = n.id === "conifers" ? "В использованной версии дерева запись Pinopsida объединена с другой и не содержит дочерних ветвей. Выберите одну из трёх ветвей ниже; это подборка для навигации, а не отдельная развилка общего предка. Видео о хвойных доступны в этой карточке." : n.summary || "Исследуйте родство этой группы и связанные с ней видео.";
    const links = [ n.topologySource ? {
        name: "Родство: исследование",
        url: n.topologySource
    } : null, n.synonymSource ? {
        name: "Проверка названия",
        url: n.synonymSource
    } : null, n.historicalTaxonomySource ? {
        name: "Историческая систематика: ICZN",
        url: n.historicalTaxonomySource
    } : null, n.statusSource ? {
        name: n.statusSource === n.mddUrl ? "MDD" : n.statusSource === n.avilistUrl ? "AviList v2026 (CC BY 4.0)" : n.statusSource === n.iucnUrl ? "МСОП: оценка" : "Статус: источник",
        url: n.statusSource
    } : null, n.avilistUrl && n.statusSource !== n.avilistUrl ? {
        name: "AviList v2026 (CC BY 4.0)",
        url: n.avilistUrl
    } : null, n.iucnDatasetUrl ? {
        name: "МСОП 2026-1 (CC BY 4.0)",
        url: n.iucnDatasetUrl
    } : null, n.avilistUrl || n.iucnDatasetUrl ? {
        name: "Лицензия: CC BY 4.0",
        url: "https://creativecommons.org/licenses/by/4.0/"
    } : null, n.birdlifeUrl ? {
        name: "BirdLife",
        url: n.birdlifeUrl
    } : null, n.antropogenez ? {
        name: "Антропогенез.ру",
        url: n.antropogenez
    } : null, n.wiki ? {
        name: n.wikiLanguage === "en" ? "Википедия (EN)" : n.wiki?.includes("/w/index.php") ? "Поиск в Википедии" : "Википедия",
        url: n.wiki,
        search: n.wiki?.includes("/w/index.php")
    } : null, n.source ? {
        name: n.sourceLabel || (n.pbdbId ? "PBDB: находки" : "Научный источник"),
        url: n.source
    } : null, n.reptileUrl ? {
        name: "Reptile Database",
        url: n.reptileUrl
    } : null, n.mddUrl ? {
        name: "MDD",
        url: n.mddUrl
    } : null, n.ott ? {
        name: "OpenTree",
        url: "https://tree.opentreeoflife.org/taxonomy/browse?id=" + n.ott
    } : null, ...taxonSources(n) ].filter(Boolean);
    $("#source-links").innerHTML = [ ...new Map(links.map(l => [ l.url, l ])).values() ].map(l => {
        const key = l.name.includes("Википедия") ? "wikipedia" : l.name === "OpenTree" ? "opentree" : l.name === "Антропогенез.ру" ? "antropogenez" : l.name.includes("PBDB") ? "pbdb" : l.name === "MDD" ? "mdd" : l.name === "Reptile Database" ? "reptile" : "source";
        return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener"' + (l.search ? ' title="Поиск по научному названию; точная карточка не сопоставлена"' : "") + '><img src="' + esc(assetURL(data.meta.sourceIcons?.[key] || "/assets/source-icons/" + (key === "source" ? "source.svg" : key + ".ico"))) + '" alt="" width="18" height="18">' + esc(l.name) + "</a>";
    }).join("");
    renderTaxonAsset(n);
}

async function pollReferences(ids, attempt = 0) {
    if (!ids.length || attempt > 8) return;
    try {
        const r = await json("/api/references?ids=" + ids.join(","));
        const pending = [];
        let changed = null, selectedUpdated = false;
        for (const detail of r.nodes) {
            const n = nodeMap.get(detail.id);
            if (!n) continue;
            const before = geometryEvidenceKey(n), {children: children, parent: parent, ...reference} = detail;
            mergeReviewedStatus(n, reference);
            Object.assign(n, reference);
            if (before !== geometryEvidenceKey(n) && !changed) changed = n.id;
            if (selected === n.id) selectedUpdated = true;
            if (detail.referencePending) pending.push(n.id);
        }
        if (changed) refreshEvidenceGeometry(changed); else mapEngine?.requestRender();
        if (selectedUpdated && nodeMap.has(selected)) {
            updateReferences(nodeMap.get(selected));
            renderTaxonTiming(nodeMap.get(selected));
        }
        if (pending.length) setTimeout(() => pollReferences(pending, attempt + 1), 4e3);
    } catch {}
}

let shortcutSerial = 0;

async function openShortcut(id, cardOnly = false) {
    const serial = ++shortcutSerial;
    try {
        let n = nodeMap.get(id);
        if (!n) {
            n = await json("/api/taxon?id=" + encodeURIComponent(id));
            if (serial !== shortcutSerial) return;
            if (!n || n.id !== id || n.hidden) throw Error("Некорректная запись");
            nodeMap.set(n.id, n);
        }
        if (serial !== shortcutSerial) return;
        if (cardOnly) selectTaxon(id); else focusGroup(id);
    } catch {
        if (serial === shortcutSerial) toast("Не удалось загрузить ветвь. Попробуйте ещё раз.");
    }
}

function setScienceTab(name) {
    for (const b of $$("[data-science-tab]")) {
        const active = b.dataset.scienceTab === name;
        b.setAttribute("aria-selected", String(active));
        b.tabIndex = active ? 0 : -1;
    }
    for (const panel of $$("[data-science-panel]")) panel.hidden = panel.dataset.sciencePanel !== name;
}

function openScienceGuide(name = "cells") {
    setScienceTab(name);
    const dialog = $("#science-guide");
    if (!dialog.open) dialog.showModal();
}

for (const b of $$("[data-science-tab]")) {
    b.onclick = () => setScienceTab(b.dataset.scienceTab);
    b.onkeydown = e => {
        if (![ "ArrowLeft", "ArrowRight", "Home", "End" ].includes(e.key)) return;
        e.preventDefault();
        const tabs = $$("[data-science-tab]"), index = tabs.indexOf(b), next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        setScienceTab(tabs[next].dataset.scienceTab);
        tabs[next].focus();
    };
}

for (const b of $$("[data-science-focus]")) b.onclick = () => {
    $("#science-guide").close();
    openShortcut(b.dataset.scienceFocus);
};

function renderGroupNavigation() {
    const nav = $("#group-key");
    nav.replaceChildren();
    const life = document.createElement("button");
    life.dataset.focus = "life";
    life.textContent = "Вся жизнь";
    life.onclick = () => focusGroup("life");
    nav.append(life);
    const guide = document.createElement("button");
    guide.type = "button";
    guide.className = "science-guide-nav";
    guide.textContent = "Научные схемы";
    guide.title = "Эндосимбиоз, пластиды и ранние четвероногие";
    guide.onclick = () => openScienceGuide();
    nav.append(guide);
    for (const group of navigationGroups(nodeMap)) {
        const label = document.createElement("label");
        label.className = "group-picker";
        label.dataset.root = group.root || "";
        label.dataset.relatedRoots = (group.relatedRoots || []).join(",");
        const select = document.createElement("select");
        select.id = group.id === "micro" ? "micro-focus" : "focus-" + group.id;
        select.setAttribute("aria-label", group.title);
        select.title = group.id === "conifers" ? "Хвойные — навигационная подборка отдельных ветвей" : group.title + " — приблизить группу";
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = group.title;
        placeholder.disabled = true;
        placeholder.selected = true;
        select.append(placeholder);
        for (const n of group.options) {
            const option = document.createElement("option");
            option.value = n.id;
            option.dataset.cardOnly = String(!!n.cardOnly);
            option.textContent = n.id === group.root ? "Вся группа: " + group.title : n.name;
            select.append(option);
        }
        select.onchange = () => {
            const option = select.selectedOptions[0], id = option?.value;
            if (id) openShortcut(id, option.dataset.cardOnly === "true");
            select.value = "";
        };
        label.append(select);
        nav.append(label);
    }
}

async function preparedChildren(id, offset) {
    const result = await json("/api/children?" + new URLSearchParams({
        id: id,
        offset: String(offset),
        limit: "70"
    }));
    for (const n of result.nodes) {
        if (n.name) n.name = n.name.charAt(0).toLocaleUpperCase("ru-RU") + n.name.slice(1);
        n.extinct = extinctAfterReference(n);
    }
    return result;
}

function openBranch(id) {
    if (!nodeMap.has(id)) return;
    allBranches = true;
    wide = false;
    mapEngine.setWide(false);
    mapEngine.setAllBranches(true);
    focusGroup(id, false);
    syncBranchDisplay();
    syncOrientation();
    updateTotals();
    persist();
}

async function resetMap() {
    selectionCatalog.reset();
    routingStyle = "step";
    $("#routing-style").value = routingStyle;
    mapEngine?.setRoutingStyle(routingStyle);
    wide = false;
    allBranches = false;
    mapEngine?.setWide(false);
    mapEngine?.setAllBranches(false);
    syncBranchDisplay();
    searchSerial++;
    clearTimeout(searchTimer);
    $("#taxon-search").value = "";
    $("#search-results").hidden = true;
    $("#taxon-search").setAttribute("aria-expanded", "false");
    $("#section-filter").value = "";
    $("#channel-filter").value = "";
    $("#video-sort").value = "engagement";
    $("#include-descendants").checked = true;
    emphasis = false;
    $("#video-mode").value = "all";
    videoMode = "all";
    mapEngine.setVideoMode("all", $("#section-filter").value);
    closeTaxon(false);
    focusGroup("life", false);
    timeMode = "expanded";
    mapEngine.setTimeMode(timeMode);
    draw();
    mapEngine.fit();
    await refreshCounts();
    writeHash();
    persist();
}

function fit() {
    mapEngine?.fit();
}

function paint() {
    if (!mapEngine) return;
    for (const n of nodeMap.values()) if (counts[n.id] !== undefined) n.videoCount = counts[n.id];
    mapEngine.select(selected, emphasis);
}

function updateTransform() {
    mapEngine?.requestRender();
}

function renderAxis() {
    mapEngine?.renderAxis();
}

function renderBreadcrumbs() {
    for (const b of $$("#group-key button[data-focus]")) b.setAttribute("aria-current", b.dataset.focus === lens ? "true" : "false");
    for (const label of $$("#group-key .group-picker")) {
        const lineage = mapEngine?.lineages?.get(lens), ids = lineage?.complete ? lineage.nodes.map(n => n.id) : ancestors(lens), roots = [ label.dataset.root, ...(label.dataset.relatedRoots || "").split(",") ].filter(Boolean);
        label.dataset.active = String(roots.some(id => ids.includes(id)));
    }
    const lineage = mapEngine?.lineages?.get(lens), path = lineage?.complete ? lineage.nodes.filter(n => !n.hidden) : ancestors(lens).reverse().map(id => nodeMap.get(id)).filter(n => !n.hidden), labels = lineageLabels(mobile() ? [ ...path ].reverse() : path), buttons = labels.map((n, i) => (i ? '<span aria-hidden="true">›</span>' : "") + '<button data-focus="' + esc(n.id) + '" data-taxon="' + esc(n.id) + '" title="' + esc(n.title) + '"><span>' + esc(n.id === "life" && lens === "life" ? "Вся жизнь" : n.name) + "</span>" + (n.rankHint ? "<small>" + esc(n.rankHint) + "</small>" : "") + "</button>").join("");
    const host = $("#breadcrumbs"), pathKey = lens + "|" + mobile() + "|" + path.map(n => n.id + ":" + n.name + ":" + n.scientific + ":" + n.rank).join("|");
    if (host.dataset.pathKey !== pathKey) {
        const old = host.querySelector("details"), keepOpen = old?.dataset.scope === lens && old.open;
        host.dataset.pathKey = pathKey;
        host.innerHTML = path.length > 1 ? '<details class="ancestry-breadcrumbs" data-scope="' + esc(lens) + '"' + (!mobile() || keepOpen ? " open" : "") + "><summary>" + esc(path[0].name) + " → " + esc(path.at(-1).name) + '</summary><nav class="ancestry-path" aria-label="Путь родства до клеточной жизни">' + buttons + "</nav></details>" : buttons;
        const summary = host.querySelector("summary");
        if (summary) summary.onclick = e => {
            e.preventDefault();
            const details = summary.parentElement;
            details.open = !details.open;
            if (details.open && mobile()) host.querySelector(".ancestry-path").style.maxHeight = Math.max(110, innerHeight - summary.getBoundingClientRect().bottom - 18) + "px";
        };
        for (const b of host.querySelectorAll("button")) {
            b.onclick = () => focusGroup(b.dataset.focus);
            b.onmouseenter = b.onfocus = () => mapEngine?.hoverTaxon(b.dataset.taxon);
            b.onmouseleave = b.onblur = () => mapEngine?.hoverTaxon(null);
        }
    }
    if ($("#group-focus")) {
        if (!$('#group-focus option[value="' + lens + '"]')) {
            const o = document.createElement("option");
            o.value = lens;
            o.textContent = nodeMap.get(lens).name;
            $("#group-focus").append(o);
        }
        $("#group-focus").value = lens;
    }
    $("#map-range").textContent = lens === "life" ? "Вся история клеточной жизни" : focusTitles[lens] || nodeMap.get(lens).name;
}

function writeHash() {
    const p = new URLSearchParams;
    if (lens !== "life") p.set("group", lens);
    if (selected) p.set("taxon", selected);
    history.replaceState(null, "", location.pathname + location.search + (p.size ? "#" + p.toString() : ""));
}

function syncSelectionSearch() {
    const host = $("#selection-map-search"), input = $("#selection-search"), status = $("#selection-load-status");
    if (!host) return;
    const filtered = selectionCatalog.branches.enabled && videoMode === "only";
    if (filtered) {
        status.dataset.visibilityNotice = "true";
        status.hidden = false;
        status.textContent = "Отбор скрыт фильтром видео";
    } else if (status.dataset.visibilityNotice) {
        delete status.dataset.visibilityNotice;
        status.hidden = true;
        status.textContent = "";
    }
    const open = selectionCatalog.branches.enabled && !filtered && [ ...selectionCatalog.branches.open ].some(id => id.startsWith("selection:group:" + lens + ":"));
    host.hidden = !open;
    if (open && input.dataset.scope !== lens) {
        input.dataset.scope = lens;
        input.value = selectionCatalog.branches.queries.get(lens) || "";
    }
}

let selectionSearchTimer;

$("#selection-search").addEventListener("input", e => {
    const scope = lens, value = e.target.value;
    clearTimeout(selectionSearchTimer);
    selectionSearchTimer = setTimeout(() => {
        if (scope !== lens) return;
        selectionCatalog.branches.setQuery(scope, value);
        mapEngine.selectionViewport = null;
        refreshSelectionCanvas();
    }, 120);
});

function refreshSelectionCanvas(anchorId = null) {
    const old = anchorId && mapEngine.positions.get(anchorId), screen = old ? mapEngine.point(old) : null;
    mapEngine.relayout();
    if (!mapEngine.allBranches) mapEngine.laneStretch = Math.max(mapEngine.laneStretch || 1, (mapEngine.orientation === "vertical" ? 140 : 28) / (Math.max(.001, mapEngine.scale) * 90));
    mapEngine.setSpace();
    const anchor = anchorId && mapEngine.positions.get(anchorId), group = [ ...mapEngine.positions.values() ].find(p => p.n.selectionType === "group" && p.children.length);
    if (anchor && screen) mapEngine.center(anchor.x, anchor.y, screen.x, screen.y); else if (group) {
        const first = mapEngine.positions.get(group.children[0]) || group;
        const horizontal = mapEngine.orientation === "horizontal";
        mapEngine.center((group.x + first.x) / 2, first.y, horizontal ? mapEngine.width * .45 : 110, horizontal ? 110 : mapEngine.height * .55);
    }
    syncSelectionSearch();
    syncOrientation();
    mapEngine.requestRender();
}

function activateSelection(id) {
    const action = selectionCatalog.branches.activate(id);
    if (!action) return;
    const old = $("#selection-popover");
    if (old) old.remove();
    if (action.changed) {
        if (mobile() && $("#inspector").classList.contains("open")) closeTaxon(false);
        syncSelectionSearch();
        refreshSelectionCanvas(action.anchorId || null);
        return;
    }
    if (!action.record) return;
    const row = action.record, box = document.createElement("div");
    box.id = "selection-popover";
    box.className = "selection-popover";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Сведения о записи отбора");
    const close = document.createElement("button");
    close.type = "button";
    close.className = "selection-popover-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Закрыть");
    close.onclick = () => box.remove();
    const title = document.createElement("strong");
    title.textContent = row.name;
    const note = document.createElement("p");
    note.textContent = (row.kind === "breeds" ? "Порода или группа пород" : "Сорт") + " · " + row.scientific + ". Классификация не показывает дату или родословную." + (row.meta?.registryDeleted ? " В архивной выгрузке запись удалена из реестра; это не означает исчезновения сорта." : row.id.startsWith("EUP-") ? " Это архивная запись, её текущий регистрационный статус не установлен." : "");
    const a = document.createElement("a");
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const eu = row.id.startsWith("EUV23-") ? "eu_vegetables_2023" : row.id.startsWith("EUA23-") ? "eu_agriculture_2023" : row.id.startsWith("EUP-") ? "eu_open_data" : null, wd = row.id.startsWith("WD-"), uk = row.id.startsWith("UK-");
    a.href = wd ? "https://www.wikidata.org/wiki/" + row.id.slice(3) : uk ? selectionCatalog.branches.catalog.sources.uk_fangr.url : row.kind === "breeds" ? "https://purl.obolibrary.org/obo/VBO_" + row.id : eu ? selectionCatalog.branches.catalog.sources[eu].url : "https://www.ams.usda.gov/services/plant-variety-protection/application-status";
    a.textContent = wd ? "Источник: Wikidata · CC0" : uk ? "Источник: FAnGR, Великобритания · OGL" : row.kind === "breeds" ? "Источник: VBO " + row.id : eu === "eu_open_data" ? "Источник: открытая выгрузка Еврокомиссии · № " + row.id.slice(4) : eu ? "Источник: Европейская комиссия, каталог 2023 · CC BY 4.0" : "Источник: USDA, № " + row.id;
    box.append(close, title, note, a);
    $("#map").append(box);
    close.focus();
}

function focusGroup(id, select = true) {
    if (selectionCatalog.branches.isNode(id)) {
        activateSelection(id);
        return;
    }
    if (!nodeMap.has(id)) return;
    dismissSourceWarning();
    shortcutSerial++;
    lens = id;
    draw();
    syncSelectionSearch();
    mapEngine.home({
        automatic: true
    });
    if (select && id !== "life") selectTaxon(id, {
        openBranch: true
    });
    if (id === "life") {
        closeTaxon(false);
    }
    const target = nodeMap.get(id);
    if (target) syncExpandButton();
    if (target && selectionCatalog.branches.count(target) && videoMode !== "only") refreshSelectionCanvas();
    writeHash();
    persist();
}

function selectTaxon(id, options = {}) {
    if (selectionCatalog.branches.isNode(id)) {
        activateSelection(id);
        return;
    }
    const n = nodeMap.get(id);
    if (!n || n.hidden) return;
    dismissSourceWarning();
    shortcutSerial++;
    selected = id;
    $("#intro-panel").hidden = true;
    $("#taxon-panel").hidden = false;
    $("#inspector").classList.add("open");
    $("#mobile-shade").hidden = !mobile();
    $("#inspector").scrollTop = 0;
    selectionCatalog.refresh();
    $("#taxon-rank").textContent = (n.extinct ? "Ископаемая группа · " : "") + (rankNames[n.rank] || "Эволюционная группа");
    $("#taxon-name").textContent = n.name;
    $("#taxon-scientific").textContent = n.scientific;
    $("#taxon-summary").textContent = n.summary || "Исследуйте положение этой группы на древе и связанные с ней видео.";
    updateReferences(n);
    let coniferLinks = $("#conifer-shortcuts");
    if (!coniferLinks) {
        coniferLinks = document.createElement("div");
        coniferLinks.id = "conifer-shortcuts";
        coniferLinks.className = "taxon-actions";
        $("#taxon-summary").after(coniferLinks);
    }
    coniferLinks.replaceChildren();
    coniferLinks.hidden = n.id !== "conifers";
    if (n.id === "conifers") for (const choice of coniferChoices.slice(1)) {
        const b = document.createElement("button");
        b.className = "secondary";
        b.type = "button";
        b.textContent = choice.name;
        b.onclick = () => openShortcut(choice.id);
        coniferLinks.append(b);
    }
    renderTaxonTiming(n);
    $("#focus-taxon").hidden = n.id === "conifers";
    $("#focus-taxon").onclick = () => focusGroup(n.id, false);
    $("#expand-taxon").hidden = !(n.ott || n.pbdbId || n.childCount > 0);
    syncExpandButton();
    $("#expand-taxon").onclick = () => openBranch(n.id);
    $("#share-taxon").textContent = "Ссылка на " + (n.rank === "species" ? "вид" : "группу");
    $("#share-taxon").onclick = async () => {
        writeHash();
        try {
            await navigator.clipboard.writeText(location.href);
            toast("Ссылка скопирована");
        } catch {
            toast("Ссылка на выбранную группу находится в адресной строке");
        }
    };
    paint();
    updateTransform();
    writeHash();
    persist();
    loadVideos(false);
    if (!n.referenceReady && n.sourceKind && !options.referenceUpdated) {
        n.referenceReady = true;
        json("/api/taxon?id=" + encodeURIComponent(id)).then(detail => {
            const before = geometryEvidenceKey(n), {children: children, parent: parent, ...reference} = detail;
            Object.assign(n, reference);
            if (before !== geometryEvidenceKey(n)) refreshEvidenceGeometry(id); else mapEngine?.requestRender();
            if (selected === id) {
                updateReferences(n);
                renderTaxonTiming(n);
            }
            if (detail.referencePending) pollReferences([ id ]);
        }).catch(() => {});
    }
    if (options.openBranch && (hasDescendants(n) || selectionCatalog.branches.count(n))) focusGroup(n.id, false);
    if (options.focus) focusGroup(id, false);
}

function syncExpandButton() {
    const n = nodeMap?.get(selected);
    if (!n) return;
    const batch = allBranches ? mapEngine?.virtualBatch : mapEngine?.overviewBatch, b = $("#expand-taxon"), p = mapEngine?.positions?.get(n.id)?.n || n, scoped = batch?.scopeId === n.id, total = scoped ? batch.total : Number.isFinite(p.descendantTotal) ? p.descendantTotal + 1 : Number.isFinite(p.virtualEnd - p.virtualStart) ? p.virtualEnd - p.virtualStart : null, shown = scoped ? [ ...mapEngine.positions.values() ].filter(p => !p.n.hidden && !p.contextAncestor && !p.n.selectionBranch).length : null;
    const leaf = !hasDescendants(p);
    b.hidden = allBranches || leaf;
    b.disabled = false;
    b.textContent = scoped && batch?.overviewComplete && !mapEngine?.familyLimited ? "Открыть подробную карту" : "Раскрыть всю группу";
    const recordNote = isSpecies(n) && hasDescendants(p) ? " Под видом могут находиться подвиды, штаммы и исторические названия из справочника; это не новые виды." : "";
    $("#branch-coverage").textContent = (mapEngine?.container?.dataset.loadingWindow ? "Загружаем подгруппы…" + (total !== null ? " В справочнике " + fmt(total) + " записей." : "") : leaf ? "В этой записи нет дочерних таксонов в справочнике." : scoped && mapEngine?.geometry?.terminalWindow ? "Ближайших записей: " + fmt(mapEngine.geometry.terminalWindow.total) + ". Прокручивайте список; вложенные ветви открываются при выборе." : allBranches ? batch?.empty ? "В этой области нет сопоставленных видео." : "Все " + fmt(total ?? batch?.total) + " доступных записей включены; подгружается видимый участок." : scoped ? batch.overviewComplete && !mapEngine?.familyLimited ? "Все отображаемые ветви показаны. В справочнике " + fmt(total) + " записей, включая исторические и служебные названия." : "В обзоре " + fmt(shown) + " из " + fmt(total) + " именованных записей. Остальные доступны в подробной карте." : total !== null ? "В ветви " + fmt(total) + " именованных записей." + (p.overviewRemaining > 0 ? " Не показано в обзоре: " + fmt(p.overviewRemaining) + "." : "") : "Выберите эту ветвь, чтобы увидеть её подгруппы.") + recordNote;
}

function closeTaxon(changeHash = true) {
    $("#selection-popover")?.remove();
    selected = null;
    $("#intro-panel").hidden = false;
    $("#taxon-panel").hidden = true;
    $("#inspector").classList.remove("open");
    $("#mobile-shade").hidden = true;
    selectionCatalog.refresh();
    videoAbort?.abort();
    paint();
    updateTransform();
    if (changeHash) writeHash();
}

async function loadVideos(append = false) {
    if (!selected || append && ($("#more-videos").disabled || $("#more-videos").hidden)) return;
    const selectedId = selected;
    videoAbort?.abort();
    videoAbort = new AbortController;
    const serial = ++videoSerial;
    if (!append) {
        delete $("#more-videos").dataset.autoPaused;
        $("#more-videos").textContent = "Ещё видео";
        videoOffset = 0;
        viewVideos.clear();
        $("#video-list").innerHTML = '<div class="skeleton-row"></div><div class="skeleton-row"></div><div class="skeleton-row"></div>';
        $("#more-videos").hidden = true;
    }
    const params = new URLSearchParams({
        taxon: selectedId,
        descendants: $("#include-descendants").checked ? "1" : "0",
        sort: $("#video-sort").value,
        section: $("#section-filter").value,
        channel: $("#channel-filter").value,
        offset: String(videoOffset),
        limit: "18"
    });
    $("#more-videos").disabled = true;
    try {
        const result = await json("/api/videos?" + params, videoAbort.signal);
        if (serial !== videoSerial || selectedId !== selected) return;
        if (!append) $("#video-list").innerHTML = "";
        counts[selectedId] = result.total;
        nodeMap.get(selectedId).videoCount = result.total;
        nodeMap.get(selectedId).directVideoCount = directCounts[selectedId] ?? (result.aggregation === "direct" ? result.total : result.direct);
        paint();
        $("#include-descendants").closest("label").hidden = result.aggregation === "direct";
        $("#video-count").textContent = fmt(result.total) + " · " + fmt(result.authors) + " " + (result.authors === 1 ? "канал" : "каналов");
        if (!result.total) $("#video-list").innerHTML = '<p class="empty-videos">Для этой группы пока нет тематических видео. Выберите более конкретную ветвь или другой раздел каналов.</p>';
        for (const v of result.videos) {
            if (viewVideos.has(v.id)) continue;
            viewVideos.set(v.id, v);
            const article = document.createElement("article");
            article.className = "video-card";
            article.dataset.video = v.id;
            const year = v.publishedAt ? String(v.publishedAt).slice(0, 4) : "";
            article.innerHTML = '<button class="video-play video-thumb" aria-label="Смотреть: ' + esc(v.title) + " " + esc(duration(v.duration)) + '"><img src="' + esc(v.thumbnail) + '" alt="" loading="lazy" decoding="async"><span class="duration">' + esc(duration(v.duration)) + '</span></button><div class="video-info"><button class="video-title video-play">' + esc(v.title) + '</button><a class="video-channel" href="' + esc(v.channelUrl || "https://scitopus.com/channels/" + v.channelId) + '" target="_blank" rel="noopener">' + (v.avatar ? '<img class="channel-avatar" src="' + esc(v.avatar) + '" alt="" loading="lazy" decoding="async">' : '<span class="avatar-initial" aria-hidden="true">' + esc(v.channel.slice(0, 1)) + "</span>") + "<span>" + esc(v.channel) + '</span></a><div class="video-meta">' + (year ? esc(year) + " <span>·</span> " : "") + '<span class="views-eye" aria-hidden="true">👁︎</span> ' + compact(v.views) + "</div></div>";
            article.querySelectorAll(".video-play").forEach(b => b.onclick = () => playVideo(v));
            article.querySelectorAll(".channel-avatar").forEach(img => img.onerror = () => img.hidden = true);
            $("#video-list").append(article);
        }
        videoOffset = result.nextOffset;
        delete $("#more-videos").dataset.autoPaused;
        $("#more-videos").textContent = "Ещё видео";
        $("#more-videos").hidden = !result.hasMore;
    } catch (e) {
        if (e.name !== "AbortError" && serial === videoSerial) {
            $("#more-videos").dataset.autoPaused = "true";
            if (append) {
                $("#more-videos").textContent = "Повторить загрузку";
                return;
            }
            $("#video-list").innerHTML = '<p class="empty-videos">Не удалось загрузить видео. <button id="retry-videos" class="quiet">Повторить</button></p>';
            $("#retry-videos").onclick = () => loadVideos(false);
        }
    } finally {
        if (serial === videoSerial) {
            $("#more-videos").disabled = false;
            autoVideoPages.check();
        }
    }
}

function playVideo(v) {
    $("#player-title").textContent = v.title;
    $("#player-author-name").textContent = v.channel;
    $("#player-author").href = v.channelUrl || "https://scitopus.com/channels/" + encodeURIComponent(v.channelId);
    const avatar = $("#player-avatar");
    avatar.hidden = !v.avatar;
    if (v.avatar) avatar.src = v.avatar; else avatar.removeAttribute("src");
    avatar.onerror = () => avatar.hidden = true;
    $("#youtube-link").href = "https://www.youtube.com/watch?v=" + encodeURIComponent(v.id);
    const iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(v.id) + "?autoplay=1&playsinline=1&rel=0";
    iframe.title = v.title;
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    $("#player-frame").replaceChildren(iframe);
    $("#player-dialog").showModal();
}

$("#player-dialog").addEventListener("close", () => $("#player-frame").replaceChildren());

$$("[data-close-dialog]").forEach(b => b.onclick = () => b.closest("dialog").close());

$$("dialog").forEach(d => d.addEventListener("click", e => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
}));

$("#about-button").onclick = () => {
    buildSources();
    $("#about-dialog").showModal();
};

$("#help-button").onclick = () => $("#help-dialog").showModal();

$("#close-taxon").onclick = () => closeTaxon();

$("#mobile-shade").onclick = () => closeTaxon();

$("#more-videos").onclick = () => {
    delete $("#more-videos").dataset.autoPaused;
    loadVideos(true);
};

const autoVideoPages = new AutoVideoPages({
    root: $("#inspector"),
    target: $("#more-videos"),
    load: () => loadVideos(true)
});

for (const id of [ "include-descendants", "video-sort", "channel-filter" ]) $("#" + id).onchange = () => {
    persist();
    loadVideos(false);
};

$("#video-mode").value = videoMode;

$("#video-mode").onchange = () => {
    videoMode = $("#video-mode").value;
    emphasis = videoMode === "highlight";
    mapEngine.setVideoMode(videoMode, $("#section-filter").value);
    syncSelectionSearch();
    syncOrientation();
    paint();
    persist();
};

$("#section-filter").onchange = async () => {
    persist();
    await refreshCounts();
    mapEngine.setVideoMode(videoMode, $("#section-filter").value, true);
    if (selected) loadVideos(false);
};

function syncOverviewCount() {
    if (mapEngine?.scope !== "life" || mapEngine?.allBranches || mapEngine?.videoMode !== "all" || !mapEngine?.familyLimited) return;
    const next = Number(mapEngine.container.dataset.scopeNodes);
    if (Number.isFinite(next) && next > 0 && next !== compactOverviewCount) {
        compactOverviewCount = next;
        updateTotals();
    }
}

function updateTotals(channels = data?.meta.matchedChannels) {
    if (!data) return;
    const total = fullTreeMeta?.expanded?.namedRecords || mapEngine?.virtualBatch?.globalTotal || data.meta.fullTreeRows || data.meta.taxa;
    data.meta.fullTreeRows = total;
    const title = (compactOverviewCount ? "В компактном обзоре: " + fmt(compactOverviewCount) + " узлов. " : "") + "В обзоре показаны выбранные крупные группы и их родительские связи; подробные ветви открываются при выборе. Полный индекс содержит записи разных рангов, включая исторические имена и подвиды.";
    $("#totals").innerHTML = '<span title="' + esc(title) + '" tabindex="0"><strong>' + fmt(total) + "</strong>записей в древе</span><span><strong>" + String(data.meta.matchedVideos) + "</strong>видео</span><span><strong>" + fmt(channels) + "</strong>" + plural(channels, "канал", "канала", "каналов") + "</span>";
}

async function refreshCounts() {
    const p = new URLSearchParams({
        section: $("#section-filter").value
    });
    try {
        const r = await json("/api/counts?" + p);
        counts = r.counts;
        directCounts = r.directCounts || {};
        for (const n of nodeMap.values()) if (directCounts[n.id] !== undefined) n.directVideoCount = directCounts[n.id];
        paint();
        updateTransform();
        renderRoutes();
        const channelCount = r.channelCount ?? data.meta.matchedChannels;
        updateTotals(channelCount);
    } catch {
        toast("Не удалось обновить счётчики");
    }
}

function renderRoutes() {
    if (mobile()) {
        $("#route-list").replaceChildren();
        return;
    }
    const routes = [ "dinosaurs", "hominids", "mammals", "arthropods", "plants", "fungi" ];
    $("#route-list").innerHTML = routes.map(id => {
        const n = nodeMap.get(id);
        const icon = n.visualAsset;
        return '<button data-focus="' + id + '">' + (icon ? '<img src="' + esc(icon.file) + '" alt="">' : "<span></span>") + "<span>" + esc(focusTitles[id]) + "<small>" + fmt(counts[id] ?? n.videoCount) + " видео</small></span><b>›</b></button>";
    }).join("");
    $("#route-list").querySelectorAll("img").forEach(img => img.onerror = () => {
        mapEngine?.markImageFailed(img.src);
        img.hidden = true;
    });
    $("#route-list").querySelectorAll("button").forEach(b => b.onclick = () => focusGroup(b.dataset.focus));
}

function showSearch(list, q) {
    const box = $("#search-results");
    box.innerHTML = list.length ? list.slice(0, 12).map(n => {
        const a = n.visualAsset, show = a?.file && !mapEngine?.imageFailed(a.file);
        return '<button type="button" role="option" data-id="' + esc(n.id) + '">' + (show ? '<img src="' + esc(a.file) + '" alt="">' : "") + "<span>" + esc(n.name) + "<small>" + esc(n.scientific) + (n.searchSourceLabel ? " · " + esc(n.searchSourceLabel) : "") + '</small></span><span class="search-count">' + (counts[n.id] ? compact(counts[n.id]) : "") + "</span></button>";
    }).join("") : '<div class="empty-search">В справочнике нет такого названия. Попробуйте научное название.</div>';
    box.hidden = false;
    $("#taxon-search").setAttribute("aria-expanded", "true");
    box.querySelectorAll("img").forEach(img => img.onerror = () => {
        mapEngine?.markImageFailed(img.src);
        img.hidden = true;
    });
    box.querySelectorAll("button").forEach(b => b.onclick = () => chooseSearch(b.dataset.id));
}

function renderSearch() {
    const q = norm($("#taxon-search").value), box = $("#search-results"), serial = ++searchSerial;
    clearTimeout(searchTimer);
    if (!q) {
        box.hidden = true;
        $("#taxon-search").setAttribute("aria-expanded", "false");
        return;
    }
    const local = [ ...nodeMap.values() ].filter(n => !n.hidden && norm(n.name + " " + n.scientific).includes(q)).sort((a, b) => Number(norm(b.name).startsWith(q)) - Number(norm(a.name).startsWith(q)) || (counts[b.id] ?? b.videoCount) - (counts[a.id] ?? a.videoCount));
    showSearch(local, q);
    if (!local.length) box.innerHTML = '<div class="empty-search">Ищем в полном справочнике…</div>';
    if (q.length < 2) return;
    searchTimer = setTimeout(async () => {
        try {
            const r = await json("/api/search?q=" + encodeURIComponent(q));
            if (serial !== searchSerial) return;
            for (const n of r.nodes) if (!nodeMap.has(n.id)) nodeMap.set(n.id, {
                ...n,
                name: n.name.charAt(0).toLocaleUpperCase("ru-RU") + n.name.slice(1)
            });
            const merged = [ ...new Map([ ...local, ...r.nodes ].map(n => [ n.id, n ])).values() ];
            showSearch(merged, q);
        } catch {}
    }, 180);
}

function chooseSearch(id) {
    searchSerial++;
    clearTimeout(searchTimer);
    $("#taxon-search").value = "";
    $("#search-results").hidden = true;
    $("#taxon-search").setAttribute("aria-expanded", "false");
    const n = nodeMap.get(id);
    const parent = n.children.length > 2 || !n.parent ? id : n.parent;
    focusGroup(parent || id, false);
    selectTaxon(id, {
        openBranch: true
    });
}

$("#taxon-search").oninput = () => {
    renderSearch();
    syncReset();
};

$("#taxon-search").onkeydown = e => {
    if (e.key === "ArrowDown") {
        $("#search-results button")?.focus();
        e.preventDefault();
    }
    if (e.key === "Enter") {
        const first = $("#search-results button");
        if (first) chooseSearch(first.dataset.id);
    }
    if (e.key === "Escape") {
        $("#search-results").hidden = true;
        $("#taxon-search").setAttribute("aria-expanded", "false");
    }
};

$("#search-results").onkeydown = e => {
    const buttons = [ ...$("#search-results").querySelectorAll("button") ], i = buttons.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
        buttons[Math.min(buttons.length - 1, i + 1)]?.focus();
        e.preventDefault();
    }
    if (e.key === "ArrowUp") {
        buttons[Math.max(0, i - 1)]?.focus();
        e.preventDefault();
    }
    if (e.key === "Escape") {
        $("#search-results").hidden = true;
        $("#taxon-search").focus();
    }
};

document.addEventListener("click", e => {
    if (!e.target.closest(".search-wrap")) {
        $("#search-results").hidden = true;
        $("#taxon-search").setAttribute("aria-expanded", "false");
    }
});

document.addEventListener("keydown", e => {
    if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        $("#taxon-search").focus();
    }
    if (e.key === "Escape" && !document.querySelector("dialog[open]") && selected) closeTaxon();
});

function buildSources() {
    const m = data.meta, p = m.phylopic, fmtField = v => Number.isFinite(v) ? fmt(v) : "—", build = typeof p?.build === "string" || typeof p?.build === "number" ? String(p.build) : "", coverage = [];
    if (Number.isFinite(p?.eligibleImages)) coverage.push(fmtField(p.eligibleImages) + " с подходящими лицензиями");
    if (Number.isFinite(p?.acceptedAssets)) coverage.push(fmtField(p.acceptedAssets) + " прошли строгий отбор и сопоставление");
    const pbdb = Number.isFinite(p?.exactPbdbTaxa) ? ", " + fmtField(p.exactPbdbTaxa) + " по PBDB" : "", phylopicNote = p ? (build ? "Снимок " + build + ". " : "") + fmtField(p.totalImages) + " изображений в снимке" + (coverage.length ? "; " + coverage.join("; ") : "") + "; " + fmtField(p.exactTaxa) + " таксонов с точными изображениями по OTT" + pbdb + "; " + fmtField(p.representativeTaxa) + " групп с представителями. Изображения не равны числу видов." : "Силуэты доступны на открытых лицензиях; авторство и лицензия каждого изображения указаны в карточке.";
    $("#source-details").innerHTML = [ [ "Open Tree of Life", "https://opentreeoflife.github.io/", m.synthesis + " · Таксономическая иерархия OTT 3.7.3 с сохранёнными научными поправками; оценки возраста узлов OpenTree, где доступны. Полный режим сохраняет принадлежность видов родам и семействам и не выдаёт классификацию за новую реконструкцию филогении. Разные ранги и исторические имена не равны числу признанных видов." ], [ "Paleobiology Database", "https://paleobiodb.org/", "Сохранённые снимки Dinosauria и Hominoidea. Интервалы находок не являются точными датами происхождения." ], [ "Mammal Diversity Database", "https://www.mammaldiversity.org/releases/", "Названия, ранги и современный статус выбранных групп млекопитающих сверены с MDD v2.5. Полная научная ревизия всех записей не выполнена." ], [ "Открытые оценки возраста узлов", "https://github.com/jdduke24/dated-complete-tree/tree/main/date_cache", "Кэш исходных хронограмм от " + m.ageCacheDate + ". Оценки привязаны к идентификаторам узлов." ], [ "Стратиграфическая шкала ICS", "https://stratigraphy.org/chart/", "Границы геологических интервалов на шкале." ], [ "PhyloPic", "https://www.phylopic.org/", phylopicNote ], [ "Видеобаза SciTopus", "https://scitopus.com/channels", fmt(m.sourceChannels) + " каналов в источниках; " + fmt(m.sourceVideos) + " исходных записей." ] ].map(([name, url, note]) => '<div class="source-detail"><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(name) + "</a><small>" + esc(note) + "</small></div>").join("");
    $("#date-policy").textContent = m.datePolicy;
    $("#matching-policy").textContent = m.matchingPolicy;
    $("#coverage").textContent = m.coverage;
    const assets = new Map([ ...nodeMap.values() ].map(n => n.visualAsset).filter(a => a?.file).map(a => [ a.uuid || a.source || a.file, a ]));
    const entries = [ ...assets.values() ].map(a => {
        const source = safeCreditURL(a.source), license = safeCreditURL(a.license), name = esc(a.name || "Силуэт"), author = esc(a.author || a.attribution || "Автор не указан");
        return '<div class="asset-credit">' + (source ? '<a href="' + esc(source) + '" target="_blank" rel="noopener noreferrer">' + name + "</a>" : name) + " · " + author + " · " + (license ? '<a href="' + esc(license) + '" target="_blank" rel="noopener noreferrer">' + esc(licenseLabel(license)) + "</a>" : "лицензия не указана") + "</div>";
    }).join("");
    $("#asset-credits").innerHTML = "<details><summary>Авторы силуэтов загруженных узлов · " + fmt(assets.size) + "</summary>" + entries + "</details>";
}

async function init() {
    try {
        data = await json("/api/catalog-view");
        nodeMap = new Map(data.nodes.map(n => [ n.id, n ]));
        groupMap = new Map(data.groups.map(g => [ g.id, g ]));
        counts = Object.fromEntries(data.nodes.map(n => [ n.id, n.directVideoCount || 0 ]));
        fullTreeMeta = await json("/api/tree-meta");
        Object.assign(data.meta, fullTreeMeta.videoMeta || {});
        if (fullTreeMeta.phylopic) data.meta.phylopic = fullTreeMeta.phylopic;
        for (const [id, m] of Object.entries(fullTreeMeta.nodes)) if (nodeMap.has(id)) Object.assign(nodeMap.get(id), m);
        $("#app").setAttribute("aria-busy", "false");
        $("#loading-map").hidden = true;
        $("#video-sort").value = saved.version >= 3 && [ "views", "new", "engagement", "loyalty" ].includes(saved.sort) ? saved.sort : "engagement";
        $("#include-descendants").checked = saved.descendants !== false;
        $("#section-filter").value = [ "Биология и медицина", "История и археология", "Общенаучные и познавательные каналы", "Лектории и подкасты" ].includes(saved.section) ? saved.section : "";
        for (const c of data.channels.sort((a, b) => a.title.localeCompare(b.title, "ru"))) {
            const o = document.createElement("option");
            o.value = c.id;
            o.textContent = c.title;
            $("#channel-filter").append(o);
        }
        if (data.channels.some(c => c.id === saved.channel)) $("#channel-filter").value = saved.channel;
        if (!mobile()) {
            const art = $("#intro-art");
            art.innerHTML = [ "tyrannosaurus", "sapiens", "fungi" ].map(id => nodeMap.get(id)?.visualAsset).filter(Boolean).map(a => '<img src="' + esc(a.file) + '" alt="">').join("");
            art.querySelectorAll("img").forEach(img => img.onerror = () => {
                mapEngine?.markImageFailed(img.src);
                img.hidden = true;
            });
        }
        renderGroupNavigation();
        $("#source-date").textContent = "Данные: " + new Intl.DateTimeFormat("ru-RU", {
            day: "numeric",
            month: "short",
            timeZone: "Asia/Baku"
        }).format(new Date(data.meta.fetchedAt));
        renderRoutes();
        mapEngine = new LifeMap({
            container: $("#map"),
            nodes: nodeMap,
            selection: selectionCatalog.branches,
            rootId: data.meta.rootId,
            orientation: orientation,
            timeMode: timeMode,
            allBranches: allBranches,
            wide: wide,
            routingStyle: routingStyle,
            globalNamedRecords: fullTreeMeta.expanded.namedRecords,
            videoMode: videoMode,
            videoSection: $("#section-filter").value,
            onSelect: id => selectTaxon(id, {
                openBranch: true
            }),
            onBackground: closeTaxon,
            onFocus: id => {
                if (!selectionCatalog.branches.isNode(id)) focusGroup(id);
            },
            onOverview: () => focusGroup("life", false),
            onExpansionChange: () => {
                syncExpandButton();
                selectionCatalog.refresh();
            },
            onSelectionReady: () => {
                selectionCatalog.refresh();
                if (selectionCatalog.branches.count(nodeMap?.get(lens)) && videoMode !== "only") refreshSelectionCanvas();
                syncOrientation();
            },
            onViewChange: () => {
                syncReset();
                syncOverviewCount();
                syncScalePicker();
            },
            onLineage: renderBreadcrumbs,
            onStatus: text => {
                $("#branch-status").textContent = text;
                syncExpandButton();
                updateTotals();
            },
            onVideo: id => {
                selectTaxon(id);
                $("#inspector .video-section").scrollIntoView({
                    block: "start"
                });
            },
            onExpand: async (id, offset) => {
                const result = await preparedChildren(id, offset);
                const parent = nodeMap.get(id);
                for (const n of result.nodes) {
                    if (!nodeMap.has(n.id)) {
                        nodeMap.set(n.id, n);
                        data.nodes.push(n);
                    } else {
                        const existing = nodeMap.get(n.id);
                        mergeReviewedStatus(existing, n);
                        if ("visualAsset" in n) existing.visualAsset = n.visualAsset;
                    }
                    if (!parent.children.includes(n.id)) parent.children.push(n.id);
                }
                const confirmed = result.nodes.find(n => !n.extinct && !n.statusUnknown && !n.statusProvisional);
                if (!parent.statusEvidenceReviewed && (parent.statusUnknown || parent.statusProvisional) && confirmed) {
                    parent.statusUnknown = false;
                    parent.statusEvidenceReviewed = true;
                    delete parent.statusProvisional;
                    if (confirmed.statusSource) parent.statusSource = confirmed.statusSource;
                    parent.statusExplanation = "В выбранном древе группа содержит потомка, который указан как современный в использованном источнике; это не означает, что все потомки сохранились.";
                    if (parent.note?.startsWith("В полной таксономии нет подтверждённого")) parent.note = "";
                }
                const pending = result.nodes.filter(n => n.referencePending).map(n => n.id);
                if (pending.length) setTimeout(() => pollReferences(pending), 2e3);
                return result;
            }
        });
        $$(".map-shortcuts button").forEach(b => b.onclick = () => focusGroup(b.dataset.focus));
        $("#routing-style").value = routingStyle;
        $("#routing-style").onchange = () => {
            routingStyle = $("#routing-style").value;
            mapEngine.setRoutingStyle(routingStyle);
            persist();
        };
        $("#zoom-in").onclick = () => mapEngine.zoomBy(1.5);
        $("#zoom-out").onclick = () => mapEngine.zoomBy(1 / 1.5);
        $("#fit-map").onclick = () => mapEngine.fit();
        $("#zoom-percent").onclick = () => mapEngine.fit();
        $("#scale-select").onchange = () => {
            timeMode = $("#scale-select").value;
            mapEngine.setTimeMode(timeMode);
            draw();
            persist();
        };
        $("#reset-map").onclick = resetMap;
        $("#scope-coverage").onclick = () => {
            if (!allBranches) openBranch(lens);
        };
        syncBranchDisplay();
        for (const b of $$("#branch-display button")) b.onclick = () => {
            allBranches = b.dataset.branch === "all";
            wide = b.dataset.branch === "wide";
            mapEngine.setAllBranches(allBranches);
            mapEngine.setWide(wide);
            syncBranchDisplay();
            syncOrientation();
            updateTotals();
            persist();
        };
        const applyHash = createHashNavigation({
            readHash: () => location.hash,
            lookup: id => nodeMap.has(id),
            load: id => json("/api/taxon?id=" + encodeURIComponent(id)),
            remember: n => nodeMap.set(n.id, n),
            openGroup: id => {
                if (id !== lens) {
                    lens = id;
                    draw();
                }
            },
            openTaxon: id => selectTaxon(id),
            closeTaxon: () => closeTaxon(false),
            onError: showUnresolvedSource
        });
        window.addEventListener("hashchange", applyHash);
        lens = "life";
        draw();
        initialReady = true;
        syncReset();
        await applyHash();
        await refreshCounts();
    } catch (e) {
        console.error(e);
        $("#loading-map").hidden = false;
        $("#loading-map").innerHTML = '<p>Не удалось загрузить атлас.</p><button class="secondary" id="reload-app">Повторить</button>';
        $("#reload-app").onclick = () => location.reload();
        $("#app").setAttribute("aria-busy", "false");
    }
}

init();

const fullscreenWorkspace = document.querySelector(".workspace"), fullscreenControl = document.getElementById("map-fullscreen");

if (fullscreenWorkspace && fullscreenControl) {
    const expanded = value => {
        fullscreenWorkspace.classList.toggle("is-map-expanded", value);
        document.body.classList.toggle("is-map-expanded", value);
        fullscreenControl.setAttribute("aria-pressed", String(value));
        const label = value ? "Свернуть древо" : "Развернуть древо на весь экран";
        fullscreenControl.setAttribute("aria-label", label);
        fullscreenControl.title = label;
    };
    fullscreenControl.addEventListener("click", () => expanded(!fullscreenWorkspace.classList.contains("is-map-expanded")));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && fullscreenWorkspace.classList.contains("is-map-expanded") && !document.querySelector("dialog[open]") && !document.querySelector(".inspector.open")) expanded(false);
    });
}