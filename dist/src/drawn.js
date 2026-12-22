import { WRITTEN_SVG } from "./written.js";
/**
 * Whether an add-on's drawing is safe to hand on as the engine's own: elements and attributes of the engine's list
 * alone, well formed, with nothing that points outside the figure. The player and the PNG package hold a figure to
 * the same list. Found here, the whole figure is refused with the reason. Whether a path or a number says anything
 * sensible is not asked here: one that doesn't draws nothing, and the PNG package refuses it.
 *
 * One pass over the text. The answer is what is wrong, or nothing.
 */
const TAG = /<(\/?)([A-Za-z]+)((?: [A-Za-z-]+=(?:"[^"<>]*"|'[^'<>]*'))*)(\/?)>/y;
const ATTRIBUTE = / ([A-Za-z-]+)=(?:"([^"]*)"|'([^']*)')/g;
const STRAY = /&(?!(?:amp|lt|gt|quot|apos|#39);)/;
/** What XML has no place for: control characters, half characters, and two that are no characters. */
// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const KEY = /^[a-z][a-z0-9~]*$/;
const STYLE = "font-variant-numeric:tabular-nums;max-width:100%;height:auto";
/** The most a figure may be along a side, in pixels. */
const MOST_SIDE = 60_000;
/** The most elements open inside one another: the PNG package reads 16, and a panel puts a figure one deeper. */
const MOST_DEPTH = 15;
export function drawingProblem(svg, width, height, id) {
    if (typeof svg !== "string")
        return "its drawing is not text";
    for (const side of [width, height]) {
        if (typeof side !== "number" || !(side > 0) || side > MOST_SIDE)
            return "its size is not one a figure can have";
    }
    if (NOT_XML.test(svg))
        return "it holds a character SVG has no place for";
    if (STRAY.test(svg))
        return "it holds an unescaped &";
    const own = (name) => name === id || (name.startsWith(`${id}-`) && /^[A-Za-z0-9_-]+$/.test(name));
    const ids = new Set();
    const refers = new Set();
    /** What `use` draws, and the ids of what holds a `use`: one in another could draw without end. */
    const used = new Set();
    const holds = new Set();
    const open = [];
    let at = 0;
    while (at < svg.length) {
        const lt = svg.indexOf("<", at);
        const between = svg.slice(at, lt < 0 ? svg.length : lt);
        if (between !== "" && (between.includes(">") || (open.at(-1)?.name !== "text" && between.trim() !== "")))
            return "it has text outside a text element";
        if (lt < 0)
            break;
        TAG.lastIndex = lt;
        const tag = TAG.exec(svg);
        if (tag === null)
            return "it is not well formed";
        at = TAG.lastIndex;
        const [, closes, name, written, closed] = tag;
        if (closes !== "") {
            if (written !== "" || closed !== "" || open.pop()?.name !== name)
                return "it is not well formed";
            if (open.length === 0 && at !== svg.length)
                return "it has something after its end";
            continue;
        }
        const root = lt === 0;
        if (!Object.hasOwn(WRITTEN_SVG, name))
            return `it has a <${name.slice(0, 40)}>, which no figure has`;
        if (root !== (name === "svg") || (root && closed !== ""))
            return "it is not one svg element";
        const allowed = WRITTEN_SVG[name];
        const values = new Map();
        for (const [, key, double, single] of written.matchAll(ATTRIBUTE)) {
            const value = double ?? single ?? "";
            // The engine finds ids again by their double quotes; only a font's name needs the other kind.
            if (single !== undefined && key !== "font-family")
                return "it has an attribute in single quotes";
            const problem = attributeProblem(name, key, value, allowed, own);
            if (problem !== undefined || values.has(key))
                return problem ?? "it is not well formed";
            values.set(key, value);
            const target = key === "href" ? value.slice(1) : /^url\(#(.*)\)$/.exec(value)?.[1];
            if (target !== undefined && key !== "aria-label" && key !== "font-family")
                refers.add(target);
            if (key === "href")
                used.add(target);
        }
        const named = values.get("id");
        if (named !== undefined) {
            if (ids.has(named))
                return "two things in it have one id";
            ids.add(named);
        }
        if (root) {
            const size = `${values.get("width")} ${values.get("height")}`;
            if (values.get("xmlns") === undefined || values.get("viewBox") !== `0 0 ${size}`)
                return "its svg element is not one openFigure writes";
            const near = (written, side) => Math.abs(Number(written) - side) <= 0.01;
            if (!near(values.get("width"), width) || !near(values.get("height"), height))
                return "its size is not its svg element's";
        }
        if (name === "use")
            for (const outer of open)
                if (outer.id !== undefined)
                    holds.add(outer.id);
        if (closed === "" && open.push({ name, id: named }) > MOST_DEPTH)
            return "its elements are nested too deep";
    }
    if (open.length > 0 || at === 0)
        return "it is not well formed";
    for (const target of refers)
        if (!ids.has(target))
            return "it refers to something that is not in it";
    for (const target of used)
        if (holds.has(target))
            return "it has a use inside what a use draws";
    return undefined;
}
function attributeProblem(name, key, value, allowed, own) {
    if (key === "xmlns" && name === "svg")
        return value === "http://www.w3.org/2000/svg" ? undefined : "its svg element is not one openFigure writes";
    // The timeline is the engine's to write, from the steps.
    if (!allowed.includes(key) || key === "data-timeline")
        return `it has ${key.slice(0, 40)} on a <${name}>, which no figure has`;
    if (key === "aria-label" || key === "font-family")
        return undefined;
    if (key === "id")
        return own(value) ? undefined : "an id in it does not start with the figure's";
    if (key === "data-k")
        return KEY.test(value) ? undefined : "a key in it is not lower-case letters and digits";
    if (key === "style")
        return value === STYLE ? undefined : "it has a style of its own";
    if (key === "href")
        return value.startsWith("#") && own(value.slice(1)) ? undefined : "it refers to something outside itself";
    if (key.endsWith("Units"))
        return value === "userSpaceOnUse" ? undefined : `its ${key} are not userSpaceOnUse`;
    if (/NaN|Infinity|undefined/.test(value))
        return `its ${key} is not a number`;
    if (/url|:|\\|&/i.test(value)) {
        const target = /^url\(#(.*)\)$/.exec(value)?.[1];
        return target !== undefined && own(target) ? undefined : "it refers to something outside itself";
    }
    return undefined;
}
