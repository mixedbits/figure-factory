import { ScriptData, encode, editValue, writeScript } from "./figurescript.js";
import { NO_KINDS } from "./kinds.js";
import { LIMITS } from "./limits.js";
import { formatWith, normaliseWith } from "./normalise.js";
import { isBag } from "./read.js";
const namePattern = /^[a-z][a-z0-9_-]{0,39}$/;
const keyPattern = /^(?:[A-Za-z][A-Za-z0-9_-]{0,39}|0|[1-9][0-9]{0,4})$/;
const maxChanges = 64;
const maxDepth = 12;
function allowed(key) {
    return keyPattern.test(key) && !Object.hasOwn(Object.prototype, key);
}
function invalid(message) {
    return { ok: false, errors: ["FigureScript: " + message], warnings: [] };
}
// Paths can only descend through existing own properties of a private JSON copy.
// No deletes, new array elements, overlapping edits or recursive references.
function change(root, keys, next) {
    if (!keys.length || keys.length > maxDepth || !keys.every(allowed) ||
        keys[0] === "type" || keys[0] === "version")
        return false;
    let parent = root;
    for (const key of keys.slice(0, -1)) {
        if (!Object.hasOwn(parent, key))
            return false;
        const child = parent[key];
        if (!isBag(child) && !Array.isArray(child))
            return false;
        parent = child;
    }
    const key = keys.at(-1);
    if (Array.isArray(parent) && !/^\d+$/.test(key))
        return false;
    if (!Object.hasOwn(parent, key) && !(parent === root && ["title", "subtitle", "caption"].includes(key)))
        return false;
    parent[key] = next;
    return true;
}
function shorthand(name, base, spec, ceiling) {
    const lines = ["use " + name];
    let length = lines[0].length;
    function diff(before, after, path) {
        if (before === after)
            return true;
        if (path.length > maxDepth || length >= ceiling || lines.length > maxChanges)
            return false;
        if (isBag(before) && isBag(after)) {
            if (Object.keys(before).some(k => !Object.hasOwn(after, k)))
                return false;
            for (const [key, entry] of Object.entries(after)) {
                if (!Object.hasOwn(before, key) && (path.length || !["title", "subtitle", "caption"].includes(key)))
                    return false;
                if (!diff(before[key], entry, [...path, key]))
                    return false;
            }
            return true;
        }
        if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
            return after.every((v, i) => diff(before[i], v, [...path, String(i)]));
        }
        if (!path.every(allowed))
            return false;
        const line = path.join(".") + " " + encode(after);
        length += line.length + 1;
        lines.push(line);
        return length < ceiling;
    }
    return diff(base, spec, []) ? lines.join("\n") : undefined;
}
/**
 * Compile host-owned figures once. A use call can only name a figure in this
 * instance. No global registry, user-selected paths, executable code or I/O.
 */
export function compileLibrary(definitions, kinds = NO_KINDS) {
    const entries = new Map();
    let size = 0;
    for (const [name, source] of Object.entries(definitions)) {
        if (!namePattern.test(name) || !allowed(name) || entries.size >= 64)
            throw new Error("Invalid figure library name or count");
        const result = normaliseWith(source, kinds);
        if (!result.ok || result.warnings.length)
            throw new Error(`Invalid figure template: ${name}`);
        const json = JSON.stringify(result.spec);
        size += json.length;
        if (json.length > LIMITS.input || size > 2_000_000)
            throw new Error("Figure library exceeds size limit");
        entries.set(name, { spec: JSON.parse(json), json });
    }
    function expand(script) {
        const lines = script.trim().split("\n");
        const name = lines[0].trim().slice(4).trim();
        const base = entries.get(name);
        if (!base)
            return invalid("unknown template on line 1");
        if (lines.length === 1)
            return { ok: true, value: new ScriptData(base.spec) };
        const spec = JSON.parse(base.json);
        const edited = [];
        for (let i = 1; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line)
                continue;
            const at = line.search(/\s/);
            const key = line.slice(0, at);
            const error = () => invalid(`line ${i + 1}: expected an existing field path and one value`);
            if (at < 1 || edited.length >= maxChanges || key.length > maxDepth * 41 ||
                edited.some(other => key === other || key.startsWith(other + ".") || other.startsWith(key + ".")))
                return error();
            try {
                const next = editValue(line.slice(at).trim());
                if (!change(spec, key.split("."), next))
                    return error();
            }
            catch {
                return error();
            }
            edited.push(key);
        }
        if (JSON.stringify(spec).length > LIMITS.input)
            return invalid("expanded input too long");
        return { ok: true, value: new ScriptData(spec) };
    }
    function resolve(input) {
        if (typeof input === "string" && input.length > LIMITS.input)
            return invalid("input too long");
        if (typeof input !== "string" || !/^use[ \t]/.test(input.trimStart()) ||
            /^use[^\n{]*(?:\n\s*)?(?:```json\s*)?\{/.test(input.trimStart())) {
            return { ok: true, value: input };
        }
        return expand(input);
    }
    function format(input, format = "figurescript") {
        const resolved = resolve(input);
        if (!resolved.ok)
            return resolved;
        if (format !== "figurescript")
            return formatWith(resolved.value, format === "full" ? "figurescript" : "json", kinds);
        const result = normaliseWith(resolved.value, kinds);
        if (!result.ok)
            return result;
        let text = writeScript(result.spec, kinds);
        for (const [name, entry] of entries) {
            if (entry.spec.type !== result.spec.type)
                continue;
            const candidate = shorthand(name, entry.spec, result.spec, text.length);
            if (candidate && candidate.length < text.length)
                text = candidate;
        }
        if (text.length > LIMITS.input)
            return invalid("formatted input too long");
        return { ok: true, text, warnings: result.warnings };
    }
    return { resolve, format };
}
