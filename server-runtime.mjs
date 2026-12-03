import http from "node:http";

import fs from "node:fs";

import path from "node:path";

import { fileURLToPath } from "node:url";

import { gzipSync } from "node:zlib";

import { createHash } from "node:crypto";

import { References, matchesNamedTaxon } from "./scripts/references.mjs";

import { TreeStore } from "./scripts/tree-store.mjs";

import { rankVideos, topicMatches, buildTopicIndex, aggregatesDescendants, directVideoCounts } from "./scripts/ranking.mjs";

import { erv, lrv } from "./public/metrics.mjs";

import { ExpandedStore } from "./scripts/expanded-store-r22.mjs";

import { publicCatalog } from "./scripts/public-catalog-r22.mjs";

import { loadCuratedCatalog } from "./scripts/curated-catalog-r56.mjs";

import { reviewCachedVideoBindings } from "./scripts/video-context-r59.mjs";

import { filterApprovedCatalog } from "./scripts/approved-catalog.mjs";

import { VisualAssets } from "./scripts/visual-assets-r11.mjs";

import { ReportInbox, sameOrigin, makeReportLimiter, readReportBody } from "./scripts/report-inbox-r30.mjs";

import { unresolvedPbdbRequest, partitionPbdbRequests, sameSearchTaxon, separatePbdbSearchRecord } from "./scripts/pbdb-occurrences-r35.mjs";

import { reviewForVisual } from "./scripts/review-identity-r35.mjs";

import { terminalPage } from "./scripts/terminal-list-r55.mjs";

import { ResponseCache } from "./scripts/response-cache-r56.mjs";

import { withSocialPreview } from "./scripts/social-preview-r61.mjs";

const root = path.dirname(fileURLToPath(import.meta.url)), publicRoot = path.join(root, "public"), uiRevision = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).uiRevision, port = Number(process.env.PORT || 5295), file = path.join(root, "work/catalog.json"), prefix = (process.env.BASE_PATH || "").replace(/\/$/, ""), host = process.env.HOST;

if (!host) throw Error("HOST is required");
if (prefix && !/^\/[a-z0-9-]+$/.test(prefix)) throw Error("Invalid base path");

const publicHost = process.env.PUBLIC_HOST || "";

if (publicHost && publicHost !== "scitopus.com") throw Error("Unexpected public host");

const reportFile = process.env.REPORT_INBOX_FILE || path.join(root, "work", "report-inbox", "reports.sqlite"), reportInbox = new ReportInbox(reportFile), allowReport = makeReportLimiter();

let data, stamp, publicCatalogStamp = "";

const cache = new Map, compressed = new Map, summaryResponses = new Map, branchResponses = new ResponseCache, trees = new TreeStore(root), references = new References(root);

const expanded = new ExpandedStore(root, trees, references);

const visuals = new VisualAssets(root, trees, expanded);

const visual = n => {
    const reviewed = reviewForVisual(expanded, n);
    return {
        ...reviewed,
        symbol: null,
        visualAsset: visuals.get(reviewed)
    };
};

const resolveTaxon = id => {
    const code = expanded.validCode(id);
    return code ? expanded.node(code) : trees.taxon(id);
};

