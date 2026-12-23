import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type CallToolResult, Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { describe, expect, it } from "vitest";

/**
 * The server as a harness starts it: `node dist/main.js` over stdio, as built. It runs under Node's permission model
 * with writing allowed only in a temporary directory, so a file written anywhere else fails, and with a module loaded
 * first, in the server, its drawing processes and their threads, that records every way of listening or reaching
 * the network in a file, which must stay empty.
 *
 * The permission model is given `--allow-child-process` and `--allow-worker`, since the PNG is made in processes
 * apart, with a thread, so it can be stopped; and `--allow-addons`, since resvg is a native addon. Native code is not
 * held by the permission model, so these runs show what the server does, not what a native library could do.
 */

const MAIN = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const NO_NETWORK = fileURLToPath(new URL("../test/no-network.mjs", import.meta.url));
const FLOW = { type: "flow", nodes: [{ id: "a", label: "Start" }, { id: "b", label: "Done" }], edges: [{ from: "a", to: "b" }] };
/** Text the bundled font lacks: the PNG package looks through the system's fonts for it. */
const CJK = { type: "flow", nodes: [{ id: "a", label: "开始" }, { id: "b", label: "完成" }], edges: [{ from: "a", to: "b" }] };
const R = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
const words = (k: number): string => `lorem ipsum dolor ${k} `.repeat(8).slice(0, 80);
const DENSE = {
  type: "flow",
  nodes: R(60, (i) => ({ id: `n${i}`, label: words(i), note: words(i), group: `g${i % 16}` })),
  groups: R(16, (i) => ({ id: `g${i}`, label: words(i) })),
  edges: R(120, (i) => ({ from: `n${(i * 7) % 60}`, to: `n${(i * 13 + 5) % 60}`, label: words(i) })),
};

function scratch(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), "ff-mcp-stdio-")));
}

function run(args: string[], home: string, input = ""): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [MAIN, ...args], { env: { PATH: process.env["PATH"] ?? "", HOME: home }, encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Starts the server under the permission model with the network refused, and gives a client for it. */
async function serve(base: string, args: string[]): Promise<{ client: Client; stderr: () => string }> {
  const logs = join(base, "logs");
  const options = ["--permission", "--allow-fs-read=*", `--allow-fs-write=${join(base, "out")}/`, `--allow-fs-write=${logs}/`, "--allow-child-process", "--allow-addons", "--allow-worker", `--import=${NO_NETWORK}`];
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MAIN, "--out", join(base, "out"), ...args],
    env: { PATH: process.env["PATH"] ?? "", HOME: base, NODE_OPTIONS: options.join(" "), FF_NETWORK_LOG: join(logs, "network.log"), FF_PRELOAD_LOG: join(logs, "preload.log") },
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  const client = new Client({ name: "test", version: "0" });
  await client.connect(transport);
  return { client, stderr: () => stderr };
}

async function draw(client: Client, spec: unknown): Promise<CallToolResult> {
  return (await client.callTool({ name: "draw", arguments: { spec } })) as CallToolResult;
}

