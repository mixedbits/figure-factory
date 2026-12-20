import { fileURLToPath } from "node:url";
import { LIGHT, renderFigure } from "figurefactory";
import { shapeOf } from "./allow.js";
import { has, rangesOfFile } from "./fonts.js";
import { drawApart } from "./pool.js";
const DEFAULT_SCALE = 2;
const LEAST_SCALE = 0.25;
const MOST_SCALE = 4;
const DEFAULT_TIMEOUT = 10_000;
const LEAST_TIMEOUT = 100;
const MOST_TIMEOUT = 30_000;
/** How long finding the system's fonts for a figure may take, apart from its `timeout`: the first time, they are listed. */
const FONT_TIME = 20_000;
/**
 * The most pixels one image may have: 8 million, 32 MB as RGBA while it is drawn. Beside memory it bounds time: a
 * diagram's soft shadow is the costliest thing resvg draws, and the densest diagram the limits allow takes seconds.
 */
const MOST_PIXELS = 8_000_000;
const FONT_FAMILY = "Liberation Sans";
const FONT_FILES = ["LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationSans-Italic.ttf"].map((name) => fileURLToPath(new URL(`../fonts/${name}`, import.meta.url)));
/** The characters the bundled font has; its faces have the same. */
const BUNDLED = rangesOfFile(FONT_FILES[0]);
const COULD_NOT = "png: could not be drawn";
const NOT_THE_ENGINES = "png: only a figure the engine drew can be made a PNG";
/**
 * Draws a figure from a spec, as `renderFigure` does, and makes it a PNG. Never throws and never rejects: a spec that
 * is refused, or an image that could not be made, comes back with the errors.
 */
export async function renderPng(input, given = {}) {
    try {
        const options = optionsOf(given);
        const figureOptions = {
            theme: options.theme,
            maxWidth: options.maxWidth,
            step: options.step,
            stepsAsPanels: options.stepsAsPanels,
            print: options.print,
        };
        return await toPng(renderFigure(input, figureOptions), { scale: options.scale, timeout: options.timeout });
    }
    catch {
        return { ok: false, errors: [COULD_NOT], warnings: [] };
    }
}
/**
 * A result of `renderFigure` as a PNG. Never throws and never rejects. Only what the engine could have drawn is
 * taken: an SVG with anything the engine never writes, or with more of anything than it writes, or whose size is not
 * the size the result gives, is refused.
 */
