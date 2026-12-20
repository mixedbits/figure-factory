import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { initWasm, Resvg as ResvgWasm } from "@resvg/resvg-wasm";
export async function draw(job) {
    // A text with characters from the system's fonts is first set as outlines; then only the bundled font is needed.
    const svg = job.more.length === 0 ? job.svg : await outlined(job);
    const resvg = new Resvg(svg, {
        font: { fontFiles: job.fonts, loadSystemFonts: false, defaultFontFamily: job.family, sansSerifFamily: job.family },
        fitTo: { mode: "zoom", value: job.scale },
        logLevel: "off",
    });
    // resvg gives the size it read rounded to a whole pixel.
    if (Math.abs(resvg.width - job.width) > 1 || Math.abs(resvg.height - job.height) > 1)
        return undefined;
    return new Uint8Array(resvg.render().asPng());
}
let ready;
/** Font files read so far, kept for the next figure: a system's CJK font is tens of megabytes. */
const read = new Map();
const MOST_KEPT = 8;
/**
 * The SVG with every text set as outlines, by resvg's WebAssembly build, which takes fonts as bytes. The native
 * build reads a font file again for every text it sets, which for a large font (a CJK one) takes seconds a figure;
 * the outlines are the same either way.
 */
async function outlined(job) {
    ready ??= initWasm(readFileSync(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm"))));
    await ready;
    const fontBuffers = [...job.fonts, ...job.more].map((path) => {
        let bytes = read.get(path);
        if (bytes === undefined) {
            if (read.size >= MOST_KEPT)
                read.clear();
            bytes = new Uint8Array(readFileSync(path));
            read.set(path, bytes);
        }
        return bytes;
    });
    const resvg = new ResvgWasm(job.svg, { font: { fontBuffers, defaultFontFamily: job.family, sansSerifFamily: job.family } });
    try {
        return resvg.toString();
    }
    finally {
        resvg.free();
    }
}
if (process.send !== undefined) {
    process.on("message", (job) => {
        const answer = draw(job).then((png) => (png === undefined ? { id: job.id, failed: true } : { id: job.id, png }), () => ({ id: job.id, failed: true }));
        void answer.then((sent) => process.send(sent));
    });
}
