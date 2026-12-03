export class AutoVideoPages {
    constructor({root: root, target: target, load: load}) {
        this.root = root;
        this.target = target;
        this.load = load;
        if (typeof IntersectionObserver !== "undefined") {
            this.observer = new IntersectionObserver(entries => {
                if (entries.some(e => e.isIntersecting)) this.check();
            }, {
                root: root,
                rootMargin: "320px 0px"
            });
            this.observer.observe(target);
        }
        this.scroll = () => this.check();
        root.addEventListener("scroll", this.scroll, {
            passive: true
        });
    }
    check() {
        if (this.frame) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            const t = this.target;
            if (t.hidden || t.disabled || t.dataset.autoPaused === "true" || !this.root.classList.contains("open")) return;
            const a = t.getBoundingClientRect(), r = this.root.getBoundingClientRect();
            if (a.top <= r.bottom + 320 && a.bottom >= r.top) this.load();
        });
    }
    dispose() {
        this.observer?.disconnect();
        this.root.removeEventListener("scroll", this.scroll);
        cancelAnimationFrame(this.frame);
    }
}