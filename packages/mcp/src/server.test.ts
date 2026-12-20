import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { FIGURES_BRIEF, HELP_KINDS, helpFor, LIMITS, renderFigure } from "figurefactory";
import { prepareOutDir, saveFigure } from "./out.ts";
import { createFigureServer, type FigureServerOptions, TOOLS } from "./server.ts";

/**
 * The MCP server through the SDK's own client: what each tool gives back, the order of the notes, what is written
 * and where, refusals, time limits, and hostile input in every argument. The server over stdio, as a harness starts
 * it, is in `stdio.test.ts`.
 */

const R = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
const words = (k: number): string => `lorem ipsum dolor ${k} `.repeat(8).slice(0, 80);
const FLOW = { type: "flow", title: "Reset", nodes: [{ id: "a", label: "Start", kind: "start" }, { id: "b", label: "Done", kind: "end" }], edges: [{ from: "a", to: "b" }] };
/** Must-fix notes, advice and warnings at once. */
const NOTED = { type: "solid", colour: "red", solids: [{ box: [2, 2, 2], id: "a" }, { sphere: 1, on: "zz" }], dims: [{ of: "zz", measure: "h" }], lines: [{ from: "a", to: "zz" }] };
/** The densest diagram the limits allow, as `scripts/worst.ts` draws it: its PNG takes seconds. */
const DENSE = {
  type: "flow",
  nodes: R(60, (i) => ({ id: `n${i}`, label: words(i), note: words(i), group: `g${i % 16}` })),
  groups: R(16, (i) => ({ id: `g${i}`, label: words(i) })),
  edges: R(120, (i) => ({ from: `n${(i * 7) % 60}`, to: `n${(i * 13 + 5) % 60}`, label: words(i) })),
};
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const NAME = /^figure-\d{8}-\d{6}-\d+\.(svg|png)$/;

const made: string[] = [];
function freshDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "ff-mcp-test-"));
  made.push(dir);
  return dir;
}

async function connect(options: Partial<FigureServerOptions> = {}): Promise<{ client: Client; outDir: string }> {
  const outDir = options.outDir ?? prepareOutDir(join(freshDir(), "out"));
  const server = createFigureServer({ ...options, outDir });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
  return { client, outDir };
}

async function call(client: Client, name: string, args?: Record<string, unknown>): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

function textOf(result: CallToolResult): string {
  return result.content.filter((block) => block.type === "text").map((block) => (block as { text: string }).text).join("\n");
}

function imagesOf(result: CallToolResult): Buffer[] {
  return result.content.filter((block) => block.type === "image").map((block) => Buffer.from((block as { data: string }).data, "base64"));
}

/** Every file under a directory, and that every one is a plain file of the server's naming. */
function filesIn(dir: string): string[] {
  const names = readdirSync(dir, { recursive: true, encoding: "utf8" });
  for (const name of names) {
    expect(name, name).toMatch(NAME);
    expect(lstatSync(join(dir, name)).isFile()).toBe(true);
  }
  return names.sort();
}

describe("the tools", () => {
  it("are draw and figure_help, described by the brief, within 1,500 characters together", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(["draw", "figure_help"]);
    expect(tools[0]!.description!.startsWith(FIGURES_BRIEF)).toBe(true);
    expect(tools[0]!.description).toContain("figure_help");
    const described = TOOLS.flatMap((tool) => [tool.description!, ...Object.values(tool.inputSchema.properties!).map((property) => String((property as { description?: string }).description ?? ""))]);
    expect(described.join("").length).toBeLessThan(1500);
    expect(tools[1]!.inputSchema.properties!["kind"]).toEqual({ type: "string", enum: [...HELP_KINDS] });
    for (const tool of tools) expect(tool.annotations?.openWorldHint).toBe(false);
  });

  it("figure_help gives one kind's instructions, or the list of kinds", async () => {
    const { client } = await connect();
    for (const kind of HELP_KINDS) {
      const result = await call(client, "figure_help", { kind });
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toBe(helpFor(kind));
      expect([...textOf(result)].length).toBeLessThan(3500);
    }
    const list = helpFor("none");
    for (const kind of ["nope", "", "../flow", "<b>flow</b>", "__proto__", 7, null, [], { kind: "flow" }, "x".repeat(100_000)]) {
      expect(textOf(await call(client, "figure_help", { kind })), String(kind).slice(0, 20)).toBe(list);
    }
    expect(textOf(await call(client, "figure_help"))).toBe(list);
  });

  it("an unknown tool is an error that does not repeat its name", async () => {
    const { client } = await connect();
    const result = await call(client, "<img src=x>", {});
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain("<img");
  });
});