describe("figurefactory-mcp over stdio", () => {
  it("says how it is used, and refuses to start with an unknown option or an unsafe directory", () => {
    const base = scratch();
    const help = run(["--help"], base);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("Usage: figurefactory-mcp [--out <dir>] [--timeout <ms>] [--keep <n>] [--max-mb <n>] [--show-paths]");
    for (const args of [["--port", "80"], ["--out"], ["--timeout", "5"], ["--timeout=999999"], ["--out="], ["--keep", "-1"], ["--max-mb", "1.5"], ["--show-paths=1"]]) {
      expect(run(args, base).status, args.join(" ")).toBe(2);
    }
    mkdirSync(join(base, "real"));
    symlinkSync(join(base, "real"), join(base, "link"));
    const linked = run(["--out", join(base, "link")], base);
    expect(linked.status).toBe(2);
    expect(linked.stderr).toContain("is a symbolic link");
  });

  it("says on stderr why it closed when a message is over the transport's limit", () => {
    const base = scratch();
    const huge = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"draw","arguments":{"spec":"${"x".repeat(11 * 1024 * 1024)}"}}}\n`;
    const result = run(["--out", join(base, "out")], base, huge);
    expect(result.stderr).toContain("figurefactory-mcp: ReadBuffer exceeded maximum size");
    expect(result.stderr).toContain("figurefactory-mcp: the connection closed");
  });

  it("draws for a client, writing only into its directory and using no network, in the drawing processes too", async () => {
    const base = scratch();
    mkdirSync(join(base, "logs"));
    // Node's permission model takes the paths it allows as they are at start: the directory is made first.
    mkdirSync(join(base, "out"), { mode: 0o700 });
    writeFileSync(join(base, "logs", "network.log"), "");
    const { client, stderr } = await serve(base, ["--timeout", "20000"]);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toEqual(["draw", "figure_help"]);
      expect((await draw(client, FLOW)).content.map((block) => block.type)).toEqual(["image", "text"]);
      expect((await draw(client, CJK)).content.map((block) => block.type)).toEqual(["image", "text"]);
      const inherited = JSON.parse('{"spec":{"type":"flow","__proto__":{"nodes":[]},"nodes":[{"id":"a","label":"A"}],"edges":[]},"__proto__":{"theme":"dark"}}') as Record<string, unknown>;
      expect(((await client.callTool({ name: "draw", arguments: inherited })) as CallToolResult).isError).toBeFalsy();
      const help = (await client.callTool({ name: "figure_help", arguments: { kind: "sequence" } })) as CallToolResult;
      expect(JSON.stringify(help.content)).toContain("## `sequence`");
    } finally {
      await client.close();
    }
    const late = await serve(base, ["--timeout", "100"]);
    try {
      const result = await draw(late.client, DENSE);
      expect(result.content.map((block) => block.type)).toEqual(["text"]);
      expect(JSON.stringify(result.content)).toContain("png: took more than 100 ms");
    } finally {
      await late.client.close();
    }
    expect(readFileSync(join(base, "logs", "network.log"), "utf8")).toBe("");
    const loaded = readFileSync(join(base, "logs", "preload.log"), "utf8");
    expect(loaded).toMatch(/^loaded main /m);
    expect(loaded).toMatch(/^loaded child /m);
    expect(loaded).toMatch(/^loaded thread /m);
    expect(stderr()).toContain(`figures are saved in ${join(base, "out")}`);
    expect(readdirSync(base).sort()).toEqual(["logs", "out"]);
    expect(readdirSync(join(base, "out"))).toHaveLength(7);
  }, 120_000);

  it.each([
    ["chess", 'chess\nmoves "e4 e5"'],
    ["blackjack", 'blackjack\ndealer 6d\nplayer As6c\nmoves "d4h / Ts 9c"'],
    ["go", 'go\nsize 9\nmoves "D4 E5 F6"'],
    ["poker", 'poker\nseat A 100 AsKd\nseat B 100\nstreet pre "A:p1 B:p2 A:c"'],
  ])("draws %s when started with the add-on, and loads no other package or file by name", async (addon, spec) => {
    const base = scratch();
    mkdirSync(join(base, "logs"));
    mkdirSync(join(base, "out"), { mode: 0o700 });
    writeFileSync(join(base, "logs", "network.log"), "");
    const { client } = await serve(base, ["--add-on", addon]);
    try {
      const result = (await client.callTool({ name: "draw", arguments: { spec } })) as CallToolResult;
      expect(result.isError).toBeFalsy();
      expect(readdirSync(join(base, "out"))).toHaveLength(2);
      expect(readFileSync(join(base, "logs", "network.log"), "utf8")).toBe("");
    } finally {
      await client.close();
    }
    for (const name of ["../x.js", "figurefactory-chess", "constructor", "__proto__", ""]) {
      const refused = run(["--add-on", name], base);
      expect(refused.status, name).toBe(2);
      expect(refused.stderr).toMatch(/--add-on (is one of: chess|needs a value)/);
    }
  });

  it("comes without the add-on, and says what to download when asked for it", () => {
    const base = scratch();
    const own = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")) as { dependencies: Record<string, string> };
    expect(Object.keys(own.dependencies).sort()).toEqual(["@modelcontextprotocol/server", "figurefactory", "figurefactory-png"]);
    // The server as someone has it who didn't take the add-on: its files, beside what it depends on.
    cpSync(fileURLToPath(new URL("../dist", import.meta.url)), join(base, "dist"), { recursive: true });
    // A bundle's manifest names no peers (pnpm leaves them out of what it deploys).
    writeFileSync(join(base, "package.json"), JSON.stringify({ name: "figurefactory-mcp", version: "0.0.0", type: "module" }));
    mkdirSync(join(base, "node_modules", "@modelcontextprotocol"), { recursive: true });
    for (const name of Object.keys(own.dependencies)) symlinkSync(realpathSync(fileURLToPath(new URL(`../node_modules/${name}`, import.meta.url))), join(base, "node_modules", name));
    const start = (args: string[]) => spawnSync(process.execPath, [join(base, "dist", "main.js"), "--out", join(base, "out"), ...args], { env: { PATH: process.env["PATH"] ?? "", HOME: base }, encoding: "utf8", input: "" });
    const refused = start(["--add-on", "chess"]);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toMatch(/--add-on chess needs figurefactory-chess, which isn't here\. Download figurefactory-chess from the release of figurefactory \d+\.\d+\.\d+ at https:\/\/github\.com\//);
    // One of another release, and one that is broken, are said to be that.
    const addOn = join(base, "node_modules", "figurefactory-chess");
    mkdirSync(addOn);
    const manifest = (engine: string) => writeFileSync(join(addOn, "package.json"), JSON.stringify({ name: "figurefactory-chess", version: "1.0.0", type: "module", peerDependencies: { figurefactory: engine }, exports: { ".": "./index.js", "./package.json": "./package.json" } }));
    manifest("9.9.9");
    expect(start(["--add-on", "chess"]).stderr).toContain("is for another version of figurefactory");
    manifest((JSON.parse(readFileSync(fileURLToPath(new URL("../../../package.json", import.meta.url)), "utf8")) as { version: string }).version);
    for (const code of ["export const other = 1;", "not javascript"]) {
      writeFileSync(join(addOn, "index.js"), code);
      const broken = start(["--add-on", "chess"]);
      expect(broken.status).toBe(2);
      expect(broken.stderr).toContain("can't be loaded");
    }
    expect(start([]).status).toBe(0);
  });
});
