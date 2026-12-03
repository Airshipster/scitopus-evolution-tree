import fs from "node:fs";

import path from "node:path";

import { fileURLToPath } from "node:url";

import { createHash } from "node:crypto";

import { createGunzip } from "node:zlib";

import { once } from "node:events";

import { finished } from "node:stream/promises";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const manifest = JSON.parse(fs.readFileSync(path.join(root, "science/manifest.json"), "utf8"));

const dest = path.join(root, "work/full-tree/taxonomy.sqlite");

async function digest(file) {
    const hash = createHash("sha256");
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest("hex");
}

if (fs.existsSync(dest)) {
    if (fs.statSync(dest).size !== manifest.uncompressedBytes || await digest(dest) !== manifest.sha256) throw Error("Existing scientific index has unexpected contents");
} else {
    const temporary = dest + ".partial", out = fs.createWriteStream(temporary, {
        flags: "wx"
    }), hash = createHash("sha256");
    let bytes = 0;
    try {
        for (const part of manifest.parts) {
            const file = path.join(root, "science", part.file);
            if (fs.statSync(file).size !== part.bytes || await digest(file) !== part.sha256) throw Error("Scientific archive part failed verification");
            for await (const chunk of fs.createReadStream(file).pipe(createGunzip())) {
                hash.update(chunk);
                bytes += chunk.length;
                if (!out.write(chunk)) await once(out, "drain");
            }
        }
        out.end();
        await finished(out);
        if (bytes !== manifest.uncompressedBytes || hash.digest("hex") !== manifest.sha256) throw Error("Scientific index failed verification");
        fs.renameSync(temporary, dest);
    } catch (error) {
        out.destroy();
        try {
            fs.unlinkSync(temporary);
        } catch {}
        throw error;
    }
}