import { BOUNDS, MATERIAL_ALIASES, MATERIALS, OBJECTS, VIEW_ALIASES, VIEWS_NAMED } from "../format.js";
import { LIMITS } from "../limits.js";
import { isBag, listOf, numberOf, textOf } from "../read.js";
import { clamped, Entry, nameIn } from "../reading.js";
import { quoted } from "../report.js";
/** A reference a step makes, as the format writes it: the id it names under the name that id was given. */
function writtenRef(raw, ref, out) {
    if (out.ids.has(ref))
        return out.ids.declare(ref);
    // An edge named by its two ends.
    const ends = ref.split(ARROW);
    if (ends.length === 2 && out.ids.has(ends[0].trim()) && out.ids.has(ends[1].trim()))
        return `${out.ids.declare(ends[0].trim())}>${out.ids.declare(ends[1].trim())}`;
    // A message by its number, or anything by its label: as it was written.
    if (typeof raw === "number" && Number.isInteger(raw))
        return raw;
    return ref;
}
const ARROW = /\s*(?:->|=>|→|>)\s*/;
/** A step's list of names: one name, or a list of them, cut at the limit. */
function readRefs(step, key, out) {
    const value = step.raw(key);
    if (value === undefined)
        return [];
    const where = `${step.where}.${key}`;
    const raw = Array.isArray(value) ? value : [value];
    if (raw.length > LIMITS.stepRefs)
        out.warn(where, `names ${raw.length} things; only the first ${LIMITS.stepRefs} are read`);
    const refs = [];
    const written = [];
    for (const entry of raw.slice(0, LIMITS.stepRefs)) {
        const ref = textOf(entry, LIMITS.label);
        if (ref === "")
            continue;
        refs.push(ref);
        written.push(writtenRef(entry, ref, out));
    }
    step.put(key, written);
    return refs;
}
/** The entries of `{ "name": value }`, cut at the limit. */
function readNamed(step, key, out) {
    const value = step.raw(key);
    if (value === undefined)
        return [];
    const where = `${step.where}.${key}`;
    if (!isBag(value)) {
        out.warn(where, 'must be an object of { "id": value }; ignored');
        return [];
    }
    const entries = Object.entries(value);
    if (entries.length > LIMITS.stepRefs)
        out.warn(where, `names ${entries.length} things; only the first ${LIMITS.stepRefs} are read`);
    return entries.slice(0, LIMITS.stepRefs).map(([name, entry]) => [textOf(name, LIMITS.label), entry]);
}
/** What a step says of the things it names under one verb, written down as `{ "id": value }`. */
function putNamed(step, key, entries, out) {
    if (step.canon === undefined || entries.length === 0)
        return;
    const written = {};
    for (const [ref, value] of entries) {
        const name = String(writtenRef(ref, ref, out));
        // Written with `=`, this one name would not be a key at all.
        if (name !== "__proto__")
            written[name] = value;
    }
    step.put(key, written);
}
/** The furthest a step may move a thing: across the canvas of an illustration, or as far as a solid may be placed. */
function reachOf(spec) {
    if (spec.type === "solid")
        return LIMITS.solidMax;
    return LIMITS.coordMax - LIMITS.coordMin;
}
function offsetOf(value, reach) {
    if (!Array.isArray(value))
        return undefined;
    const x = numberOf(value[0]);
    const y = numberOf(value[1]);
    if (x === undefined || y === undefined)
        return undefined;
    if (Math.abs(x) > reach || Math.abs(y) > reach)
        return undefined;
    if (value.length < 3)
        return { x, y };
    const z = numberOf(value[2]);
    if (z === undefined || Math.abs(z) > reach)
        return undefined;
    return { x, y, z };
}
function readWay(value, reach) {
    const single = offsetOf(value, reach);
    if (single !== undefined)
        return [single];
    const way = [];
    for (const entry of listOf(value).slice(0, LIMITS.movePoints)) {
        const point = offsetOf(entry, reach);
        if (point === undefined)
            return undefined;
        way.push(point);
    }
    if (way.length === 0)
        return undefined;
    return way;
}
function writtenOffset(offset) {
    if (offset.z === undefined)
        return [offset.x, offset.y];
    return [offset.x, offset.y, offset.z];
}
function readMoves(step, reach, out) {
    const moves = [];
    const written = [];
    const where = `${step.where}.move`;
    for (const [ref, entry] of readNamed(step, "move", out)) {
        const way = readWay(entry, reach);
        if (ref === "" || way === undefined) {
            out.warn(`${where}.${quoted(ref)}`, "must be [dx, dy] from where the part was drawn, or a path of them; ignored");
            continue;
        }
        moves.push({ ref, way });
        written.push([ref, way.length === 1 ? writtenOffset(way[0]) : way.map(writtenOffset)]);
    }
    putNamed(step, "move", written, out);
    return moves;
}
function readAmounts(step, key, bounds, out) {
    const amounts = [];
    const where = `${step.where}.${key}`;
    for (const [ref, entry] of readNamed(step, key, out)) {
        const amount = numberOf(entry);
        if (ref === "" || amount === undefined)
            out.warn(`${where}.${quoted(ref)}`, "must be a number; ignored");
        else
            amounts.push({ ref, amount: clamped(amount, bounds, `${where}.${quoted(ref)}`, out) });
    }
    putNamed(step, key, amounts.map(({ ref, amount }) => [ref, amount]), out);
    return amounts;
}
function readView(step, out) {
    const value = step.raw("view");
    if (value === undefined)
        return undefined;
    const where = `${step.where}.view`;
    if (typeof value === "string") {
        const name = nameIn(value, VIEWS_NAMED, VIEW_ALIASES);
        if (name === undefined) {
            out.warn(where, `must be one of: ${VIEWS_NAMED.join(", ")}, or [degrees round, degrees up]; ignored`);
            return undefined;
        }
        step.put("view", name);
        return { name };
    }
    const azimuth = Array.isArray(value) ? numberOf(value[0]) : undefined;
    const elevation = Array.isArray(value) ? numberOf(value[1]) : undefined;
    if (azimuth === undefined || elevation === undefined) {
        out.warn(where, "must be the name of a view, or [degrees round, degrees up]; ignored");
        return undefined;
    }
    const view = { azimuth: clamped(azimuth, BOUNDS.viewRound, where, out), elevation: clamped(elevation, BOUNDS.viewUp, where, out) };
    step.put("view", [view.azimuth, view.elevation]);
    return view;
}
function readSet(step, out) {
    const set = [];
    for (const [ref, entry] of readNamed(step, "set", out)) {
        const material = nameIn(entry, MATERIALS, MATERIAL_ALIASES);
        if (ref === "" || material === undefined)
            out.warn(`${step.where}.set.${quoted(ref)}`, "must name a material; ignored");
        else
            set.push({ ref, material });
    }
    putNamed(step, "set", set.map(({ ref, material }) => [ref, material]), out);
    return set;
}
function readStep(raw, reach, where, out) {
    const step = new Entry(raw, OBJECTS.step, where, out);
    const set = readSet(step, out);
    const view = readView(step, out);
    const draft = {
        caption: step.text("caption", LIMITS.note),
        show: readRefs(step, "show", out),
        hide: readRefs(step, "hide", out),
        focus: readRefs(step, "focus", out),
        run: readRefs(step, "run", out),
        move: readMoves(step, reach, out),
        turn: readAmounts(step, "turn", BOUNDS.stepTurn, out).map(({ ref, amount }) => ({ ref, degrees: amount })),
        grow: readAmounts(step, "grow", BOUNDS.stepGrow, out).map(({ ref, amount }) => ({ ref, factor: amount })),
        set,
    };
    if (view !== undefined)
        draft.view = view;
    return { draft, written: step.canon };
}
/**
 * In a diagram `steps` is also read as another word for its nodes, and in a sequence for its messages. It is the list
 * of what happens only when the figure has that list under its own name.
 */
