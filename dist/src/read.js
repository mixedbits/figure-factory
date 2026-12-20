import { LIMITS } from "./limits.js";
import { cleanText } from "./text.js";
export function isBag(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function listOf(value) {
    if (Array.isArray(value))
        return value;
    return [];
}
/** A text from the spec: numbers are written out, anything else is empty; cleaned and cut to `max` characters. */
export function textOf(value, max) {
    if (typeof value === "string")
        return cleanText(value, max);
    // A number written where text goes is that number as text, and is cut to its place like any other.
    if (typeof value === "number" && Number.isFinite(value))
        return cleanText(String(value), max);
    return "";
}
/** The first of `keys` that `bag` has a text for. */
export function firstText(bag, keys, max) {
    for (const key of keys) {
        const text = textOf(bag[key], max);
        if (text !== "")
            return text;
    }
    return "";
}
export function numberOf(value) {
    if (typeof value === "number" && Number.isFinite(value))
        return value;
    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value);
        if (Number.isFinite(parsed))
            return parsed;
    }
    return undefined;
}
/** A word reduced to its lower-case letters and digits, so `Load-Balancer` and `load_balancer` read the same. */
export function wordOf(value) {
    if (typeof value !== "string")
        return "";
    return value.toLowerCase().replace(/[^a-z0-9*]/g, "").slice(0, 40);
}
/** The texts every kind of figure may carry: a title and subtitle above it, a caption beneath. */
export function titlesOf(bag) {
    return {
        title: textOf(bag["title"], LIMITS.title),
        subtitle: textOf(bag["subtitle"], LIMITS.title),
        caption: textOf(bag["caption"], LIMITS.caption),
    };
}
/**
 * A table to look a spec's own words up in. It inherits nothing, so a word that every object happens to have
 * ("constructor", "toString") is not in it unless it was put there.
 */
export function table(entries) {
    return Object.freeze(Object.assign(Object.create(null), entries));
}
