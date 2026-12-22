import { Server, type Tool } from "@modelcontextprotocol/server";
import { type FigureKind } from "figurefactory";
import type { toPng } from "figurefactory-png";
import { placesOf } from "./notes.ts";
import { type OutDir } from "./out.ts";
/**
 * The MCP server's tools: `draw` (a spec in; the picture, the engine's notes and the saved files out) and
 * `figure_help` (one kind's instructions, and a subject's recipe). Everything a tool is given is data: the spec goes to the engine, which
 * never throws on it; nothing in a tool's input chooses a path, a time limit or a process.
 */
export interface FigureServerOptions {
    /** The directory figures are saved in, as `prepareOutDir` returned it. */
    outDir: OutDir;
    /** How long a PNG may take, in ms: 10,000 by default, from 100 to 30,000. Set by whoever starts the server. */
    timeout?: number;
    /** The most figures kept in the output directory (200 by default; 0 for no limit): the oldest are removed. */
    keep?: number;
    /** The most megabytes of figures kept in the output directory (500 by default; 0 for no limit). */
    maxMb?: number;
    /** Whether `draw` gives the saved files' full paths, not only their names. */
    showPaths?: boolean;
    /** Estimates a PNG's cost in ms (`pngCost` by default); a test may give one that misjudges. */
    costOf?: (svg: string, width: number, height: number) => number;
    /** Kinds of figure from add-ons, which the server then draws and teaches beside the engine's own. */
    addOns?: readonly FigureKind[];
    /** Loads the PNG package; a test may give one that fails, as when it is not installed. */
    loadPng?: () => Promise<{
        toPng: typeof toPng;
    }>;
}
/** The tools, for the kinds the server has help for: `added` are those of add-ons. */
export declare const toolsFor: (added?: readonly string[]) => Tool[];
export declare const TOOLS: Tool[];
/**
 * About how many milliseconds the PNG of a figure takes: its pixels times its elements, several times more where a
 * soft shadow (a filter) is drawn, which is what costs resvg most; each `use` counted as the elements it draws again,
 * each pattern fill and clip as more. Measured on the examples and the worst cases. Only an estimate: the cheap lane's
 * time limit catches what it misjudges.
 */
export declare function pngCost(svg: string, width: number, height: number): number;
type Places = ReturnType<typeof placesOf>;
/**
 * The notes as a model should read them: must-fix first, then advice, then what the engine read differently, under
 * the line that says quoted text is data. Only a must-fix note calls for another draw.
 */
export declare function notesText(made: {
    mustFix: string[];
    advice: string[];
    warnings: string[];
    notes: string[];
}, places: Places): string;
/** Creates the server; connect it to a transport (`StdioServerTransport`) to serve. */
export declare function createFigureServer(given: FigureServerOptions): Server;
export {};
