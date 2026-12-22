import { drawingProblem } from "./drawn.js";
import { ALL_TYPES, KNOWN_ADD_ONS, TYPE_ALIASES } from "./format.js";
import { LIMITS } from "./limits.js";
import { textOf } from "./read.js";
import { FIGURE_SCHEMA, schemaWith } from "./schema.js";
/** An add-on that can't be used as it is: a mistake in its code, not in a spec. */
export class KindFailure extends Error {
}
const EVERY_FIGURE = ["version", "type", "title", "subtitle", "caption"];
/** What a spec's first word may be that is no kind. */
const TAKEN = ["use", "chart", "steps", "figurescript"];
const FIELD = /^[A-Za-z][A-Za-z0-9_]*$/;
const KEY = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
function isField(name) {
    return typeof name === "string" && FIELD.test(name) && !Object.hasOwn(Object.prototype, name);
}
export class Kinds {
    added = new Map();
    words = new Map();
    /** The schema of a spec this engine reads. */
    schema;
    constructor(kinds = []) {
        for (const kind of kinds)
            this.add(kind);
        this.schema = kinds.length === 0 ? FIGURE_SCHEMA : schemaWith(kinds);
    }
    add(kind) {
        const { type, aliases = [], rows = {}, properties } = kind;
        const wrong = (what) => {
            throw new Error(`figure kind "${String(type).slice(0, 40)}": ${what}`);
        };
        if (typeof type !== "string" || !/^[a-z]{2,24}$/.test(type))
            wrong("its type must be 2 to 24 lower-case letters");
        for (const word of [type, ...aliases]) {
            if (typeof word !== "string" || !/^[a-z0-9]{2,40}$/.test(word))
                wrong("an alias must be lower-case letters and digits");
            const taken = ALL_TYPES.includes(word) || TYPE_ALIASES[word] !== undefined || TAKEN.includes(word) || Object.hasOwn(Object.prototype, word);
            if (taken || this.words.has(word))
                wrong(`"${word}" is another kind's name already`);
            this.words.set(word, type);
        }
        if (typeof kind.help !== "string" || !kind.help.startsWith("## "))
            wrong("its help must start with a ## heading");
        for (const name of Object.keys(properties)) {
            if (!isField(name) || EVERY_FIGURE.includes(name))
                wrong(`"${name.slice(0, 40)}" can't be a key of its own`);
        }
        const table = new Map();
        const commands = new Map();
        for (const [word, row] of Object.entries(rows)) {
            // A row's word that is also a key would leave a line with two readings.
            if (!isField(word) || EVERY_FIGURE.includes(word) || Object.hasOwn(properties, word))
                wrong(`"${word.slice(0, 40)}" can't be a row`);
            const [list, ...fields] = row;
            if (!Object.hasOwn(properties, list))
                wrong(`its row "${word}" adds to "${list}", which is not one of its keys`);
            if (!fields.every(isField) || new Set(fields).size !== fields.length)
                wrong(`its row "${word}" has a field that can't be one`);
            table.set(word, row);
            if (!commands.has(list))
                commands.set(list, word);
        }
        this.added.set(type, { kind, rows: table, commands });
    }
    get types() {
        return [...this.added.keys()];
    }
    get(type) {
        return this.added.get(type);
    }
    /** The kind a word names, by its type or an alias. */
    named(word) {
        return this.words.get(word);
    }
    /** What to say of a spec whose type is an add-on's that is not here, if it is a known one. */
    missing(type) {
        const name = KNOWN_ADD_ONS[type];
        if (name === undefined || this.words.has(type))
            return undefined;
        return `"${type}" is drawn by an add-on, ${name}, which this engine doesn't have`;
    }
}
export const NO_KINDS = new Kinds();
/** Runs an add-on's own code: what it throws refuses the figure, and says which kind it was. */
export function asked(kind, what, run) {
    try {
        return run();
    }
    catch (error) {
        if (error instanceof KindFailure)
            throw error;
        throw new KindFailure(`${kind.type}: the add-on failed to ${what} this figure`);
    }
}
/** The steps an add-on gives, as the engine plans them. */
export function planOf(kind, given) {
    const wrong = (what) => {
        throw new KindFailure(`${kind.type}: the add-on's steps ${what}`);
    };
    const keys = (list) => {
        const all = [...new Set(list ?? [])];
        for (const key of all)
            if (typeof key !== "string" || !KEY.test(key))
                wrong("name a key that is not letters and digits");
        return all;
    };
    if (given.steps.length > LIMITS.steps)
        wrong(`are ${given.steps.length}; the most is ${LIMITS.steps}`);
    const steps = given.steps.map((step) => {
        const pose = new Map();
        for (const [key, way] of Object.entries(step.move ?? {})) {
            keys([key]);
            if (way.length === 0 || way.length > LIMITS.movePoints || !way.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)))
                wrong("move something along what is no way");
            pose.set(key, { way: way.map(({ x, y }) => ({ x, y })), rot: 0, scale: 1 });
        }
        return { caption: textOf(step.caption, LIMITS.note), show: keys(step.show), hide: keys(step.hide), focus: keys(step.focus), run: [], pose, swap: [] };
    });
    return { steps, hidden: new Set(keys(given.hidden)), draw: new Set(keys(given.draw)), pulse: new Set(), ring: new Set(), solid: false };
}
/** An add-on's drawing, held to what the engine itself writes. `most` is the most characters a figure may be. */
export function drawAdded(kind, data, setting, most) {
    return asked(kind, "draw", () => {
        const drawn = kind.draw(data, setting);
        // One too large is refused for its size where every figure is, without being read here first.
        if (typeof drawn.svg === "string" && drawn.svg.length > most)
            return drawn;
        const problem = drawingProblem(drawn.svg, drawn.width, drawn.height, setting.id);
        if (problem !== undefined)
            throw new KindFailure(`${kind.type}: the add-on's drawing can't be shown: ${problem}`);
        if (drawn.unit !== undefined && !(drawn.unit > 0 && Number.isFinite(drawn.unit)))
            throw new KindFailure(`${kind.type}: the add-on's unit is not a size`);
        return drawn;
    });
}
