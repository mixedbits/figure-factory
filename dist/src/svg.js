/**
 * Writing SVG as text. Only two things from a spec ever reach the output: text, through `esc`, and numbers, through
 * `n`. Every tag, attribute name, colour and path is the engine's own, so a spec cannot add markup, a link or a style.
 */
import { wellFormed } from "./text.js";
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** `text` safe as SVG text or an attribute value: markup characters escaped, control characters dropped. */
export function esc(text) {
    // eslint-disable-next-line no-control-regex
    const clean = wellFormed(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f￾￿]/g, "");
    return clean.replace(/[&<>"']/g, (ch) => ENTITIES[ch] ?? "");
}
/** A number for an attribute: two decimals at most, and never `NaN` or `Infinity`. */
export function n(value) {
    if (!Number.isFinite(value))
        return "0";
    const rounded = Math.round(value * 100) / 100;
    return String(rounded);
}
/**
 * A coordinate of a dense outline (an illustration's shapes): one decimal, which is below what the eye can see at
 * the sizes drawn and keeps a figure of many curves small.
 */
export function n1(value) {
    if (!Number.isFinite(value))
        return "0";
    const rounded = Math.round(value * 10) / 10;
    if (Object.is(rounded, -0))
        return "0";
    return String(rounded);
}
/** A rounded rectangle as a path: lets one element carry corners of any radius, clamped to the box. */
export function roundedRect(x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    return (`M${n(x + rr)} ${n(y)}h${n(w - 2 * rr)}a${n(rr)} ${n(rr)} 0 0 1 ${n(rr)} ${n(rr)}v${n(h - 2 * rr)}` +
        `a${n(rr)} ${n(rr)} 0 0 1 ${n(-rr)} ${n(rr)}h${n(-(w - 2 * rr))}a${n(rr)} ${n(rr)} 0 0 1 ${n(-rr)} ${n(-rr)}` +
        `v${n(-(h - 2 * rr))}a${n(rr)} ${n(rr)} 0 0 1 ${n(rr)} ${n(-rr)}z`);
}
/**
 * A path through `pts` with each corner rounded by `radius`, or by less where a segment is too short for it. Used for
 * square-routed edges and for polygons with soft corners (`closed`).
 */
export function roundedPath(pts, radius, closed = false) {
    const count = pts.length;
    if (count < 2)
        return "";
    const out = [];
    const first = closed ? 0 : 1;
    const last = closed ? count : count - 1;
    if (!closed) {
        const p = pts[0];
        out.push(`M${n(p.x)} ${n(p.y)}`);
    }
    for (let k = first; k < last; k++) {
        const prev = pts[(k - 1 + count) % count];
        const at = pts[k];
        const next = pts[(k + 1) % count];
        const inLen = Math.hypot(at.x - prev.x, at.y - prev.y);
        const outLen = Math.hypot(next.x - at.x, next.y - at.y);
        const r = Math.min(radius, inLen / 2, outLen / 2);
        if (r < 0.5 || inLen === 0 || outLen === 0) {
            out.push(`${out.length === 0 ? "M" : "L"}${n(at.x)} ${n(at.y)}`);
            continue;
        }
        const ax = at.x - ((at.x - prev.x) / inLen) * r;
        const ay = at.y - ((at.y - prev.y) / inLen) * r;
        const bx = at.x + ((next.x - at.x) / outLen) * r;
        const by = at.y + ((next.y - at.y) / outLen) * r;
        out.push(`${out.length === 0 ? "M" : "L"}${n(ax)} ${n(ay)}Q${n(at.x)} ${n(at.y)} ${n(bx)} ${n(by)}`);
    }
    if (closed) {
        out.push("z");
    }
    else {
        const p = pts[count - 1];
        out.push(`L${n(p.x)} ${n(p.y)}`);
    }
    return out.join("");
}
/** A short deterministic id from `text`, so two figures on one page never share a gradient or filter id. */
export function hashId(text) {
    let h = 0x811c9dc5;
    for (let k = 0; k < text.length; k++) {
        h ^= text.charCodeAt(k);
        h = Math.imul(h, 0x01000193);
    }
    return "f" + (h >>> 0).toString(36);
}
/**
 * Whether `text` can be the prefix of every id inside one SVG: a plain name, so nothing a host passes on from
 * elsewhere can break out of an attribute. Named definitions are `<id>-card`, `<id>-lift`…; numbered ones are
 * `<id>-1`, `<id>-2`…
 */
export function isPlainId(text) {
    return /^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(text);
}
