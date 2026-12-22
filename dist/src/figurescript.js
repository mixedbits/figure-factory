import { ALL_TYPES, ID_PATTERN, OBJECTS, PART_SHAPE_ALIASES } from "./format.js";
import { NO_KINDS } from "./kinds.js";
import { LIMITS } from "./limits.js";
import { expandTile, tileAt } from "./tiles.js";
/** Internal, already size-checked FigureScript data. The private brand cannot be
 * supplied in model text. It keeps large numeric tables on the text size budget. */
export class ScriptData {
    #data;
    constructor(data) {
        this.#data = data;
    }
    static unwrap(input) {
        return input !== null && typeof input === "object" && #data in input ? input.#data : undefined;
    }
    toJSON() {
        return this.#data;
    }
}
// A row appends to a v1 list. Only the leading fields are positional. The same
// table drives both directions so new v1 properties need no grammar changes.
const rows = new Map([
    ["node", ["nodes", "id", "label"]],
    ["group", ["groups", "id", "label"]],
    ["edge", ["edges", "from", "to", "label"]],
    ["participant", ["participants", "id", "label"]],
    ["message", ["messages", "from", "to", "label"]],
    ["series", ["series", "label", "values"]],
    ["slice", ["slices", "label", "value"]],
    ["function", ["functions", "label", "expr"]],
    ["part", ["parts"]],
    ["arrow", ["flows", "path"]],
    ["solid", ["solids"]],
    ["vector", ["vectors"]],
    ["atom", ["atoms", "at", "label"]],
    ["step", ["steps", "caption"]],
]);
const shapes = ["rect", "ellipse", "blob", "poly", "path", "capsule", "ring", "sector", "band", "tube", "link", "tree"];
for (const shape of shapes)
    rows.set(shape, ["parts", "material", shape]);
const commands = new Map();
for (const [word, [list]] of rows)
    if (!commands.has(list))
        commands.set(list, word);
