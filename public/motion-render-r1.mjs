import { POSTER_BANDS, posterColor } from "./life-map-r7.mjs";

export function cameraPreviewTransform(before, after) {
    const scale = after.scale / before.scale;
    return {
        scale: scale,
        x: (before.left - before.ox) * scale + after.ox - after.left,
        y: (before.top - before.oy) * scale + after.oy - after.top
    };
}

const cameraOf = m => ({
    left: m.scrollLeft,
    top: m.scrollTop,
    scale: m.scale,
    ox: m.ox,
    oy: m.oy,
    width: m.width,
    height: m.height
});

const semanticOf = m => ({
    geometry: m.geometry,
    scope: m.scope,
    orientation: m.orientation,
    mode: m.mode,
    allBranches: m.allBranches,
    wide: m.wide,
    videoMode: m.videoMode,
    videoSection: m.videoSection,
    selected: m.selected,
    hovered: m.hovered,
    emphasis: m.emphasis,
    contentRevision: m.contentRevision || 0,
    dark: document.documentElement.dataset.theme === "dark"
});

const sameSemantic = (a, b) => !!a && a.geometry === b.geometry && a.scope === b.scope && a.orientation === b.orientation && a.mode === b.mode && a.allBranches === b.allBranches && a.wide === b.wide && a.videoMode === b.videoMode && a.videoSection === b.videoSection && a.selected === b.selected && a.emphasis === b.emphasis && a.contentRevision === b.contentRevision && a.dark === b.dark;

const changed = (a, b) => !a || Math.abs(a.left - b.left) > .01 || Math.abs(a.top - b.top) > .01 || Math.abs(a.scale - b.scale) > 1e-5 || Math.abs(a.ox - b.ox) > .01 || Math.abs(a.oy - b.oy) > .01;

export function canUseMotionPreview(m) {
    return !!(m.allBranches || !m.wide && (m.geometry?.hasSelectionBranches || m.geometry?.terminalWindow));
}

function capture(m) {
    if (!m.canvas || !m.geometry || !m.width || !m.height) return;
    const snapshot = m.motionSnapshot ??= {
        canvas: document.createElement("canvas"),
        ctx: null
    };
    if (snapshot.canvas.width !== m.canvas.width) snapshot.canvas.width = m.canvas.width;
    if (snapshot.canvas.height !== m.canvas.height) snapshot.canvas.height = m.canvas.height;
    snapshot.ctx ??= snapshot.canvas.getContext("2d");
    snapshot.ctx.setTransform(1, 0, 0, 1, 0, 0);
    snapshot.ctx.clearRect(0, 0, snapshot.canvas.width, snapshot.canvas.height);
    snapshot.ctx.drawImage(m.canvas, 0, 0);
    snapshot.view = cameraOf(m);
    snapshot.semantic = semanticOf(m);
    m.container.dataset.motionRenderer = "r1";
}

function paintBackdrop(m, ctx) {
    const {width: width, height: height} = m, dark = document.documentElement.dataset.theme === "dark";
    ctx.fillStyle = m.geometry.schematic ? "#cfe5d7" : posterColor(m.geometry.maxAge);
    ctx.fillRect(0, 0, width, height);
    for (const [older, younger, color] of POSTER_BANDS) {
        if (m.geometry.schematic) break;
        if (younger > m.geometry.maxAge) continue;
        const a = m.point({
            x: m.geometry.scaleAge(Math.min(older, m.geometry.maxAge)),
            y: 0
        }), b = m.point({
            x: m.geometry.scaleAge(younger),
            y: 0
        });
        ctx.fillStyle = color;
        if (m.orientation === "horizontal") {
            const x = Math.min(a.x, b.x), w = Math.abs(b.x - a.x);
            if (x < width && x + w > 0) ctx.fillRect(x, 0, w + 1, height);
        } else {
            const y = Math.min(a.y, b.y), h = Math.abs(b.y - a.y);
            if (y < height && y + h > 0) ctx.fillRect(0, y, width, h + 1);
        }
    }
    const now = m.point({
        x: m.geometry.scaleAge(0),
        y: 0
    });
    ctx.fillStyle = m.geometry.schematic ? "#cfe5d7" : posterColor(0);
    if (m.orientation === "horizontal") {
        const x = now.x;
        ctx.fillRect(Math.max(0, x), 0, Math.max(0, width - Math.max(0, x)), height);
    } else ctx.fillRect(0, 0, width, Math.max(0, Math.min(height, now.y)));
    if (dark) {
        ctx.fillStyle = "#001c2c32";
        ctx.fillRect(0, 0, width, height);
    }
}

function paintPreview(m) {
    const started = performance.now(), snapshot = m.motionSnapshot, old = snapshot.view, current = cameraOf(m), transform = cameraPreviewTransform(old, current), ratio = m.ratio || 1, ctx = m.ctx;
    m._paint = {
        left: current.left,
        top: current.top
    };
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, m.width, m.height);
    paintBackdrop(m, ctx);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, m.width, m.height);
    ctx.clip();
    ctx.drawImage(snapshot.canvas, transform.x, transform.y, old.width * transform.scale, old.height * transform.scale);
    ctx.restore();
    if (m.presentLayer) m.presentLayer.style.visibility = "hidden";
    if (m.layer) m.layer.style.pointerEvents = "none";
    m.container.dataset.cameraPreview = "true";
    m.renderAxis?.();
    m.renderPeriods?.();
    m.updateZoom?.();
    m.container.dataset.motionPreviewCount = String(Number(m.container.dataset.motionPreviewCount || 0) + 1);
    m.container.dataset.motionPreviewMs = (performance.now() - started).toFixed(2);
    m.container.dataset.renderer = "canvas-motion-preview";
}

export function installMotionRenderer(LifeMap) {
    const proto = LifeMap?.prototype;
    if (!proto || proto.__motionRendererR1) return;
    proto.__motionRendererR1 = true;
    const render = proto.render, requestRender = proto.requestRender;
    proto.render = function(...args) {
        const snapshot = this.motionSnapshot, now = performance.now(), semantic = semanticOf(this);
        if (canUseMotionPreview(this) && snapshot && this.cameraMotionUntil > now && sameSemantic(snapshot.semantic, semantic) && this.width === snapshot.view.width && this.height === snapshot.view.height) {
            paintPreview(this);
            return;
        }
        this.container?.removeAttribute("data-camera-preview");
        if (this.presentLayer) this.presentLayer.style.visibility = "";
        if (this.layer) this.layer.style.pointerEvents = "";
        const result = render.apply(this, args);
        capture(this);
        return result;
    };
    proto.requestRender = function(...args) {
        const snapshot = this.motionSnapshot, current = cameraOf(this), semantic = semanticOf(this);
        if (canUseMotionPreview(this) && snapshot && sameSemantic(snapshot.semantic, semantic) && changed(snapshot.view, current)) {
            this.cameraMotionUntil = performance.now() + 180;
            clearTimeout(this.cameraMotionTimer);
            this.cameraMotionTimer = setTimeout(() => {
                this.cameraMotionUntil = 0;
                this.paintRequested = true;
                this.queueFrame?.();
            }, 190);
        }
        return requestRender.apply(this, args);
    };
}