export async function toPng(result, given = {}) {
    try {
        return await makePng(result, given);
    }
    catch {
        return { ok: false, errors: [COULD_NOT], warnings: [] };
    }
}
async function makePng(result, given) {
    if (typeof result !== "object" || result === null)
        return { ok: false, errors: [NOT_THE_ENGINES], warnings: [] };
    const warnings = strings(result.warnings);
    if (result.ok !== true)
        return { ok: false, errors: strings(result.errors), warnings };
    const { svg, width, height } = result;
    const shape = typeof svg === "string" ? shapeOf(svg) : undefined;
    if (shape === undefined || !sameSize(shape.width, width) || !sameSize(shape.height, height))
        return { ok: false, errors: [NOT_THE_ENGINES], warnings };
    const mustFix = strings(result.mustFix);
    const advice = strings(result.advice);
    const notes = strings(result.notes);
    const options = optionsOf(given);
    const asked = within(options.scale, DEFAULT_SCALE, LEAST_SCALE, MOST_SCALE);
    const timeout = within(options.timeout, DEFAULT_TIMEOUT, LEAST_TIMEOUT, MOST_TIMEOUT);
    const scale = fittedScale(asked, width, height);
    if (scale < asked)
        note(`png: drawn at scale ${scale}, not ${asked}, to keep the image within ${MOST_PIXELS / 1_000_000} million pixels`, advice, notes);
    // The engine names a stack of system fonts; here every text is set in the font this package brings, whose widths
    // are within the engine's table, so the picture is the same wherever it is made.
    const text = svg.split(`font-family='${LIGHT.font}'`).join(`font-family="${FONT_FAMILY}"`);
    const missing = missingFrom(shape.text);
    const job = { svg: text, scale, width, height, fonts: FONT_FILES, missing, family: FONT_FAMILY, fontTime: FONT_TIME, drawTime: timeout };
    const outcome = await drawApart(job, Date.now() + timeout);
    const answered = { ok: true, svg, width, height, scale, warnings, mustFix, advice, notes };
    if (outcome === "failed")
        return { ok: false, errors: [COULD_NOT], warnings };
    if (typeof outcome === "object") {
        if (outcome.none.length > 0) {
            const more = outcome.none.length > 5 ? " and more" : "";
            note(`png: no font on this machine has ${outcome.none.slice(0, 5).map(named).join(", ")}${more}; drawn as boxes`, advice, notes);
        }
        return { ...answered, png: outcome.png };
    }
    // The figure is at fault only when drawing it took too long or too much: then it is a must-fix.
    const blame = BLAME[outcome].replace("{timeout}", String(timeout));
    if (outcome === "late" || outcome === "too large")
        return { ...answered, png: undefined, mustFix: [...mustFix, blame], notes: [...notes, blame] };
    return { ...answered, png: undefined, notes: [...notes, blame] };
}
/** What each way of not getting a PNG says. */
const BLAME = {
    late: "png: took more than {timeout} ms to draw, so there is no PNG; the SVG is whole: use fewer or simpler parts, or a smaller scale",
    "too large": "png: needed more memory to draw than it may have, so there is no PNG; the SVG is whole: use fewer or simpler parts, or a smaller scale",
    "fonts late": "png: finding this machine's fonts for the figure's text took too long, so there is no PNG this time; the SVG is whole",
    busy: "png: every drawing process was busy for {timeout} ms, so there is no PNG this time; the SVG is whole",
};
function note(message, advice, notes) {
    advice.push(message);
    notes.push(message);
}
function named(code) {
    return `«${String.fromCodePoint(code)}» (U+${code.toString(16).toUpperCase().padStart(4, "0")})`;
}
/** The characters of `text` the bundled font lacks: the system's fonts are looked through for them. */
function missingFrom(text) {
    const missing = new Set();
    for (const character of text) {
        const code = character.codePointAt(0) ?? 0;
        // Joiners and variation selectors belong to the character before them: no font is looked for for them.
        const joining = code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f);
        if (code >= 0x80 && !joining && !has(BUNDLED, code))
            missing.add(code);
    }
    return [...missing];
}
/** The engine writes a size to a hundredth. */
function sameSize(written, given) {
    return typeof given === "number" && Number.isFinite(given) && given > 0 && Math.abs(written - given) < 0.01;
}
/** The most notes of one kind a result is read for: the engine gives a few dozen at most. */
const MOST_NOTES = 1000;
/** The strings of a list a result holds, its first few hundred at most; nothing for anything else. */
function strings(value) {
    if (!Array.isArray(value))
        return [];
    const found = [];
    const length = Math.min(Number(value.length) || 0, MOST_NOTES);
    for (let k = 0; k < length; k++) {
        const item = value[k];
        if (typeof item === "string")
            found.push(item);
    }
    return found;
}
function optionsOf(given) {
    if (typeof given !== "object" || given === null || Array.isArray(given))
        return {};
    return given;
}
function within(given, fallback, least, most) {
    if (typeof given !== "number" || !Number.isFinite(given) || given <= 0)
        return fallback;
    return Math.max(least, Math.min(most, given));
}
/** `asked`, or the largest scale under it, to a hundredth, at which the image has no more than its most pixels. */
function fittedScale(asked, width, height) {
    const area = Math.max(1, width) * Math.max(1, height);
    if (area * asked * asked <= MOST_PIXELS)
        return asked;
    return Math.max(0.01, Math.floor(Math.sqrt(MOST_PIXELS / area) * 100) / 100);
}