export function stepsAreMotion(bag, spec) {
    if (spec.type === "sequence")
        return Array.isArray(bag["messages"]);
    if (spec.type === "architecture" || spec.type === "state" || spec.type === "flow")
        return Array.isArray(bag["nodes"]) || Array.isArray(bag["states"]);
    return true;
}
/** The motion a spec asks for, or nothing when it asks for none. A step that can't be read is left out with a warning. */
export function readMotion(bag, spec, out) {
    const animate = bag["animate"] === true;
    const steps = [];
    const written = [];
    if (stepsAreMotion(bag, spec) && bag["steps"] !== undefined) {
        const raw = listOf(bag["steps"]);
        if (raw.length > LIMITS.steps)
            out.leftOut("steps", `has ${raw.length} entries; only the first ${LIMITS.steps} are played`);
        for (let k = 0; k < Math.min(raw.length, LIMITS.steps); k++) {
            const entry = raw[k];
            if (!isBag(entry)) {
                out.leftOut(`steps[${k}]`, "is not an object; left out");
                continue;
            }
            const step = readStep(entry, reachOf(spec), `steps[${k}]`, out);
            steps.push(step.draft);
            if (step.written !== undefined)
                written.push(step.written);
        }
    }
    if (steps.length === 0 && !animate)
        return { draft: undefined, steps: undefined };
    return { draft: { steps, animate }, steps: steps.length > 0 ? written : undefined };
}
