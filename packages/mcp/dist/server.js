import { readFileSync } from "node:fs";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { FIGURES_BRIEF, HELP_KINDS, helpFor, renderFigure } from "figurefactory";
import { saveFigure } from "./out.js";
import { Turns } from "./turns.js";
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const DEFAULT_TIMEOUT = 10_000;
const DEFAULT_WIDTH = 860;
const LEAST_WIDTH = 320;
const MOST_WIDTH = 1600;
/** Image pixels per CSS pixel. */
const SCALE = 2;
/** The most draws waiting or in progress at once; more are turned away until some finish. */
const MOST_PENDING = 16;
/** An SVG longer than this is drawn as a PNG one at a time, so a small figure never waits behind several large ones. */
const LARGE_SVG = 100_000;
const KINDS = HELP_KINDS.join(", ");
export const TOOLS = [
    {
        name: "draw",
        description: `${FIGURES_BRIEF}\nCall \`figure_help\` with a type before writing one. The picture comes back with notes; revise once if one must be fixed.`,
        inputSchema: {
            type: "object",
            properties: {
                spec: { anyOf: [{ type: "object" }, { type: "string" }], description: "The figure: a JSON object, or its text" },
                theme: { type: "string", enum: ["light", "dark"] },
                width: { type: "number", description: "Width it is shown at, px (860)" },
                step: { type: "integer", minimum: 1, description: "Draw at this step" },
                stepsAsPanels: { type: "boolean", description: "Every step as a panel" },
            },
            required: ["spec"],
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
        name: "figure_help",
        description: "How to write one kind of figure, with an example.",
        inputSchema: {
            type: "object",
            properties: { kind: { type: "string", enum: [...HELP_KINDS] } },
            required: ["kind"],
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    },
];
function text(value) {
    return { type: "text", text: value };
}
function within(value, least, most) {
    return Math.max(least, Math.min(most, Math.round(value)));
}
/** The options a call asks for, and a line for each it gave that is not used. */
function optionsOf(args) {
    const options = { theme: "light", maxWidth: DEFAULT_WIDTH };
    const ignored = [];
    const { theme, width, step, stepsAsPanels } = args;
    if (theme === "light" || theme === "dark")
        options.theme = theme;
    else if (theme !== undefined)
        ignored.push("theme: not light or dark, so light");
    if (typeof width === "number" && Number.isFinite(width))
        options.maxWidth = within(width, LEAST_WIDTH, MOST_WIDTH);
    else if (width !== undefined)
        ignored.push(`width: not a number, so ${DEFAULT_WIDTH}`);
    if (typeof step === "number" && Number.isInteger(step) && step >= 1)
        options.step = step;
    else if (step !== undefined)
        ignored.push("step: not a whole number from 1, so left out");
    if (stepsAsPanels === true)
        options.stepsAsPanels = true;
    else if (stepsAsPanels !== undefined && stepsAsPanels !== false)
        ignored.push("stepsAsPanels: not true or false, so left out");
    return { options, ignored };
}
/** How much work a spec may be, to let smaller ones go first. */
function sizeOf(spec) {
    if (typeof spec === "string")
        return spec.length;
    try {
        return JSON.stringify(spec)?.length ?? 0;
    }
    catch {
        return Number.MAX_SAFE_INTEGER;
    }
}
function list(title, items) {
    return items.length === 0 ? [] : [title, ...items.map((item) => `- ${item}`)];
}
/**
 * The notes as a model should read them: what must be fixed first, then advice, then what the engine read
 * differently. Only a must-fix asks for another draw.
 */
export function notesText(made) {
    const named = new Set([...made.mustFix, ...made.advice]);
    const warnings = made.warnings.filter((warning) => !named.has(warning));
    const others = made.notes.filter((note) => !named.has(note) && !made.warnings.includes(note));
    const lines = [
        ...list("Must fix (revise the spec once and draw again):", made.mustFix),
        ...list("Advice (optional):", made.advice),
        ...list("Read differently (no revision needed):", warnings),
        ...list("Notes:", others),
    ];
    return lines.length === 0 ? "No notes: the figure can be shown as it is." : lines.join("\n");
}
/** Creates the server; connect it to a transport (`StdioServerTransport`) to serve. */
export function createFigureServer(given) {
    const outDir = given.outDir;
    const timeout = within(given.timeout ?? DEFAULT_TIMEOUT, 100, 30_000);
    const loadPng = given.loadPng ?? (() => import("figurefactory-png"));
    let png;
    const pngModule = () => (png ??= loadPng().catch(() => undefined));
    const renders = new Turns();
    const largePngs = new Turns();
    let pending = 0;
    async function draw(args) {
        if (!("spec" in args))
            return { isError: true, content: [text("draw needs a `spec`: the figure as a JSON object.")] };
        if (pending >= MOST_PENDING)
            return { isError: true, content: [text(`Busy: ${MOST_PENDING} figures are being drawn. Try again when they are done.`)] };
        pending++;
        try {
            return await drawPending(args);
        }
        finally {
            pending--;
        }
    }
    async function drawPending(args) {
        const { options, ignored } = optionsOf(args);
        // The engine's work is bounded but runs on this thread: one figure at a time, the smallest waiting first, and
        // the turn passed on only after waiting input has been read, so a small figure never waits behind a queue.
        const end = await renders.take(sizeOf(args["spec"]));
        let result;
        try {
            result = renderFigure(args["spec"], options);
        }
        finally {
            setImmediate(end);
        }
        if (!result.ok) {
            const lines = ["The spec was refused, so nothing was drawn. Fix these and draw again:", ...result.errors.map((error) => `- ${error}`)];
            return { isError: true, content: [text([...lines, ...list("Read differently:", [...result.warnings, ...ignored])].join("\n"))] };
        }
        let made = { ...result, warnings: [...result.warnings, ...ignored] };
        let image;
        let noPng = "";
        const module = await pngModule();
        if (module === undefined) {
            noPng = "No PNG: figurefactory-png could not be loaded beside the server (install it to see the picture).";
        }
        else {
            const endLarge = result.svg.length > LARGE_SVG ? await largePngs.take(0) : undefined;
            try {
                const drawn = await module.toPng(result, { scale: SCALE, timeout });
                if (drawn.ok) {
                    made = { ...made, mustFix: drawn.mustFix, advice: drawn.advice, notes: drawn.notes };
                    image = drawn.png;
                    if (image === undefined)
                        noPng = "No PNG this time (the notes say why).";
                }
                else {
                    noPng = "No PNG: it could not be made.";
                }
            }
            finally {
                endLarge?.();
            }
        }
        let where;
        try {
            const saved = await saveFigure(outDir, result.svg, image);
            where = `Saved: ${saved.svg}${saved.png ? ` and ${saved.png}` : ""}`;
        }
        catch {
            where = "Not saved: the output directory could not be written.";
        }
        const head = [`Drawn, ${Math.round(result.width)} × ${Math.round(result.height)} px. ${where}`, ...(noPng ? [noPng] : [])].join("\n");
        const content = [];
        if (image !== undefined)
            content.push({ type: "image", data: Buffer.from(image).toString("base64"), mimeType: "image/png" });
        content.push(text(`${head}\n${notesText(made)}`));
        return { content };
    }
    function help(args) {
        return { content: [text(helpFor(args["kind"]))] };
    }
    const server = new Server({ name: "figurefactory", version: VERSION }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOLS }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
        const args = request.params.arguments ?? {};
        try {
            if (request.params.name === "draw")
                return await draw(args);
            if (request.params.name === "figure_help")
                return help(args);
            return { isError: true, content: [text(`No such tool. The tools: draw, figure_help (kinds: ${KINDS}).`)] };
        }
        catch {
            return { isError: true, content: [text("Something went wrong drawing that; nothing was saved.")] };
        }
    });
    return server;
}
