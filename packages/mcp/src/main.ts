#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { defaultOutDir, type OutDir, prepareOutDir } from "./out.ts";
import type { FigureKind } from "figurefactory";
import { createFigureServer } from "./server.ts";

/** Starts the MCP server over stdio: `figurefactory-mcp [--out <dir>] [--timeout <ms>] [--keep <n>] [--max-mb <n>] [--show-paths] [--add-on <name>]`. */

const ENV_OUT = "FIGUREFACTORY_MCP_OUT";

/**
 * The add-ons the server knows, by the name to ask for them by. Only these are ever loaded: no name of a package or a
 * file is taken from the command line.
 */
const ADD_ONS: Readonly<Record<string, { package: string; load: () => Promise<FigureKind> }>> = {
  chess: { package: "figurefactory-chess", load: async () => (await import("figurefactory-chess")).chess as FigureKind },
  blackjack: { package: "figurefactory-blackjack", load: async () => (await import("figurefactory-blackjack")).blackjack as FigureKind },
  go: { package: "figurefactory-go", load: async () => (await import("figurefactory-go")).go as FigureKind },
  poker: { package: "figurefactory-poker", load: async () => (await import("figurefactory-poker")).poker as FigureKind },
};

const RELEASES = "https://github.com/mixedbits/figure-factory/releases";

type Manifest = { version?: string; peerDependencies?: Record<string, string> };

/** The manifest of a package that is here; it throws when it isn't. */
function manifestOf(name: string): Manifest {
  return JSON.parse(readFileSync(new URL(import.meta.resolve(`${name}/package.json`)), "utf8")) as Manifest;
}

/** The add-ons asked for. An add-on is not part of the server: only who wants it has it, and it has to be the right one. */
async function addOnsOf(names: ReadonlySet<string>): Promise<FigureKind[]> {
  return Promise.all(
    [...names].map(async (name) => {
      const { package: from, load } = ADD_ONS[name]!;
      const engine = manifestOf("figurefactory").version;
      const get = `Download ${from} from the release of figurefactory ${engine} at ${RELEASES} and unpack it as node_modules/${from} in the server's folder`;
      let needs: string | undefined;
      try {
        needs = manifestOf(from).peerDependencies?.["figurefactory"];
      } catch {
        throw new Error(`--add-on ${name} needs ${from}, which isn't here. ${get}`);
      }
      // The add-on says which engine it was made for: with another it could draw wrongly, or not at all.
      if (needs !== engine) throw new Error(`--add-on ${name}: the ${from} that is here is for another version of figurefactory. ${get}`);
      const kind = await load().catch(() => undefined);
      if (kind === undefined) throw new Error(`--add-on ${name}: the ${from} that is here can't be loaded. ${get}`);
      return kind;
    }),
  );
}

const USAGE = `figurefactory-mcp: FigureFactory's MCP server, over stdio. Lets a model draw figures.

Usage: figurefactory-mcp [--out <dir>] [--timeout <ms>] [--keep <n>] [--max-mb <n>] [--show-paths] [--add-on <name>]

  --out <dir>     where figures are saved (or ${ENV_OUT}); by default ${defaultOutDir()}
  --timeout <ms>  how long a PNG may take, from 100 to 30000; 10000 by default
  --keep <n>      the most figures kept in the directory, 200 by default; the oldest are removed (0: no limit)
  --max-mb <n>    the most megabytes of figures kept, 500 by default (0: no limit)
  --show-paths    give the model the saved files' full paths, not only their names
  --add-on <name> also draw what an add-on draws, which is a download of its own: ${Object.keys(ADD_ONS).join(", ")}
  --help          this text

It listens on nothing, makes no network request and writes only into the --out directory.`;

interface Args {
  out: string | undefined;
  timeout: number | undefined;
  keep: number | undefined;
  maxMb: number | undefined;
  showPaths: boolean;
  addOns: Set<string>;
  help: boolean;
}

function wholeNumber(flag: string, value: string, least: number, most: number): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < least || number > most) throw new Error(`${flag} is a whole number from ${least} to ${most}`);
  return number;
}

function argsOf(argv: string[]): Args {
  const args: Args = { out: undefined, timeout: undefined, keep: undefined, maxMb: undefined, showPaths: false, addOns: new Set(), help: false };
  for (let at = 0; at < argv.length; at++) {
    const [flag, inline] = argv[at]!.split(/=(.*)/s, 2) as [string, string | undefined];
    if ((flag === "--help" || flag === "-h") && inline === undefined) {
      args.help = true;
      continue;
    }
    if (flag === "--show-paths" && inline === undefined) {
      args.showPaths = true;
      continue;
    }
    if (!["--out", "--timeout", "--keep", "--max-mb", "--add-on"].includes(flag)) throw new Error(`unknown option ${flag}`);
    const value = inline ?? argv[++at];
    if (value === undefined || value === "") throw new Error(`${flag} needs a value`);
    if (flag === "--out") args.out = value;
    else if (flag === "--add-on") {
      if (!Object.hasOwn(ADD_ONS, value)) throw new Error(`--add-on is one of: ${Object.keys(ADD_ONS).join(", ")}`);
      args.addOns.add(value);
    } else if (flag === "--timeout") args.timeout = wholeNumber(flag, value, 100, 30_000);
    else if (flag === "--keep") args.keep = wholeNumber(flag, value, 0, 1_000_000);
    else args.maxMb = wholeNumber(flag, value, 0, 1_000_000);
  }
  return args;
}

async function main(): Promise<void> {
  let args: Args;
  let outDir: OutDir;
  let addOns: FigureKind[];
  try {
    args = argsOf(process.argv.slice(2));
    if (args.help) {
      console.log(USAGE);
      return;
    }
    addOns = await addOnsOf(args.addOns);
    outDir = prepareOutDir(args.out ?? (process.env[ENV_OUT] || defaultOutDir()));
  } catch (error) {
    console.error(`figurefactory-mcp: ${(error as Error).message}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  const server = createFigureServer({ outDir, timeout: args.timeout, keep: args.keep, maxMb: args.maxMb, showPaths: args.showPaths, addOns });
  // What goes wrong with the connection (a message over the transport's 10 MB, a broken pipe) is said on stderr.
  server.onerror = (error) => console.error(`figurefactory-mcp: ${error.message}`);
  server.onclose = () => console.error("figurefactory-mcp: the connection closed");
  await server.connect(new StdioServerTransport());
  console.error(`figurefactory-mcp: serving over stdio; figures are saved in ${outDir.path}`);
}

await main();