function load() {
    const approvedFile = process.env.SCITOPUS_APPROVED_CHANNELS_FILE || path.join(root, "work", "approved-channel-ids.json"), t = fs.statSync(file).mtimeMs + ":" + (fs.existsSync(approvedFile) ? fs.statSync(approvedFile).mtimeMs : "missing");
    if (t !== stamp) {
        if (stamp !== undefined) expanded.validateInputs(expanded.meta);
        let ids = [];
        try {
            const snapshot = JSON.parse(fs.readFileSync(approvedFile, "utf8"));
            if (Array.isArray(snapshot.ids)) ids = snapshot.ids.filter(id => /^UC[A-Za-z0-9_-]{22}$/.test(id));
        } catch {}
        const source = filterApprovedCatalog(reviewCachedVideoBindings(loadCuratedCatalog(root)), new Set(ids));
        trees.bind(source);
        data = expanded.catalogView(source);
        data.byId = new Map(data.nodes.map(n => [ n.id, n ]));
        trees.bind(data);
        visuals.bind(data);
        data.topicIndex = buildTopicIndex(data.videos, data.byId);
        data.originalNodeIds = new Set(source.nodes.map(n => n.id));
        for (const n of data.nodes) if (!data.originalNodeIds.has(n.id)) {
            const list = expanded.videoList(n);
            data.topicIndex.set(n.id, list);
            n.videoCount = n.directVideoCount = list.length;
            n.authorCount = new Set(list.map(v => v.channelId)).size;
        }
        const life = data.byId.get("life"), lifeVideos = data.topicIndex.get("life") || [];
        if (life) {
            life.videoCount = life.directVideoCount = lifeVideos.length;
            life.authorCount = new Set(lifeVideos.map(v => v.channelId)).size;
        }
        stamp = t;
        cache.clear();
        summaryResponses.clear();
        branchResponses.clear();
        publicCatalogStamp = "";
    }
    return data;
}

const norm = s => String(s || "").normalize("NFKC").toLowerCase().replaceAll("ё", "е").trim();

function eligible(p, d) {
    return d.videos.filter(v => (!p.get("section") || v.section === p.get("section")) && (!p.get("channel") || v.channelId === p.get("channel")) && (!p.get("partners") || p.get("partners") === "all" || (p.get("partners") === "partners" ? v.isPartner : !v.isPartner)));
}

async function collection(p, d) {
    const id = p.get("taxon");
    let node = d.byId.get(id) || resolveTaxon(id);
    if (node && !d.byId.has(id)) node = await references.enrich(node);
    if (!node) return null;
    const prepared = d.originalNodeIds.has(id), query = norm(p.get("q")), desc = p.get("descendants") !== "0", lineage = new Set;
    if (!prepared) {
        let t = trees.info(id)?.ott, guard = 0;
        while (t && guard++ < 100) {
            lineage.add(t);
            t = trees.parent.get(t)?.parent;
        }
    }
    const namedMatch = v => matchesNamedTaxon(v, node) || node.name.split(/\s+/).length > 1 && v.searchText && v.matches.some(m => ![ "life", "eukaryotes", "animals", "vertebrates" ].includes(m.taxon) && lineage.has(trees.coreOtt.get(m.taxon))) && matchesNamedTaxon({
        ...v,
        title: v.searchText,
        contextTitle: v.title
    }, node);
    let list = eligible(p, d).filter(v => (prepared ? topicMatches(v, id, d.byId, desc) : namedMatch(v)) && (!query || norm(v.title + " " + v.channel).includes(query)));
    const total = list.length, direct = id === "life" ? total : list.filter(v => v.matches.some(m => m.taxon === id)).length;
    list = rankVideos(list, p.get("sort") || "engagement");
    const offset = Math.max(0, Math.min(5e4, Number(p.get("offset")) || 0)), limit = Math.max(1, Math.min(36, Number(p.get("limit")) || 18));
    const videos = list.slice(offset, offset + limit).map(v => {
        const {matches: matches, isPartner: isPartner, searchText: searchText, ...publicVideo} = v;
        return {
            ...publicVideo,
            erv: erv(v),
            lrv: lrv(v)
        };
    });
    return {
        total: total,
        direct: direct,
        aggregation: prepared && aggregatesDescendants(id) ? "descendants" : "direct",
        authors: new Set(list.map(v => v.channelId)).size,
        videos: videos,
        offset: offset,
        nextOffset: offset + videos.length,
        hasMore: offset + videos.length < total
    };
}

const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".png": "image/png",
    ".webp": "image/webp",
    ".ico": "image/x-icon"
};

