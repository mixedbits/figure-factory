import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";

/**
 * The server as a harness starts it: `node dist/main.js` over stdio, as built. It runs under Node's permission model
 * with writing allowed only in a temporary directory, so a file written anywhere else would fail the test, and with
 * a module loaded first that refuses every way of listening or reaching the network, in the drawing processes too.
 */

const MAIN = fileURLToPath(new URL("../dist/main.js", import.meta.url));
const NO_NETWORK = fileURLToPath(new URL("../test/no-network.mjs", import.meta.url));
const FLOW = { type: "flow", nodes: [{ id: "a", label: "Start" }, { id: "b", label: "Done" }], edges: [{ from: "a", to: "b" }] };

function scratch(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), "ff-mcp-stdio-")));
}

function run(args: string[], home: string): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [MAIN, ...args], { env: { PATH: process.env["PATH"] ?? "", HOME: home }, encoding: "utf8", input: "" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe("figurefactory-mcp over stdio", () => {
  it("says how it is used, and refuses to start with an unknown option or an unsafe directory", () => {
    const base = scratch();
    const help = run(["--help"], base);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("Usage: figurefactory-mcp [--out <dir>] [--timeout <ms>]");
    for (const args of [["--port", "80"], ["--out"], ["--timeout", "5"], ["--timeout=999999"], ["--out="]]) {
      expect(run(args, base).status, args.join(" ")).toBe(2);
    }
    mkdirSync(join(base, "real"));
    symlinkSync(join(base, "real"), join(base, "link"));
    const linked = run(["--out", join(base, "link")], base);
    expect(linked.status).toBe(2);
    expect(linked.stderr).toContain("is a symbolic link");
  });

  it("draws for a client, writing only into its directory and using no network", async () => {
    const base = scratch();
    const out = join(base, "out");
    const options = ["--permission", "--allow-fs-read=*", `--allow-fs-write=${base}/`, "--allow-child-process", "--allow-addons", "--allow-worker", `--import=${NO_NETWORK}`];
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MAIN, "--out", out, "--timeout", "20000"],
      env: { PATH: process.env["PATH"] ?? "", HOME: base, NODE_OPTIONS: options.join(" ") },
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const client = new Client({ name: "test", version: "0" });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toEqual(["draw", "figure_help"]);
      const drawn = (await client.callTool({ name: "draw", arguments: { spec: FLOW } })) as CallToolResult;
      expect(drawn.content.map((block) => block.type)).toEqual(["image", "text"]);
      const inherited = JSON.parse('{"spec":{"type":"flow","__proto__":{"nodes":[]},"nodes":[{"id":"a","label":"A"}],"edges":[]},"__proto__":{"theme":"dark"}}') as Record<string, unknown>;
      const odd = (await client.callTool({ name: "draw", arguments: inherited })) as CallToolResult;
      expect(odd.isError).toBeFalsy();
      const help = (await client.callTool({ name: "figure_help", arguments: { kind: "sequence" } })) as CallToolResult;
      expect(JSON.stringify(help.content)).toContain("## `sequence`");
    } finally {
      await client.close();
    }
    expect(stderr).not.toContain("NETWORK");
    expect(stderr).toContain(`figures are saved in ${out}`);
    expect(readdirSync(base)).toEqual(["out"]);
    expect(readdirSync(out)).toHaveLength(4);
  }, 60_000);
});
