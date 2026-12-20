/**
 * A function of one variable written as text (`sin(x) + x^2 / 4`, or of `t` for motion), read into a tree of
 * closures. It is never evaluated as code: the reader knows numbers, its one variable, `pi`, `e`, five operators and
 * a fixed list of functions, and nothing else. Length is capped by the spec's limits and nesting here, so reading
 * and evaluating are both bounded: a tree has at most one node for each character read.
 */
const FUNCTIONS = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    exp: Math.exp,
    ln: Math.log,
    log: Math.log10,
    log2: Math.log2,
    sqrt: Math.sqrt,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    sign: Math.sign,
    /** 0 below zero and 1 from it: a switch, for something that happens only part of the time. */
    step: (v) => (v >= 0 ? 1 : 0),
};
/** Functions of more than one value, with how many they take. */
const MANY = {
    min: { least: 2, most: 8, fn: (values) => Math.min(...values) },
    max: { least: 2, most: 8, fn: (values) => Math.max(...values) },
    clamp: { least: 3, most: 3, fn: ([v, low, high]) => Math.min(Math.max(v, low), high) },
    /** The remainder that has the sign of the divisor, so `mod(t, 1)` counts 0 to 1 again and again, also below 0. */
    mod: { least: 2, most: 2, fn: ([a, b]) => a - b * Math.floor(a / b) },
    atan2: { least: 2, most: 2, fn: ([y, x]) => Math.atan2(y, x) },
};
const MAX_DEPTH = 40;
class ExprError extends Error {
}
function skipSpaces(reader) {
    while (reader.text[reader.at] === " ")
        reader.at += 1;
}
function peek(reader) {
    skipSpaces(reader);
    return reader.text[reader.at] ?? "";
}
function take(reader, ch) {
    if (peek(reader) !== ch)
        return false;
    reader.at += 1;
    return true;
}
function readSum(reader) {
    let left = readProduct(reader);
    for (;;) {
        if (take(reader, "+")) {
            const a = left;
            const b = readProduct(reader);
            left = (x) => a(x) + b(x);
        }
        else if (take(reader, "-")) {
            const a = left;
            const b = readProduct(reader);
            left = (x) => a(x) - b(x);
        }
        else {
            return left;
        }
    }
}
function startsValue(ch) {
    return /[a-zA-Z(]/.test(ch);
}
function readProduct(reader) {
    let left = readSigned(reader);
    for (;;) {
        if (take(reader, "*")) {
            const a = left;
            const b = readSigned(reader);
            left = (x) => a(x) * b(x);
        }
        else if (take(reader, "/")) {
            const a = left;
            const b = readSigned(reader);
            left = (x) => a(x) / b(x);
        }
        else if (startsValue(peek(reader))) {
            // `2x` and `3(x + 1)` multiply, as they do on paper.
            const a = left;
            const b = readPower(reader);
            left = (x) => a(x) * b(x);
        }
        else {
            return left;
        }
    }
}
function readSigned(reader) {
    if (take(reader, "-")) {
        const inner = readSigned(reader);
        return (x) => -inner(x);
    }
    take(reader, "+");
    return readPower(reader);
}
function readPower(reader) {
    const base = readAtom(reader);
    skipSpaces(reader);
    const doubled = reader.text.startsWith("**", reader.at);
    if (doubled)
        reader.at += 2;
    if (!doubled && !take(reader, "^"))
        return base;
    const exponent = readSigned(reader);
    return (x) => Math.pow(base(x), exponent(x));
}
function readAtom(reader) {
    reader.depth += 1;
    if (reader.depth > MAX_DEPTH)
        throw new ExprError("nested too deep");
    const ch = peek(reader);
    let result;
    if (take(reader, "(")) {
        result = readSum(reader);
        if (!take(reader, ")"))
            throw new ExprError("a `)` is missing");
    }
    else if (/[0-9.]/.test(ch)) {
        const match = /^[0-9]*\.?[0-9]+(e[-+]?[0-9]+)?|^[0-9]+\./i.exec(reader.text.slice(reader.at));
        if (match === null)
            throw new ExprError("a number is not written right");
        reader.at += match[0].length;
        const value = Number(match[0]);
        result = () => value;
    }
    else if (/[a-zA-Z]/.test(ch)) {
        const match = /^[a-zA-Z][a-zA-Z0-9]*/.exec(reader.text.slice(reader.at));
        const name = (match?.[0] ?? "").toLowerCase();
        reader.at += name.length;
        result = readNamed(reader, name);
    }
    else {
        throw new ExprError(ch === "" ? "it ends too soon" : `"${ch}" is not understood`);
    }
    reader.depth -= 1;
    return result;
}
function readNamed(reader, name) {
    if (name === reader.variable)
        return (x) => x;
    if (name === "pi")
        return () => Math.PI;
    if (name === "e")
        return () => Math.E;
    const many = Object.hasOwn(MANY, name) ? MANY[name] : undefined;
    if (many !== undefined)
        return readMany(reader, name, many);
    const fn = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
    if (fn === undefined)
        throw new ExprError(reader.variable === "x" ? `"${name}" is not a function this plots` : `"${name}" is not a variable or a function here: use ${reader.variable}`);
    if (!take(reader, "("))
        throw new ExprError(`${name} needs brackets: ${name}(${reader.variable})`);
    const inner = readSum(reader);
    if (!take(reader, ")"))
        throw new ExprError("a `)` is missing");
    return (x) => fn(inner(x));
}
function readMany(reader, name, many) {
    if (!take(reader, "("))
        throw new ExprError(`${name} needs brackets and ${many.least} values: ${name}(a, b)`);
    const args = [readSum(reader)];
    while (take(reader, ",")) {
        if (args.length >= many.most)
            throw new ExprError(`${name} takes at most ${many.most} values`);
        args.push(readSum(reader));
    }
    if (!take(reader, ")"))
        throw new ExprError("a `)` is missing");
    if (args.length < many.least)
        throw new ExprError(`${name} takes ${many.least === many.most ? "" : "at least "}${many.least} values`);
    const values = new Array(args.length);
    return (x) => {
        for (let k = 0; k < args.length; k++)
            values[k] = args[k](x);
        return many.fn(values);
    };
}
/** Reads `text` into a function of `variable` (x unless said), or says why it cannot be read. */
export function compile(text, variable = "x") {
    const reader = { text, at: 0, depth: 0, variable };
    try {
        const fn = readSum(reader);
        if (peek(reader) !== "")
            return { fn: undefined, error: `"${peek(reader)}" is not understood` };
        return { fn, error: "" };
    }
    catch (error) {
        if (error instanceof ExprError)
            return { fn: undefined, error: error.message };
        throw error;
    }
}