describe("draw", () => {
  it("gives the PNG, the notes and the saved files for a good spec", async () => {
    const { client, outDir } = await connect();
    const result = await call(client, "draw", { spec: FLOW, theme: "dark" });
    expect(result.isError).toBeFalsy();
    expect(result.content.map((block) => block.type)).toEqual(["image", "text"]);
    expect(result.content[0]).toMatchObject({ mimeType: "image/png" });
    const [png] = imagesOf(result);
    expect([...png!.subarray(0, 8)]).toEqual(PNG_MAGIC);
    const files = filesIn(outDir);
    expect(files).toHaveLength(2);
    const text = textOf(result);
    expect(text).toContain(`Saved: ${join(outDir, files[1]!)} and ${join(outDir, files[0]!)}`);
    expect(text).toContain("No notes: the figure can be shown as it is.");
    expect(readFileSync(join(outDir, files[0]!)).equals(png!)).toBe(true);
    const expected = renderFigure(FLOW, { theme: "dark", maxWidth: 860 });
    expect(expected.ok && readFileSync(join(outDir, files[1]!), "utf8")).toBe(expected.ok && expected.svg);
  });

  it("takes the spec as text too, and saves each figure as new files", async () => {
    const { client, outDir } = await connect();
    await call(client, "draw", { spec: JSON.stringify(FLOW) });
    await call(client, "draw", { spec: FLOW });
    expect(filesIn(outDir)).toHaveLength(4);
  });

  it("puts must-fix first, then advice, then what was read differently, never as asking for a revision", async () => {
    const { client } = await connect();
    const text = textOf(await call(client, "draw", { spec: NOTED }));
    const must = text.indexOf("Must fix (revise the spec once and draw again):");
    const advice = text.indexOf("Advice (optional):");
    const read = text.indexOf("Read differently (no revision needed):");
    expect(must).toBeGreaterThan(0);
    expect(advice).toBeGreaterThan(must);
    expect(read).toBeGreaterThan(advice);
    expect(text.slice(must, advice)).toContain("lines[0]: could not be read and is left out");
    expect(text.slice(advice, read)).toContain("share space");
    expect(text.slice(read)).toContain('unknown key "colour"');
    // A warning that is also a must-fix is said once, as a must-fix.
    expect(text.split('solids[1].on: names no solid ("zz"); ignored')).toHaveLength(2);
  });

  it("refuses a spec that cannot be drawn: the errors, no image, nothing saved", async () => {
    const { client, outDir } = await connect();
    for (const spec of [{ type: "nope" }, "not json at all", { version: 2, type: "flow" }, [], 42, null]) {
      const result = await call(client, "draw", { spec });
      expect(result.isError, JSON.stringify(spec)).toBe(true);
      expect(imagesOf(result)).toHaveLength(0);
      expect(textOf(result)).toContain("The spec was refused, so nothing was drawn");
    }
    const missing = await call(client, "draw", { theme: "dark" });
    expect(missing.isError).toBe(true);
    expect(textOf(missing)).toContain("draw needs a `spec`");
    expect(textOf(await call(client, "draw"))).toContain("draw needs a `spec`");
    expect(filesIn(outDir)).toHaveLength(0);
  });

  it("without the PNG package, saves the SVG and says how to add PNG", async () => {
    const { client, outDir } = await connect({ loadPng: () => Promise.reject(new Error("Cannot find package 'figurefactory-png'")) });
    const result = await call(client, "draw", { spec: FLOW });
    expect(result.isError).toBeFalsy();
    expect(imagesOf(result)).toHaveLength(0);
    expect(textOf(result)).toContain("figurefactory-png could not be loaded");
    const files = filesIn(outDir);
    expect(files).toHaveLength(1);
    expect(textOf(result)).toContain(`Saved: ${join(outDir, files[0]!)}`);
  });

  it("stops a PNG at the server's time limit, which no argument can change: the SVG and a note, no image", async () => {
    const { client, outDir } = await connect({ timeout: 100 });
    const result = await call(client, "draw", { spec: DENSE, timeout: 60_000, options: { timeout: 60_000 } });
    expect(result.isError).toBeFalsy();
    expect(imagesOf(result)).toHaveLength(0);
    const text = textOf(result);
    expect(text).toContain("No PNG this time (the notes say why).");
    expect(text).toMatch(/Must fix[^]*png: took more than 100 ms/);
    expect(filesIn(outDir).map((name) => name.slice(-4))).toEqual([".svg"]);
  }, 30_000);

  it("keeps answering a small figure within a second while large ones are drawn", async () => {
    const { client } = await connect();
    await call(client, "draw", { spec: FLOW }); // the first PNG starts a drawing process
    const large = R(4, () => call(client, "draw", { spec: DENSE, stepsAsPanels: true }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const started = performance.now();
    const small = await call(client, "draw", { spec: FLOW });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(imagesOf(small)).toHaveLength(1);
    const help = performance.now();
    await call(client, "figure_help", { kind: "flow" });
    expect(performance.now() - help).toBeLessThan(200);
    await Promise.all(large);
  }, 120_000);

  it("turns away draws past the most it holds at once, and takes them again once those are done", async () => {
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { toPng } = await import("figurefactory-png");
    const { client } = await connect({
      loadPng: async () => ({
        toPng: async (...args: Parameters<typeof toPng>) => {
          await held;
          return toPng(...args);
        },
      }),
    });
    const waiting = R(16, () => call(client, "draw", { spec: FLOW }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    const turned = await call(client, "draw", { spec: FLOW });
    expect(turned.isError).toBe(true);
    expect(textOf(turned)).toContain("Busy");
    release();
    for (const result of await Promise.all(waiting)) expect(imagesOf(result)).toHaveLength(1);
    expect(imagesOf(await call(client, "draw", { spec: FLOW }))).toHaveLength(1);
  }, 60_000);
});

describe("draw, given hostile input", () => {
  it("draws markup in text as text, and quotes it only as text", async () => {
    const { client, outDir } = await connect();
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>&amp;"\'';
    const spec = { type: "flow", title: hostile, nodes: [{ id: "a", label: hostile }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b", label: hostile }] };
    const result = await call(client, "draw", { spec });
    expect(imagesOf(result)).toHaveLength(1);
    const svg = readFileSync(join(outDir, filesIn(outDir).find((name) => name.endsWith(".svg"))!), "utf8");
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("<img");
  });

  it("never takes a path from a spec or an argument: files go only into the output directory, under its own names", async () => {
    const { client, outDir } = await connect();
    const parent = join(outDir, "..");
    const climbing = ["../../escaped", "/tmp/escaped", "..\\..\\escaped", "~/escaped", "file:///tmp/escaped", "out/../../escaped", "a\u0000b"];
    for (const path of climbing) {
      const spec = { type: "flow", title: path, nodes: [{ id: "a", label: path }], edges: [], out: path, file: path, path };
      const result = await call(client, "draw", { spec, out: path, path, name: path, file: path, outDir: path, theme: path, width: path, step: path });
      expect(result.isError, path).toBeFalsy();
    }
    expect(filesIn(outDir)).toHaveLength(climbing.length * 2);
    expect(readdirSync(parent).sort()).toEqual(["out"]);
  });

  it("refuses specs over the limits and deeply nested ones, and stays up", async () => {
    const { client, outDir } = await connect();
    const big = { type: "flow", nodes: R(5000, (i) => ({ id: `n${i}`, label: "x".repeat(60) })), edges: [] };
    let deep: unknown = { type: "flow" };
    for (let i = 0; i < 5000; i++) deep = { nodes: [deep] };
    const text = `{"type":"flow","title":"${"x".repeat(LIMITS.input)}"}`;
    for (const spec of [big, deep, text, "[".repeat(100_000), { type: "flow", nodes: "x".repeat(300_000) }]) {
      const result = await call(client, "draw", { spec });
      expect(result.isError).toBe(true);
      expect(imagesOf(result)).toHaveLength(0);
    }
    expect(filesIn(outDir)).toHaveLength(0);
    expect(imagesOf(await call(client, "draw", { spec: FLOW }))).toHaveLength(1);
  }, 60_000);

  it("reads odd option values as the defaults, says so, and bounds the width", async () => {
    const { client } = await connect({ loadPng: () => Promise.reject(new Error("not needed here")) });
    const odd: Record<string, unknown>[] = [
      { theme: { dark: true }, width: "1e9", step: -1, stepsAsPanels: "yes" },
      { theme: ["dark"], width: null, step: 1.5, stepsAsPanels: 1 },
      { theme: "DARK", width: {}, step: "2", stepsAsPanels: [] },
    ];
    for (const options of odd) {
      const result = await call(client, "draw", { spec: FLOW, ...options });
      expect(result.isError).toBeFalsy();
      const text = textOf(result);
      for (const name of ["theme", "width", "step", "stepsAsPanels"]) expect(text, name).toContain(`- ${name}: not`);
      expect(text).not.toContain("Must fix");
    }
    for (const [width, expected] of [[1e308, 1600], [-5, 320], [0, 320], [10_000, 1600]] as const) {
      const result = await call(client, "draw", { spec: DENSE, width });
      const drawn = renderFigure(DENSE, { maxWidth: expected });
      expect(drawn.ok && textOf(result)).toContain(drawn.ok && `Drawn, ${Math.round(drawn.width)} × ${Math.round(drawn.height)} px.`);
    }
  });

  it("reads inherited and odd keys in a spec as data", async () => {
    const { client } = await connect();
    const spec = JSON.parse('{"type":"flow","__proto__":{"nodes":[{"id":"x","label":"Inherited"}]},"constructor":{"prototype":{"polluted":true}},"nodes":[{"id":"a","label":"A","__proto__":{"kind":"start"}}],"edges":[]}') as unknown;
    const result = await call(client, "draw", { spec });
    expect(result.isError).toBeFalsy();
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(({} as Record<string, unknown>)["nodes"]).toBeUndefined();
  });
});

describe("the output directory", () => {
  it("is made if missing, and its real path is used", () => {
    const base = freshDir();
    symlinkSync(base, join(base, "..", `${base.split("/").pop()}-link`));
    const dir = prepareOutDir(join(`${base}-link`, "a", "b"));
    expect(dir).toBe(join(prepareOutDir(base), "a", "b"));
    expect(lstatSync(dir).isDirectory()).toBe(true);
    if (process.platform !== "win32") expect(lstatSync(dir).mode & 0o077).toBe(0);
  });

  it("is refused when it is a symbolic link, a file, or writable by everyone", () => {
    const base = freshDir();
    mkdirSync(join(base, "real"));
    symlinkSync(join(base, "real"), join(base, "link"));
    symlinkSync("/", join(base, "root"));
    writeFileSync(join(base, "file"), "x");
    expect(() => prepareOutDir(join(base, "link"))).toThrow(/symbolic link/);
    expect(() => prepareOutDir(join(base, "root"))).toThrow(/symbolic link/);
    expect(() => prepareOutDir(join(base, "file"))).toThrow();
    if (process.platform !== "win32") {
      mkdirSync(join(base, "open"));
      chmodSync(join(base, "open"), 0o777);
      expect(() => prepareOutDir(join(base, "open"))).toThrow(/written by everyone/);
    }
  });

  it("is checked again before each save: one replaced by a link is not written through", async () => {
    const base = freshDir();
    const dir = prepareOutDir(join(base, "out"));
    mkdirSync(join(base, "elsewhere"));
    renameSync(dir, join(base, "moved"));
    symlinkSync(join(base, "elsewhere"), dir);
    await expect(saveFigure(dir, "<svg/>", undefined)).rejects.toThrow(/symbolic link/);
    expect(readdirSync(join(base, "elsewhere"))).toEqual([]);
  });

  it("draw says when it could not save, and still gives the picture", async () => {
    const base = freshDir();
    const dir = prepareOutDir(join(base, "out"));
    const { client } = await connect({ outDir: dir });
    renameSync(dir, join(base, "moved"));
    symlinkSync("/", dir);
    const result = await call(client, "draw", { spec: FLOW });
    expect(imagesOf(result)).toHaveLength(1);
    expect(textOf(result)).toContain("Not saved: the output directory could not be written.");
  });
});