function fail(reason) {
    throw new SyntaxError(reason);
}
// Split only at whitespace outside strings and JSON containers. No expression
// evaluation, substitutions, recursion or lookups through input-controlled paths.
function tokens(line) {
    const words = [];
    let start = 0;
    let depth = 0;
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quoted && c === "\\")
            i++;
        else if (c === '"')
            quoted = !quoted;
        else if (!quoted) {
            if (c === "[" || c === "{")
                depth++;
            else if (c === "]" || c === "}")
                depth--;
            else if (!depth && /\s/.test(c)) {
                if (i > start)
                    words.push(line.slice(start, i));
                start = i + 1;
            }
            if (depth < 0 || depth > 64)
                fail("check brackets and nesting (64 levels maximum)");
        }
    }
    if (quoted || depth)
        fail("close strings, arrays and objects on the same line");
    if (start < line.length)
        words.push(line.slice(start));
    return words;
}
const bare = /^[a-zA-Z0-9_*.+-]+$/;
const literal = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)$/;
/** In an add-on's kind a word may have any sign in it but a quote or a bracket: `Rd8#`, `f3>e5`. */
const plain = /^[^\s"'`{}[\]\\]+$/;
function value(token, added = false) {
    if ((added ? plain : bare).test(token) && !literal.test(token))
        return token;
    try {
        return JSON.parse(token);
    }
    catch {
        return fail("use a word, a double-quoted string or a JSON value");
    }
}
/** Read one edit value with the same nesting and quoting limits as a row. */
export function editValue(text) {
    const words = tokens(text);
    if (words.length !== 1)
        fail("expected a single value");
    const parsed = value(words[0]);
    // tokens has already bounded container depth. Overflow inside a series must
    // never turn into a chart gap when that series is written as JSON.
    function finite(v) {
        if (typeof v === "number")
            return Number.isFinite(v);
        return v === null || typeof v !== "object" || Object.values(v).every(finite);
    }
    if (!finite(parsed))
        fail("expected finite numbers");
    return parsed;
}
function put(target, key, entry) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key) || Object.hasOwn(Object.prototype, key))
        fail("expected a field name");
    if (Object.hasOwn(target, key))
        fail("give each field only once");
    target[key] = entry;
}
function append(item, fields, args, added = false) {
    let named = false;
    for (const [index, arg] of args.entries()) {
        const at = arg.indexOf("=");
        if (at > 0 && /^[a-zA-Z]\w*$/.test(arg.slice(0, at))) {
            named = true;
            put(item, arg.slice(0, at), value(arg.slice(at + 1), added));
        }
        else {
            if (named || index >= fields.length)
                fail("quote text with spaces and put key=value options last");
            put(item, fields[index], value(arg, added));
        }
    }
}
// Native animation rows build the same bounded drive object as the v1 JSON spelling.
// Keep this state separate from JSON input so two spellings cannot overwrite each other.
const driveId = new RegExp(ID_PATTERN);
function addDrive(motion, token, options) {
    const id = token.startsWith('"') ? value(token) : token;
    if (typeof id !== "string" || !driveId.test(id) || id === "__proto__") {
        fail("expected a part or flow id");
    }
    const parts = (motion.parts ??= Object.create(null));
    if (Object.hasOwn(parts, id))
        fail("give each drive id only once");
    if (Object.keys(parts).length >= LIMITS.driven)
        fail(`at most ${LIMITS.driven} driven parts`);
    parts[id] = options;
}
function motionRow(motion, name, args) {
    if (name === "fixed") {
        if (!args.length)
            fail("expected fixed followed by one or more ids");
        for (const token of args)
            addDrive(motion, token, { fixed: true });
        return;
    }
    const item = Object.create(null);
    if (name === "phase") {
        const phases = (motion.phases ??= []);
        if (phases.length >= LIMITS.phases)
            fail(`at most ${LIMITS.phases} phases`);
        append(item, ["to", "caption"], args);
        if (item.to === undefined)
            fail("expected phase end and optional caption");
        phases.push(item);
        return;
    }
    if (!args.length)
        fail("expected drive id key=value");
    append(item, [], args.slice(1));
    addDrive(motion, args[0], item);
}
function options(item) {
    return Object.entries(item).map(([key, entry]) => key + "=" + encode(entry));
}
function writeMotion(lines, motion) {
    const { period, parts, phases, ...settings } = motion;
    // Older JSON may name parts outside the v1 id grammar. Preserve that spelling.
    if (Object.keys(parts ?? {}).some(id => !driveId.test(id))) {
        lines.push("motion " + JSON.stringify(motion));
        return;
    }
    const header = ["motion"];
    if (period !== undefined)
        header.push(encode(period));
    lines.push([...header, ...options(settings)].join(" "));
    let fixed = [];
    function flush() {
        if (fixed.length)
            lines.push("fixed " + fixed.join(" "));
        fixed = [];
    }
    for (const [id, drive] of Object.entries((parts ?? {}))) {
        const fields = options(drive);
        if (fields.length === 1 && fields[0] === "fixed=true") {
            fixed.push(encode(id));
        }
        else {
            flush();
            lines.push(["drive", encode(id), ...fields].join(" "));
        }
    }
    flush();
    for (const { to, caption, ...extra } of (phases ?? [])) {
        const row = ["phase", encode(to)];
        if (caption !== undefined)
            row.push(JSON.stringify(caption));
        lines.push([...row, ...options(extra)].join(" "));
    }
}
// Only illustration rows use the finer grid. Embedded v1 fields (including
// motion and panels) already have their own units and pass through unchanged.
const distances = new Set([
    ...shapes, ...Object.keys(PART_SHAPE_ALIASES), ...OBJECTS.flow.spellings.path,
    "width", "length", "r", "inner", "anchor",
]);
function geometry(item, convert) {
    function numbers(v) {
        if (Array.isArray(v))
            return v.map(numbers);
        return typeof v === "number" ? convert(v) : v;
    }
    const result = { ...item };
    for (const [key, v] of Object.entries(item)) {
        if (key === "repeat" && v && typeof v === "object" && Object.hasOwn(v, "along")) {
            result[key] = { ...v, along: numbers(v.along) };
        }
        else if (key === "sector" && Array.isArray(v)) {
            result[key] = v.map((n, i) => i < 3 ? numbers(n) : n);
        }
        else if (key === "path" && typeof v === "string") {
            result[key] = v.replace(/-?(?:\d+\.?\d*|\.\d+)/g, token => {
                // In SVG a minus sign may also separate two coordinates (e.g. L200-0).
                const n = convert(Number(token));
                return Object.is(n, -0) ? "-0" : String(n);
            });
        }
        else if (distances.has(key)) {
            result[key] = numbers(v);
        }
    }
    return result;
}
/** Pick the smallest exact grid, retaining the original spelling for higher precision. */
function gridFor(spec) {
    if (spec.type !== "illustration")
        return 100;
    let factor = 1;
    for (const list of [spec.parts, spec.flows]) {
        if (!Array.isArray(list))
            continue;
        for (const item of list) {
            const mapped = geometry(item, n => {
                while (factor <= 100 && Math.round(n * factor) / factor !== n)
                    factor *= 10;
                return n;
            });
            // Rewriting a noncanonical SVG path could change its spelling or token boundaries.
            if (factor > 100 || (typeof item.path === "string" && mapped.path !== item.path))
                return 100;
        }
    }
    return 100 * factor;
}
/** Called on bounded input. Leave JSON (including the reader's prose and fence repairs) to readJson. */
export function readScript(text, kinds = NO_KINDS) {
    const fence = /^```figurescript[ \t]*\r?\n/i.exec(text);
    if (fence) {
        if (!text.endsWith("\n```"))
            return { ok: false, message: "FigureScript: close the code fence" };
        text = text.slice(fence[0].length, -3).trim();
    }
    const type = /^[a-z]+(?=\s|$)/.exec(text)?.[0];
    // A kind from an add-on has rows of its own, and none of the core's.
    const added = type ? kinds.get(type) : undefined;
    const missing = type ? kinds.missing(type) : undefined;
    if (!type || !(ALL_TYPES.includes(type) || added || missing)) {
        return fence ? { ok: false, message: "FigureScript line 1: start with a figure type" } : undefined;
    }
    // A prose heading such as "flow diagram:" can also precede a complete JSON spec.
    if (!fence && /^[^\n"{]*(?:\n\s*)?(?:```json\s*)?\{/.test(text))
        return undefined;
    // Text that only starts with the word may still hold a spec as JSON: the reader looks for that first.
    if (missing)
        return fence ? { ok: false, message: missing } : undefined;
    const spec = Object.create(null);
    spec.type = type;
    const lists = new Map();
    const lines = text.split("\n");
    let motion;
    let factor = 1;
    let i = 0;
    try {
        for (; i < lines.length; i++) {
            const [name, ...args] = tokens(lines[i]);
            if (!name)
                continue;
            if (i === 0) {
                if (args.length > 1)
                    fail('start with the type and an optional "title"');
                if (args.length)
                    put(spec, "title", value(args[0], added !== undefined));
                continue;
            }
            if (type === "illustration" && name === "motion" && !args[0]?.startsWith("{")) {
                const settings = Object.create(null);
                append(settings, ["period"], args);
                if (["parts", "phases", "stages"].some(key => Object.hasOwn(settings, key))) {
                    fail("use drive and phase rows after motion");
                }
                put(spec, "motion", settings);
                motion = settings;
                continue;
            }
            if (!added && (name === "drive" || name === "fixed" || name === "phase")) {
                if (!motion)
                    fail("start with a motion row in an illustration");
                motionRow(motion, name, args);
                continue;
            }
            if (!added && name === "grid") {
                if (type !== "illustration" || factor !== 1 || lists.size || args.length !== 1 ||
                    (args[0] !== "1000" && args[0] !== "10000")) {
                    fail("use grid 1000 or grid 10000 once before illustration rows");
                }
                factor = Number(args[0]) / 100;
                continue;
            }
            const tile = name === "tile" && type === "illustration";
            const row = (added?.rows ?? rows).get(tile ? args[4] ?? "" : name);
            if (tile && row?.[0] !== "parts")
                fail("tile expects columns rows dx dy and a shape");
            if (!row || (!added && name === "series" && args.length === 1 && args[0].startsWith("["))) {
                if (args.length !== 1)
                    fail('use one field and one value, e.g. caption "Cache hit"');
                put(spec, name.toLowerCase() === "version" ? "version" : name, value(args[0], added !== undefined));
                continue;
            }
            const [list, ...fields] = row;
            if (!args.length)
                fail(`expected ${name} ${fields.join(" ") || "key=value"}`);
            const item = Object.create(null);
            append(item, fields, tile ? args.slice(5) : args, added !== undefined);
            if (!lists.has(list)) {
                const entries = [];
                put(spec, list, entries);
                lists.set(list, entries);
            }
            const scaled = factor > 1 && (list === "parts" || list === "flows");
            const entries = lists.get(list);
            if (!scaled && !tile) {
                entries.push(item);
                continue;
            }
            const items = tile ? expandTile(args.slice(0, 5), item, LIMITS.parts - entries.length) : [item];
            for (const part of items)
                entries.push(scaled ? geometry(part, n => {
                    if (!Number.isSafeInteger(n))
                        fail("use whole numbers for grid coordinates");
                    return n / factor;
                }) : part);
        }
        return { ok: true, value: spec, repairs: [] };
    }
    catch (error) {
        if (!(error instanceof SyntaxError))
            throw error;
        return { ok: false, message: `FigureScript line ${i + 1}: ${error.message}` };
    }
}
export function encode(v) {
    if (typeof v === "string" && bare.test(v) && !literal.test(v))
        return v;
    return JSON.stringify(v);
}
function writeRow(command, item, table) {
    if (table === rows && command === "part" && Object.hasOwn(item, "material")) {
        command = shapes.find((shape) => Object.hasOwn(item, shape)) ?? command;
    }
    const [, ...fields] = table.get(command);
    const words = [command];
    const rest = new Set(Object.keys(item));
    for (const key of fields) {
        if (!rest.delete(key))
            break;
        words.push(encode(item[key]));
    }
    for (const key of rest)
        words.push(key + "=" + encode(item[key]));
    return words.join(" ");
}
/** Only called on canonical v1 data. Any other top-level field fits in one property line. */
export function writeScript(spec, kinds = NO_KINDS) {
    const added = kinds.get(String(spec.type));
    const lines = [String(spec.type) + (spec.title === undefined ? "" : " " + JSON.stringify(spec.title))];
    const grid = gridFor(spec);
    if (grid !== 100)
        lines.push("grid " + grid);
    for (const [key, entry] of Object.entries(spec)) {
        if (key === "type" || key === "title" || key === "version")
            continue;
        if (key === "motion" && spec.type === "illustration") {
            writeMotion(lines, entry);
            continue;
        }
        const command = (added?.commands ?? commands).get(key);
        if (command && Array.isArray(entry) && entry.length && entry.every((item) => item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length > 0)) {
            const scaled = !added && grid !== 100 && (key === "parts" || key === "flows");
            const items = scaled ? entry.map(item => geometry(item, n => Math.round(n * (grid / 100)))) : entry;
            for (let i = 0; i < items.length; i++) {
                const tile = !added && key === "parts" ? tileAt(items, i) : undefined;
                const row = writeRow(command, items[i], added?.rows ?? rows);
                if (tile) {
                    lines.push(`tile ${tile.columns} ${tile.rows} ${tile.dx} ${tile.dy} ${row}`);
                    i += tile.rows * tile.columns - 1;
                }
                else
                    lines.push(row);
            }
        }
        else {
            lines.push(key + " " + encode(entry));
        }
    }
    return lines.join("\n");
}
