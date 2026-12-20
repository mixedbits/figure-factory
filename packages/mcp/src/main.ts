#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { defaultOutDir, type OutDir, prepareOutDir } from "./out.ts";
import { createFigureServer } from "./server.ts";

/** Starts the MCP server over stdio: `figurefactory-mcp [--out <dir>] [--timeout <ms>] [--keep <n>] [--max-mb <n>] [--show-paths]`. */

const ENV_OUT = "FIGUREFACTORY_MCP_OUT";

const USAGE = `figurefactory-mcp: FigureFactory's MCP server, over stdio. Lets a model draw figures.

Usage: figurefactory-mcp [--out <dir>] [--timeout <ms>] [--keep <n>] [--max-mb <n>] [--show-paths]

  --out <dir>     where figures are saved (or ${ENV_OUT}); by default ${defaultOutDir()}
  --timeout <ms>  how long a PNG may take, from 100 to 30000; 10000 by default
  --keep <n>      the most figures kept in the directory, 200 by default; the oldest are removed (0: no limit)
  --max-mb <n>    the most megabytes of figures kept, 500 by default (0: no limit)
  --show-paths    give the model the saved files' full paths, not only their names
  --help          this text

It listens on nothing, makes no network request and writes only into the --out directory.`;

interface Args {
  out: string | undefined;
  timeout: number | undefined;
  keep: number | undefined;
  maxMb: number | undefined;
  showPaths: boolean;
  help: boolean;
}

function wholeNumber(flag: string, value: string, least: number, most: number): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < least || number > most) throw new Error(`${flag} is a whole number from ${least} to ${most}`);
  return number;
}

function argsOf(argv: string[]): Args {
  const args: Args = { out: undefined, timeout: undefined, keep: undefined, maxMb: undefined, showPaths: false, help: false };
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
    if (!["--out", "--timeout", "--keep", "--max-mb"].includes(flag)) throw new Error(`unknown option ${flag}`);
    const value = inline ?? argv[++at];
    if (value === undefined || value === "") throw new Error(`${flag} needs a value`);
    if (flag === "--out") args.out = value;
    else if (flag === "--timeout") args.timeout = wholeNumber(flag, value, 100, 30_000);
    else if (flag === "--keep") args.keep = wholeNumber(flag, value, 0, 1_000_000);
    else args.maxMb = wholeNumber(flag, value, 0, 1_000_000);
  }
  return args;
}

async function main(): Promise<void> {
  let args: Args;
  let outDir: OutDir;
  try {
    args = argsOf(process.argv.slice(2));
    if (args.help) {
      console.log(USAGE);
      return;
    }
    outDir = prepareOutDir(args.out ?? (process.env[ENV_OUT] || defaultOutDir()));
  } catch (error) {
    console.error(`figurefactory-mcp: ${(error as Error).message}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  const server = createFigureServer({ outDir, timeout: args.timeout, keep: args.keep, maxMb: args.maxMb, showPaths: args.showPaths });
  // What goes wrong with the connection (a message over the transport's 10 MB, a broken pipe) is said on stderr.
  server.onerror = (error) => console.error(`figurefactory-mcp: ${error.message}`);
  server.onclose = () => console.error("figurefactory-mcp: the connection closed");
  await server.connect(new StdioServerTransport());
  console.error(`figurefactory-mcp: serving over stdio; figures are saved in ${outDir.path}`);
}

await main();
