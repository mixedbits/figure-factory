import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { type Tool } from "@modelcontextprotocol/sdk/types.js";
import type { toPng } from "figurefactory-png";
/**
 * The MCP server's tools: `draw` (a spec in; the picture, the engine's notes and the saved files out) and
 * `figure_help` (one kind's instructions). Everything a tool is given is data: the spec goes to the engine, which
 * never throws on it; nothing in a tool's input chooses a path, a time limit or a process.
 */
export interface FigureServerOptions {
    /** The directory figures are saved in, as `prepareOutDir` returned it. */
    outDir: string;
    /** How long a PNG may take, in ms: 10,000 by default, from 100 to 30,000. Set by whoever starts the server. */
    timeout?: number;
    /** Loads the PNG package; a test may give one that fails, as when it is not installed. */
    loadPng?: () => Promise<{
        toPng: typeof toPng;
    }>;
}
export declare const TOOLS: Tool[];
/**
 * The notes as a model should read them: what must be fixed first, then advice, then what the engine read
 * differently. Only a must-fix asks for another draw.
 */
export declare function notesText(made: {
    mustFix: string[];
    advice: string[];
    warnings: string[];
    notes: string[];
}): string;
/** Creates the server; connect it to a transport (`StdioServerTransport`) to serve. */
export declare function createFigureServer(given: FigureServerOptions): Server;
