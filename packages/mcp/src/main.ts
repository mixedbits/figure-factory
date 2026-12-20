#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { defaultOutDir, prepareOutDir } from "./out.ts";
import { createFigureServer } from "./server.ts";

/** Starts the MCP server over stdio: `figurefactory-mcp [--out <dir>] [--timeout <ms>]`. */

const ENV_OUT = "FIGUREFACTORY_MCP_OUT";

const USAGE = `figurefactory-mcp: FigureFactory's MCP server, over stdio. Lets a model draw figures.

Usage: figurefactory-mcp [--out <dir>] [--timeout <ms>]

  --out <dir>     where figures are saved (or ${ENV_OUT}); by default ${defaultOutDir()}
  --timeout <ms>  how long a PNG may take, from 100 to 30000; 10000 by default
  --help          this text

It listens on nothing, makes no network request and writes only into the --out directory.`;

interface Args {
  out: string | undefined;
  timeout: number | undefined;
  help: boolean;
}

function argsOf(argv: string[]): Args {
  const args: Args = { out: undefined, timeout: undefined, help: false };
  for (let at = 0; at < argv.length; at++) {
    const [flag, inline] = argv[at]!.split(/=(.*)/s, 2) as [string, string | undefined];
    if (flag === "--help" || flag === "-h") {
      args.help = true;
      continue;
    }
    if (flag !== "--out" && flag !== "--timeout") throw new Error(`unknown option ${flag}`);
    const value = inline ?? argv[++at];
    if (value === undefined || value === "") throw new Error(`${flag} needs a value`);
    if (flag === "--out") args.out = value;
    else {
      const ms = Number(value);
      if (!Number.isInteger(ms) || ms < 100 || ms > 30_000) throw new Error("--timeout is a whole number of ms from 100 to 30000");
      args.timeout = ms;
    }
  }
  return args;
}

async function main(): Promise<void> {
  let args: Args;
  let outDir: string;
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
  const server = createFigureServer({ outDir, timeout: args.timeout });
  await server.connect(new StdioServerTransport());
  console.error(`figurefactory-mcp: serving over stdio; figures are saved in ${outDir}`);
}

await main();