const server = http.createServer(async (req, res) => {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://images.phylopic.org https://i.ytimg.com https://img.youtube.com https://yt3.googleusercontent.com https://yt3.ggpht.com data:; font-src 'self'; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
    const send = (value, type = types[".json"], key = "") => {
        res.setHeader("Content-Type", type);
        let item = key && summaryResponses.get(key);
        if (!item) {
            item = {
                bytes: Buffer.isBuffer(value) ? value : Buffer.from(typeof value === "string" ? value : JSON.stringify(value))
            };
            if (key) summaryResponses.set(key, item);
        }
        if (req.method === "HEAD") return res.end();
        if (item.bytes.length > 1e3 && /gzip/.test(req.headers["accept-encoding"] || "")) {
            res.setHeader("Content-Encoding", "gzip");
            res.setHeader("Vary", "Accept-Encoding");
            item.gzip ??= gzipSync(item.bytes);
            return res.end(item.gzip);
        }
        res.end(item.bytes);
    };
    try {
        if (!req.headers.host) {
            res.writeHead(403);
            return res.end("Local access only");
        }
        const u = new URL(req.url, "https://example.invalid");
        if (prefix) {
            if (u.pathname === prefix) {
                res.writeHead(308, {
                    Location: prefix + "/" + u.search
                });
                return res.end();
            }
            if (!u.pathname.startsWith(prefix + "/")) {
                res.writeHead(404);
                return res.end("Not found");
            }
            u.pathname = u.pathname.slice(prefix.length);
        }
        const p = u.searchParams;
        const serveStatic = () => {
            const relative = decodeURIComponent(u.pathname === "/" ? "/index.html" : u.pathname), target = path.resolve(publicRoot, "." + relative);
            if (!target.startsWith(publicRoot + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
                res.writeHead(404);
                return res.end("Not found");
            }
            const ext = path.extname(target);
            res.setHeader("Content-Type", types[ext] || "application/octet-stream");
            if (relative === "/index.html") {
                const stat = fs.statSync(target);
                return send(withSocialPreview(fs.readFileSync(target, "utf8")), types[".html"], "social-index:" + stat.mtimeMs);
            }
            if (/^\/assets\/phylopic\/[0-9a-f-]{36}\.png$/i.test(relative)) res.setHeader("Cache-Control", "public, max-age=86400");
            if (req.method === "HEAD") return res.end();
            if (/gzip/.test(req.headers["accept-encoding"] || "") && [ ".html", ".css", ".js", ".mjs", ".json", ".svg" ].includes(ext)) {
                const stat = fs.statSync(target);
                let item = compressed.get(target);
                if (!item || item.mtime !== stat.mtimeMs) {
                    item = {
                        mtime: stat.mtimeMs,
                        bytes: gzipSync(fs.readFileSync(target))
                    };
                    compressed.set(target, item);
                }
                res.setHeader("Content-Encoding", "gzip");
                res.setHeader("Vary", "Accept-Encoding");
                return res.end(item.bytes);
            }
            fs.createReadStream(target).pipe(res);
        };
        if (u.pathname === "/api/report") {
            const fail = (status, headers = {}) => {
                res.writeHead(status, {
                    "Content-Length": "0",
                    ...headers
                });
                return res.end();
            };
            if (req.method !== "POST") return fail(405, {
                Allow: "POST"
            });
            if (!sameOrigin(req, publicHost)) return fail(403);
            if (!allowReport()) return fail(429, {
                "Retry-After": "60"
            });
            const input = await readReportBody(req);
            if (input.status) return fail(input.status);
            const d = load(), issue = unresolvedPbdbRequest(input.report.taxonId, expanded);
            if (issue) {
                res.statusCode = 409;
                return send(issue);
            }
            const n = d.byId.get(input.report.taxonId) || resolveTaxon(input.report.taxonId);
            if (!n || n.hidden) return fail(404);
            try {
                const status = reportInbox.submit(input.report, n.name || n.scientific || "");
                if (status === "conflict") return fail(409);
                res.statusCode = status === "created" ? 201 : 200;
                return send({
                    received: true
                });
            } catch {
                return fail(503, {
                    "Retry-After": "300"
                });
            }
        }
        if (req.method !== "GET" && req.method !== "HEAD") {
            res.writeHead(405);
            return res.end("Method not allowed");
        }
        if (u.pathname === "/full-tree-scale" || u.pathname.startsWith("/full-tree-scale/") || u.pathname.startsWith("/api/full-tree-scale")) {
            if (process.env.NODE_ENV === "production") {
                res.writeHead(404);
                return res.end("Not found");
            }
            if (u.pathname === "/full-tree-scale") {
                res.writeHead(308, {
                    Location: prefix + "/full-tree-scale/"
                });
                return res.end();
            }
            const pages = {
                "/full-tree-scale/": "index.html",
                "/full-tree-scale/index.html": "index.html",
                "/full-tree-scale/study.css": "study.css",
                "/full-tree-scale/study.mjs": "study.mjs",
                "/full-tree-scale/print-model.mjs": "print-model.mjs"
            };
            if (pages[u.pathname]) {
                const f = path.join(root, "local/full-tree-scale", pages[u.pathname]);
                return send(fs.readFileSync(f), types[path.extname(f)]);
            }
            if (u.pathname === "/api/full-tree-scale" || u.pathname === "/api/full-tree-scale/raster") {
                const m = JSON.parse(fs.readFileSync(path.join(root, "work/full-tree-scale-r17.json"))), bytes = fs.readFileSync(path.join(root, "work/full-tree-scale-r17.bin")), hash = b => createHash("sha256").update(b).digest("hex");
                if (m.indexHash !== hash(fs.readFileSync(path.join(root, "work/full-expanded-r7/manifest.json"))) || m.rasterHash !== hash(bytes)) throw Error("Scale study source mismatch");
                return send(u.pathname.endsWith("/raster") ? bytes : m, u.pathname.endsWith("/raster") ? "application/octet-stream" : types[".json"]);
            }
            res.writeHead(404);
            return res.end("Not found");
        }
        if (!u.pathname.startsWith("/api/") && u.pathname !== "/_qa") return serveStatic();
        const d = load();
        let output;
        const summaryKey = [ "/api/catalog-view", "/api/tree-meta" ].includes(u.pathname) ? u.pathname : "";
        if (summaryKey === "/api/catalog-view") {
            const stat = fs.statSync(path.join(publicRoot, "data.json")), current = stat.mtimeMs + ":" + stat.size;
            if (current !== publicCatalogStamp) {
                summaryResponses.delete(summaryKey);
                publicCatalogStamp = current;
            }
        }
        if (summaryKey && summaryResponses.has(summaryKey)) return send(null, types[".json"], summaryKey);
        const pbdbScoped = new Set([ "/api/taxon", "/api/lineage", "/api/children", "/api/branch-overview", "/api/expanded-window", "/api/terminal-window" ]);
        const pbdbIds = pbdbScoped.has(u.pathname) ? [ p.get("id") || "" ] : u.pathname === "/api/videos" ? [ p.get("taxon") || "" ] : [];
        for (const id of pbdbIds) {
            const issue = unresolvedPbdbRequest(id, expanded);
            if (issue) {
                res.statusCode = 409;
                return send(issue);
            }
        }
        const branchId = String(p.get("id") || "life"), branchSection = p.get("section") || "", wantGzip = /gzip/.test(req.headers["accept-encoding"] || "");
        const branchKey = u.pathname === "/api/branch-overview" && req.method === "GET" && branchId.length <= 100 && branchSection.length <= 128 ? JSON.stringify([ branchId, p.get("videos") === "only", branchSection, wantGzip ]) : "";
        const branchStamp = () => (references.cache.version ?? references.cache.size) + ":" + expanded.discoveredMatches.size;
        const sendBranch = item => {
            res.setHeader("Content-Type", types[".json"]);
            if (item.gzip) {
                res.setHeader("Content-Encoding", "gzip");
                res.setHeader("Vary", "Accept-Encoding");
            }
            return res.end(item.body);
        };
        if (branchKey) {
            const hit = branchResponses.get(branchKey, branchStamp());
            if (hit) return sendBranch(hit);
        }
        if (u.pathname === "/api/health") output = {
            app: "scitopus-evolution-atlas",
            revision: 4,
            ...d.meta,
            title: "Эволюционное древо",
            uiRevision: uiRevision,
            release: process.env.REVISION || "local",
            phylopic: visuals.metadata(),
            fullTree: {
                taxa: trees.meta.taxa,
                tips: trees.meta.synthTips
            }
        }; else if (u.pathname === "/api/videos") {
            output = await collection(p, d);
            if (!output) {
                res.writeHead(404);
                return res.end("Unknown taxon");
            }
        } else if (u.pathname === "/api/counts") {
            const key = p.toString();
            if (cache.has(key)) output = cache.get(key); else {
                const vs = eligible(p, d), counts = {};
                const eligibleIds = new Set(vs.map(v => v.id)), directCounts = directVideoCounts(vs, d.byId);
                for (const n of d.nodes) {
                    counts[n.id] = d.topicIndex.get(n.id).filter(v => eligibleIds.has(v.id)).length;
                    if (!d.originalNodeIds.has(n.id)) directCounts[n.id] = counts[n.id];
                }
                output = {
                    counts: counts,
                    directCounts: directCounts,
                    total: vs.length,
                    channelCount: new Set(vs.map(v => v.channelId)).size
                };
                if (cache.size > 40) cache.clear();
                cache.set(key, output);
            }
        } else if (u.pathname === "/api/catalog-view") {
            output = publicCatalog(d, JSON.parse(fs.readFileSync(path.join(publicRoot, "data.json"), "utf8")));
            output.meta.phylopic = visuals.metadata();
        } else if (u.pathname === "/api/tree-meta") {
            output = {
                ...trees.summary(),
                expanded: expanded.metadata(),
                videoMeta: {
                    matchedVideos: d.meta.matchedVideos,
                    matchedChannels: d.meta.matchedChannels,
                    sourceMatchedVideos: d.meta.sourceMatchedVideos,
                    semanticPolicy: 19
                }
            };
            const coverage = expanded.coverage(d.nodes.filter(n => !n.hidden).map(n => n.id));
            for (const [id, n] of Object.entries(output.nodes)) Object.assign(n, {
                directVideoCount: d.byId.get(id)?.directVideoCount || 0,
                videoCount: d.byId.get(id)?.videoCount || 0,
                authorCount: d.byId.get(id)?.authorCount || 0,
                symbol: null,
                visualAsset: visuals.get(trees.coreMap.get(id)),
                ncbi: n.ott ? trees.byOtt.get(n.ott)?.ncbi || null : null,
                ...coverage[id]
            });
        } else if (u.pathname === "/api/expanded-window" || u.pathname === "/api/branch-overview") {
            const id = String(p.get("id") || "life");
            if (id.length > 100) {
                res.writeHead(400);
                return res.end("Invalid taxon");
            }
            const options = {
                videosOnly: p.get("videos") === "only",
                section: p.get("section") || ""
            };
            output = u.pathname === "/api/branch-overview" ? expanded.overview(id, {
                ...options,
                limit: 700
            }) : expanded.window(id, Number(p.get("offset")) || 0, Number(p.get("limit")) || 120, options);
            if (!output) {
                res.writeHead(404);
                return res.end("No cellular-life branch");
            }
            output.nodes = output.nodes.map(visual);
            output.lineage = expanded.lineage(id);
            if (output.lineage) output.lineage.nodes = output.lineage.nodes.map(visual);
        } else if (u.pathname === "/api/lineage") {
            output = expanded.lineage(String(p.get("id") || "life"));
            if (!output) {
                res.writeHead(404);
                return res.end("No cellular-life ancestry");
            }
            output.nodes = output.nodes.map(visual);
        } else if (u.pathname === "/api/terminal-window") {
            const id = String(p.get("id") || "");
            if (id.length > 100) {
                res.writeHead(400);
                return res.end("Invalid taxon");
            }
            output = terminalPage(expanded, id, Number(p.get("offset")) || 0, Number(p.get("limit")) || 120);
            if (!output) {
                res.writeHead(404);
                return res.end("Unknown taxon");
            }
            output.nodes = output.nodes.map(visual);
        } else if (u.pathname === "/api/children") {
            const id = String(p.get("id") || "");
            if (id.length > 100) {
                res.writeHead(400);
                return res.end("Invalid taxon");
            }
            output = expanded.children(id, {
                offset: Math.max(0, Number(p.get("offset")) || 0),
                limit: Math.max(1, Math.min(100, Number(p.get("limit")) || 60))
            });
            if (!output && d.byId.has(id) && !d.byId.get(id).ott) output = {
                id: id,
                nodes: [],
                total: 0,
                offset: 0,
                nextOffset: 0,
                hasMore: false,
                source: "MDD curated classification"
            };
            if (output) output.nodes = (await references.enrichMany(output.nodes)).map(visual);
            if (!output) {
                res.writeHead(404);
                return res.end("Unknown taxon");
            }
        } else if (u.pathname === "/api/references") {
            const ids = String(p.get("ids") || "").split(",").slice(0, 70), {safeIds: safeIds, issues: issues} = partitionPbdbRequests(ids, expanded), nodes = [];
            for (const id of safeIds) {
                const n = d.byId.get(id) || resolveTaxon(id);
                if (!n) continue;
                const reviewed = visual({
                    ...references.cached(n),
                    referencePending: references.pending.has(n.id)
                });
                if (sameSearchTaxon(n, reviewed, expanded.meta.reviewedSynonyms)) nodes.push(reviewed);
            }
            output = {
                nodes: nodes,
                ...issues.length ? {
                    issues: issues
                } : {}
            };
        } else if (u.pathname === "/api/taxon") {
            output = resolveTaxon(String(p.get("id") || ""));
            if (!output) {
                res.writeHead(404);
                return res.end("Unknown taxon");
            }
            output = visual(await references.enrich(output));
            expanded.videoViews.clear();
            expanded.cache.delete(output.virtualCode);
        } else if (u.pathname === "/api/search") {
            const q = String(p.get("q") || "").slice(0, 120), local = trees.search(q), extra = await references.search(q, trees), nodes = new Map;
            for (const candidate of [ ...extra, ...local ]) {
                if (unresolvedPbdbRequest(candidate.id, expanded)) continue;
                const resolved = resolveTaxon(candidate.id) || candidate, standalone = !sameSearchTaxon(candidate, resolved, expanded.meta.reviewedSynonyms);
                if (standalone && !separatePbdbSearchRecord(candidate, resolved, expanded)) continue;
                const reviewed = visual(references.cached(resolved));
                if (standalone ? separatePbdbSearchRecord(candidate, reviewed, expanded) : sameSearchTaxon(candidate, reviewed, expanded.meta.reviewedSynonyms)) nodes.set(reviewed.id, standalone ? {
                    ...reviewed,
                    searchSourceLabel: "Отдельная запись PBDB · положение условно"
                } : reviewed);
            }
            output = {
                nodes: [ ...nodes.values() ].slice(0, 12)
            };
        } else if (u.pathname === "/_qa" && process.env.NODE_ENV !== "production") {
            const w = Math.max(320, Math.min(1920, Number(p.get("width")) || 390)), h = Math.max(500, Math.min(1080, Number(p.get("height")) || 650));
            return send('<!doctype html><html><head><meta name="robots" content="noindex,nofollow"><title>Atlas responsive check</title><style>body{margin:0;padding:12px;background:#cbd5cf}iframe{display:block;border:0;width:' + w + "px;height:" + h + 'px;margin:0 auto}</style></head><body><iframe src="' + (p.get("view") === "scale" ? "/full-tree-scale/" : "/") + '" title="Atlas ' + w + " by " + h + '"></iframe></body></html>', types[".html"]);
        }
        if (output !== undefined && branchKey) {
            const bytes = Buffer.from(JSON.stringify(output)), gzip = wantGzip && bytes.length > 1e3, body = gzip ? gzipSync(bytes) : bytes;
            branchResponses.put(branchKey, branchStamp(), body, gzip);
            return sendBranch({
                body: body,
                gzip: gzip
            });
        }
        if (output !== undefined) return send(output, types[".json"], summaryKey);
        return serveStatic();
    } catch (e) {
        console.error(e.stack);
        if (!res.headersSent) res.writeHead(500, {
            "Content-Type": "application/json"
        });
        res.end(JSON.stringify({
            error: "Не удалось загрузить данные атласа."
        }));
    }
});

server.requestTimeout = 2e4;

server.headersTimeout = 15e3;

server.listen(port, host, () => console.log("http://" + host + ":" + port + prefix + "/"));