export class ResponseCache {
    constructor({maxBytes: maxBytes = 12 * 1024 * 1024, maxEntries: maxEntries = 24} = {}) {
        this.maxBytes = maxBytes;
        this.maxEntries = maxEntries;
        this.bytes = 0;
        this.entries = new Map;
    }
    delete(key) {
        const entry = this.entries.get(key);
        if (!entry) return false;
        this.bytes -= entry.body.length;
        this.entries.delete(key);
        return true;
    }
    clear() {
        this.entries.clear();
        this.bytes = 0;
    }
    get(key, stamp) {
        const entry = this.entries.get(key);
        if (!entry) return null;
        if (entry.stamp !== stamp) {
            this.delete(key);
            return null;
        }
        this.entries.delete(key);
        this.entries.set(key, entry);
        return {
            body: entry.body,
            gzip: entry.gzip
        };
    }
    put(key, stamp, body, gzip = false) {
        if (!Buffer.isBuffer(body)) throw new TypeError("response cache requires a Buffer");
        this.delete(key);
        if (body.length > this.maxBytes || this.maxEntries < 1) return;
        while (this.entries.size >= this.maxEntries || this.bytes + body.length > this.maxBytes) this.delete(this.entries.keys().next().value);
        this.entries.set(key, {
            stamp: stamp,
            body: body,
            gzip: gzip
        });
        this.bytes += body.length;
    }
}