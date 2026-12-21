import { ALL_TYPES } from "./format.js";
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
function value(token) {
    if (bare.test(token) && !literal.test(token))
        return token;
    try {
        return JSON.parse(token);
    }
    catch {
        return fail("use a word, a double-quoted string or a JSON value");
    }
}
function put(target, key, entry) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key) || Object.hasOwn(Object.prototype, key))
        fail("expected a field name");
    if (Object.hasOwn(target, key))
        fail("give each field only once");
    target[key] = entry;
}
function append(item, fields, args) {
    let named = false;
    for (const [index, arg] of args.entries()) {
        const at = arg.indexOf("=");
        if (at > 0 && /^[a-zA-Z]\w*$/.test(arg.slice(0, at))) {
            named = true;
            put(item, arg.slice(0, at), value(arg.slice(at + 1)));
        }
        else {
            if (named || index >= fields.length)
                fail("quote text with spaces and put key=value options last");
            put(item, fields[index], value(arg));
        }
    }
}
/** Called on bounded input. Leave JSON (including the reader's prose and fence repairs) to readJson. */
export function readScript(text) {
    const fence = /^```figurescript[ \t]*\r?\n/i.exec(text);
    if (fence) {
        if (!text.endsWith("\n```"))
            return { ok: false, message: "FigureScript: close the code fence" };
        text = text.slice(fence[0].length, -3).trim();
    }
    const type = /^[a-z]+(?=\s|$)/.exec(text)?.[0];
    if (!type || !ALL_TYPES.includes(type)) {
        return fence ? { ok: false, message: "FigureScript line 1: start with a figure type" } : undefined;
    }
    // A prose heading such as "flow diagram:" can also precede a complete JSON spec.
    if (!fence && /^[^\n"{]*(?:\n\s*)?(?:```json\s*)?\{/.test(text))
        return undefined;
    const spec = Object.create(null);
    spec.type = type;
    const lists = new Map();
    const lines = text.split("\n");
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
                    put(spec, "title", value(args[0]));
                continue;
            }
            const row = rows.get(name);
            if (!row || (name === "series" && args.length === 1 && args[0].startsWith("["))) {
                if (args.length !== 1)
                    fail('use one field and one value, e.g. caption "Cache hit"');
                put(spec, name.toLowerCase() === "version" ? "version" : name, value(args[0]));
                continue;
            }
            const [list, ...fields] = row;
            if (!args.length)
                fail(`expected ${name} ${fields.join(" ") || "key=value"}`);
            const item = Object.create(null);
            append(item, fields, args);
            if (!lists.has(list)) {
                const entries = [];
                put(spec, list, entries);
                lists.set(list, entries);
            }
            lists.get(list).push(item);
        }
        return { ok: true, value: spec, repairs: [] };
    }
    catch (error) {
        if (!(error instanceof SyntaxError))
            throw error;
        return { ok: false, message: `FigureScript line ${i + 1}: ${error.message}` };
    }
}
function encode(v) {
    if (typeof v === "string" && bare.test(v) && !literal.test(v))
        return v;
    return JSON.stringify(v);
}
function writeRow(command, item) {
    if (command === "part" && Object.hasOwn(item, "material")) {
        command = shapes.find((shape) => Object.hasOwn(item, shape)) ?? command;
    }
    const [, ...fields] = rows.get(command);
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
export function writeScript(spec) {
    const lines = [String(spec.type) + (spec.title === undefined ? "" : " " + JSON.stringify(spec.title))];
    for (const [key, entry] of Object.entries(spec)) {
        if (key === "type" || key === "title" || key === "version")
            continue;
        const command = commands.get(key);
        if (command && Array.isArray(entry) && entry.length && entry.every((item) => item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length > 0)) {
            for (const item of entry)
                lines.push(writeRow(command, item));
        }
        else {
            lines.push(key + " " + encode(entry));
        }
    }
    return lines.join("\n");
}
