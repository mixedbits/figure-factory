import { n } from "../svg.js";
/** The length a line's dashes are counted along: its own in pixels, or 100 when it is `normal`. */
function spanOf(line) {
    return line.normal === true ? 100 : line.length;
}
function unitOf(line) {
    return line.normal === true ? ' pathLength="100"' : "";
}
export class Marks {
    infos = new Map();
    order = [];
    /** Pixels to one of the figure's units, for an illustration. */
    unit = 1;
    /**
     * Set when a figure's steps are drawn as panels, one drawing for each step: called with each panel's markup once
     * it is whole, it answers with the markup as that step leaves it, and forgets what was noted for the next.
     */
    panelDone;
    counter = 0;
    plan;
    theme;
    id;
    constructor(plan, theme, id) {
        this.plan = plan;
        this.theme = theme;
        this.id = id;
    }
    note(key, info) {
        if (this.infos.has(key))
            return;
        this.infos.set(key, { key, ...info });
        this.order.push(key);
    }
    /** Forgets everything noted, for the same things to be drawn again somewhere else. */
    forget() {
        this.infos.clear();
        this.order.length = 0;
    }
    nextId() {
        this.counter += 1;
        return `${this.id}-m${this.counter}`;
    }
}
let active;
/** Starts collecting for one draw; `endMarks` must follow it, whatever the draw does. */
export function beginMarks(marks) {
    active = marks;
}
export function endMarks() {
    active = undefined;
}
export function marking() {
    return active;
}
function wrapped(key, svg) {
    return `<g data-k="${key}">${svg}</g>`;
}
/** `svg` as the thing `key` names. The same key may be given to several pieces drawn apart. */
export function mark(key, svg, options = {}) {
    if (active === undefined || svg === "")
        return svg;
    active.note(key, { reveal: options.reveal ?? "fade", ...options });
    return wrapped(key, svg);
}
/** Notes a key that has no markup of its own: a series whose bars are its pieces. */
export function markKey(key) {
    active?.note(key, { reveal: "fade" });
}
/** What runs along a diagram's line: a bead, and the trail it leaves so a still shows the way taken. */
const RUN = { bead: 6.5, trail: 2.5, sheen: 0.4 };
/** A trail stops short of its line's end, at the back of the arrowhead there. */
const TRAIL_SHORT = 7;
/**
 * A line as the thing `key` names. When a step draws it in, it is given a mask whose stroke the runtime runs along
 * it; when something runs along it, a short bright dash lies on it, unseen until then. Both are plain markup at rest:
 * a still with them looks like one without.
 */
export function markLine(key, svg, line, options = {}) {
    const marks = active;
    if (marks === undefined || svg === "")
        return svg;
    const info = { reveal: "fade", ...options, length: line.length };
    let out = svg;
    if (marks.plan.draw.has(key) && line.length > 1) {
        // In pixels the dash is a cover longer than the line and has square ends, to take in an arrowhead past the
        // line's end; counted in hundredths nothing may reach past either end, so the ends are cut square at them.
        const covered = line.normal === true ? 100 : line.length + line.cover;
        const cap = line.normal === true ? "butt" : "square";
        const maskId = marks.nextId();
        const pad = line.cover;
        // The mask is sized in the figure's own units: a straight line has no height of its own to size it by.
        const area = `x="${n(line.box.x - pad)}" y="${n(line.box.y - pad)}" width="${n(line.box.w + 2 * pad)}" height="${n(line.box.h + 2 * pad)}"`;
        // One dash as long as the line and a gap longer still: slid along, it uncovers the line from its start.
        const dashes = `${n(covered)} ${n(2 * covered + 10)}`;
        out =
            `<mask id="${maskId}" maskUnits="userSpaceOnUse" ${area}><path data-k="${key}~m" d="${line.d}"${unitOf(line)} fill="none" stroke="#fff" ` +
                `stroke-width="${n(line.cover)}" stroke-linecap="${cap}" stroke-linejoin="round" stroke-dasharray="${dashes}"/></mask>` +
                `<g mask="url(#${maskId})">${svg}</g>`;
        info.reveal = "draw";
        info.hiddenAt = line.normal === true ? covered : covered + line.cover;
    }
    out = wrapped(key, out);
    if (marks.plan.pulse.has(key) && line.length > 1) {
        if (line.within === undefined)
            out += beadAndTrail(marks, key, line, info);
        else
            out += sheen(marks, key, line, info);
    }
    marks.note(key, info);
    return out;
}
/**
 * What runs along a line of a diagram: a bead, unseen until it runs, and under it the trail it leaves. The trail is
 * a key of its own, shown for the step and gone at the next, so a still of the step shows the way that was taken.
 */
function beadAndTrail(marks, key, line, info) {
    const { solid, ink } = marks.theme.hues.blue;
    const span = spanOf(line);
    const reach = Math.max(1, (span * (line.length - TRAIL_SHORT)) / line.length);
    const trail = `<path data-k="${key}~q" d="${line.d}"${unitOf(line)} fill="none" stroke="${solid}" stroke-width="${RUN.trail}" ` +
        `stroke-dasharray="${n(reach)} ${n(2 * span + 10)}"/>`;
    // A dash of no length with round ends is a dot: the bead.
    const bead = `<path data-k="${key}~b" d="${line.d}"${unitOf(line)} fill="none" stroke="${ink}" stroke-width="${RUN.bead}" stroke-linecap="round" ` +
        `stroke-dasharray="0.01 ${n(2 * span + 10)}" opacity="0"/>`;
    info.pulse = [0, -reach];
    info.trail = reach + 1;
    marks.note(`${key}~p`, { reveal: "fade" });
    return wrapped(`${key}~p`, trail) + bead;
}
/** What runs along a ribbon: a sheen across its whole width, kept inside its outline. */
function sheen(marks, key, line, info) {
    const dash = line.length * RUN.sheen;
    const clipId = marks.nextId();
    info.pulse = [dash, -line.length];
    return (`<clipPath id="${clipId}"><path d="${line.within ?? ""}"/></clipPath>` +
        `<path data-k="${key}~b" d="${line.d}" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="${n(line.cover)}" ` +
        `clip-path="url(#${clipId})" stroke-dasharray="${n(dash)} ${n(2 * line.length + 2 * dash + 10)}" opacity="0"/>`);
}
/** The outline that marks a node as where things are now, unseen until something arrives. Follows nothing. */
export function markRing(key, d) {
    const marks = active;
    if (marks === undefined || !marks.plan.ring.has(key))
        return "";
    marks.note(`${key}~r`, { reveal: "fade" });
    return wrapped(`${key}~r`, `<path d="${d}" fill="none" stroke="${marks.theme.hues.blue.solid}" stroke-width="2.25"/>`);
}
