import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { LIMITS, renderFigure, type RenderResult } from "figurefactory";
import { cases as WORST } from "../../../scripts/worst.ts";
import { measure, type Weight } from "../../../src/text.ts";
import { BOUNDS, shapeOf } from "./allow.ts";
import { rangesOf } from "./fonts.ts";
import { renderPng, toPng, type PngResult } from "./index.ts";

/**
 * PNG output: every figure the engine draws comes out as a PNG of the size asked for, with the engine's notes; no
 * text is set wider than the engine measured it; a character the bundled font lacks is drawn from the system's fonts;
 * an SVG that is not one the engine could have written is refused before anything is drawn; nothing a spec or a host
 * passes makes it throw, and nothing holds the caller's event loop.
 */

type Made = Extract<PngResult, { ok: true }>;
type Drawn = Extract<RenderResult, { ok: true }>;
const ROOT = new URL("../../../", import.meta.url).pathname;
const FLOW = { type: "flow", nodes: [{ id: "a", label: "Start" }, { id: "b", label: "Done" }], edges: [{ from: "a", to: "b" }] };
const NOT_THE_ENGINES = "png: only a figure the engine drew can be made a PNG";

function specsIn(directory: string): { name: string; text: string }[] {
  return readdirSync(ROOT + directory)
    .filter((name) => name.endsWith(".json") || name.endsWith(".txt"))
    .sort()
    .map((name) => ({ name: `${directory}/${name}`, text: readFileSync(`${ROOT}${directory}/${name}`, "utf8") }));
}

const EXAMPLES = [...specsIn("examples"), ...specsIn("examples/motion")];
const LIVE = [...specsIn("examples/live"), ...specsIn("examples/live3d")];

const words = (k: number): string => `lorem ipsum dolor ${k} `.repeat(8).slice(0, 80);
const R = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
/** The densest diagram the limits allow, as `scripts/worst.ts` draws it. */
const DENSE = {
  type: "flow",
  nodes: R(60, (i) => ({ id: `n${i}`, label: words(i), note: words(i), group: `g${i % 16}` })),
  groups: R(16, (i) => ({ id: `g${i}`, label: words(i) })),
  edges: R(120, (i) => ({ from: `n${(i * 7) % 60}`, to: `n${(i * 13 + 5) % 60}`, label: words(i) })),
  steps: R(20, (s) => ({ caption: words(s), show: R(40, (i) => `n${i}`) })),
};

function drawn(spec: unknown): Drawn {
  const result = renderFigure(spec);
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

/** The width and height a PNG says it has, from its header. */
function pngSize(png: Uint8Array | undefined): { width: number; height: number } {
  if (png === undefined) throw new Error("no PNG");
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function made(result: PngResult): Made {
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

function expectSized(result: Made): void {
  const size = pngSize(result.png);
  expect(Math.abs(size.width - result.width * result.scale)).toBeLessThanOrEqual(1);
  expect(Math.abs(size.height - result.height * result.scale)).toBeLessThanOrEqual(1);
}

function same(a: Made, b: Made): boolean {
  return Buffer.from(a.png ?? []).equals(Buffer.from(b.png ?? []));
}

describe("every example and every live spec", () => {
  it("comes out as a PNG of the figure's size at the scale asked, with the engine's own notes", { timeout: 120_000 }, async () => {
    for (const { name, text } of EXAMPLES) {
      for (const theme of ["light", "dark"] as const) {
        const figure = renderFigure(text, { theme });
        const result = await renderPng(text, { theme });
        expect(result.ok, `${name} ${theme}`).toBe(figure.ok);
        if (!figure.ok || !result.ok) continue;
        expect(result.scale).toBe(2);
        expectSized(result);
        expect(result.svg).toBe(figure.svg);
        expect({ warnings: result.warnings, mustFix: result.mustFix, advice: result.advice, notes: result.notes }).toEqual({
          warnings: figure.warnings,
          mustFix: figure.mustFix,
          advice: figure.advice,
          notes: figure.notes,
        });
      }
    }
  });

  it("draws the live runs' specs at the card's width, the ones that needed repair among them", { timeout: 120_000 }, async () => {
    for (const { name, text } of LIVE) {
      const result = await renderPng(text, { maxWidth: 680, scale: 1 });
      expect(result.ok, name).toBe(true);
      if (result.ok) expectSized(result);
    }
  });

  it("draws a figure's steps, one step, as panels, and for print", { timeout: 30_000 }, async () => {
    const text = readFileSync(`${ROOT}examples/motion/6-four-stroke.json`, "utf8");
    for (const options of [{ step: 1 }, { step: 0 }, { stepsAsPanels: true }, { print: true }, { print: true, theme: "dark" as const }]) {
      const figure = renderFigure(text, options);
      const result = made(await renderPng(text, options));
      if (!figure.ok) throw new Error("drawn");
      expect(result.svg).toBe(figure.svg);
      expectSized(result);
    }
  });

  it("are, with the worst the limits allow, within every bound of the check of a forged SVG", { timeout: 120_000 }, () => {
    const inputs: [string, unknown, object][] = WORST.map(([name, spec, options]) => [name, spec, options]);
    for (const { name, text } of [...EXAMPLES, ...LIVE]) {
      for (const options of [{}, { theme: "dark" }, { print: true }, { stepsAsPanels: true }, { step: 1 }, { maxWidth: 160 }, { maxWidth: 4000 }]) inputs.push([name, text, options]);
    }
    for (const [name, spec, options] of inputs) {
      const figure = renderFigure(spec, options);
      if (figure.ok) expect(shapeOf(figure.svg), `${name} ${JSON.stringify(options)}`).toBeDefined();
    }
  });
});

describe("the scale", () => {
  it("is 2 by default, kept within 0.25 and 4, and 2 for anything that isn't a number above 0", { timeout: 30_000 }, async () => {
    const at = async (scale: unknown): Promise<number> => made(await renderPng(FLOW, { scale } as { scale: number })).scale;
    expect(await at(undefined)).toBe(2);
    expect(await at(1)).toBe(1);
    expect(await at(3)).toBe(3);
    expect(await at(0.01)).toBe(0.25);
    expect(await at(1e9)).toBe(4);
    for (const odd of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "3", null, {}, []]) expect(await at(odd)).toBe(2);
  });

  it("is lowered, and says so, when the image would have more than 8 million pixels", { timeout: 60_000 }, async () => {
    const result = made(await renderPng({ ...DENSE, steps: undefined }, { timeout: 60_000 }));
    expect(result.scale).toBeLessThan(2);
    const size = pngSize(result.png);
    expect(size.width * size.height).toBeLessThanOrEqual(8_000_000);
    expect(result.advice.some((note) => note.startsWith(`png: drawn at scale ${result.scale}, not 2`))).toBe(true);
    expect(result.notes).toContain(result.advice.at(-1));
  });
});

describe("the time it takes", () => {
  it("never holds the caller's event loop, and past `timeout` gives the SVG with a must-fix note", { timeout: 60_000 }, async () => {
    let ticks = 0;
    const ticking = setInterval(() => ticks++, 10);
    const started = Date.now();
    const result = made(await renderPng({ ...DENSE, steps: undefined }, { timeout: 300 }));
    clearInterval(ticking);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(ticks).toBeGreaterThan(5);
    expect(result.png).toBeUndefined();
    expect(result.svg.startsWith("<svg ")).toBe(true);
    expect(result.mustFix.at(-1)).toBe("png: took more than 300 ms to draw, so there is no PNG; the SVG is whole: use fewer or simpler parts, or a smaller scale");
    // The drawer that was stopped is replaced: the next picture is drawn.
    expectSized(made(await renderPng(FLOW, { scale: 1 })));
  });

  it("draws several pictures at once, each whole", { timeout: 60_000 }, async () => {
    const results = await Promise.all(R(6, (k) => renderPng({ ...FLOW, title: `Figure ${k}` }, { scale: 1 })));
    for (const result of results) expectSized(made(result));
  });
});

describe("text", () => {
  /** Every `<text>` of a figure, as the engine wrote it: its words, size, weight and spacing. */
  function textsOf(svg: string): { words: string; size: number; weight: Weight; spacing: number; markup: string }[] {
    const texts = [];
    for (const match of svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
      const attributes = match[1]!;
      const number = (name: string): number => Number(new RegExp(` ?${name}="([^"]*)"`).exec(attributes)?.[1] ?? 0);
      const words = match[2]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
      const weight = (number("font-weight") >= 500 ? 600 : 400) as Weight;
      texts.push({ words, size: number("font-size"), weight, spacing: number("letter-spacing"), markup: match[0] });
    }
    return texts;
  }

  /** How wide each text is set in the bundled font: the horizontal extent of the outlines resvg makes of it. */
  function setWidths(markups: string[]): number[] {
    const fonts = ["Regular", "Bold", "Italic"].map((face) => new URL(`../fonts/LiberationSans-${face}.ttf`, import.meta.url).pathname);
    const body = markups.map((markup, k) => markup.replace("<text ", `<text id="t${k}" `)).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" font-family="Liberation Sans">${body}</svg>`;
    const tree = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: fonts, sansSerifFamily: "Liberation Sans" } }).toString();
    return markups.map((_, k) => {
      const group = new RegExp(`<g id="t${k}"[^>]*>([\\s\\S]*?)</g>`).exec(tree)?.[1] ?? "";
      const xs: number[] = [];
      for (const path of group.matchAll(/ d="([^"]*)"/g)) {
        const numbers = path[1]!.match(/-?[\d.]+(e-?\d+)?/g)?.map(Number) ?? [];
        for (let i = 0; i < numbers.length; i += 2) xs.push(numbers[i]!);
      }
      return xs.length === 0 ? 0 : Math.max(...xs) - Math.min(...xs);
    });
  }

  it("is never set wider than the engine measured it, in any example", { timeout: 60_000 }, () => {
    let checked = 0;
    for (const { name, text } of EXAMPLES) {
      const figure = renderFigure(text);
      if (!figure.ok) continue;
      const texts = textsOf(figure.svg).filter((entry) => entry.size > 0 && entry.words.trim() !== "");
      const widths = setWidths(texts.map((entry) => entry.markup));
      texts.forEach((entry, k) => {
        const room = measure(entry.words, entry.size, entry.weight) + entry.spacing * [...entry.words].length;
        expect(widths[k]!, `${name}: «${entry.words}» at ${entry.size} px`).toBeLessThanOrEqual(room + 0.5);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(800);
  });

  /** A character no font has: what is drawn for it is the font's box, `.notdef`. */
  const NO_FONT = "\u{10FFFD}";
  const noFontNote = (code: string): string => `«${code}» (U+${code.codePointAt(0)!.toString(16).toUpperCase()})`;

  it("outside the font's characters is drawn from the system's fonts as the characters, not as boxes", { timeout: 30_000 }, async () => {
    const figure = drawn({ type: "flow", nodes: [{ id: "a", label: "東京 → Größe" }] });
    const result = made(await toPng(figure, { scale: 1 }));
    expectSized(result);
    // The same figure with the two characters as ones no font has: drawn as boxes.
    const boxes = made(await toPng({ ...figure, svg: figure.svg.replace("東京", NO_FONT + NO_FONT) }, { scale: 1 }));
    expect(boxes.notes.at(-1)).toBe(`png: no font on this machine has ${noFontNote(NO_FONT)}; drawn as boxes`);
    if (result.notes.some((note) => note.includes(noFontNote("東")))) {
      // A machine with no font for them draws boxes too, and says so.
      expect(same(result, boxes)).toBe(true);
    } else {
      expect(result.notes).toEqual([]);
      expect(same(result, boxes)).toBe(false);
    }
  });

  it("counts a character written as a reference (`&#x6771;`) as the character when it picks the fonts", { timeout: 30_000 }, async () => {
    const figure = drawn({ type: "flow", nodes: [{ id: "a", label: "東京 → Größe" }] });
    const literal = made(await toPng(figure, { scale: 1 }));
    const referred = made(await toPng({ ...figure, svg: figure.svg.replace("東京", "&#x6771;&#20140;") }, { scale: 1 }));
    expect(same(literal, referred)).toBe(true);
    expect(referred.notes).toEqual(literal.notes);
  });

  it("says when an emoji has no font resvg can draw it from, rather than leaving a gap", { timeout: 30_000 }, async () => {
    const result = made(await renderPng({ type: "flow", nodes: [{ id: "a", label: "Done 🎉" }] }, { scale: 1 }));
    expectSized(result);
    // A colour emoji font of pictures (macOS's, most Linux's) is not one resvg draws: then the notes say so.
    const noted = result.notes.some((note) => note.includes(noFontNote("🎉")));
    expect(noted || result.notes.length === 0).toBe(true);
  });
});

describe("the processes that draw", () => {
  const W = 1414;
  /** A thousand canvas-sized groups each with an opacity: within every bound, and slow to draw. */
  const slow = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">${R(1000, () => `<g opacity="0.5"><rect width="${W}" height="${W}" fill="#f00"/></g>`).join("")}</svg>`;

  /** The processes `pid` started, and whether each is still there. */
  const childrenOf = (pid: number): number[] => {
    try {
      return execFileSync("pgrep", ["-P", String(pid)]).toString().trim().split("\n").filter(Boolean).map(Number);
    } catch {
      return [];
    }
  };
  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it.skipIf(process.platform === "win32")("end within a second when their caller is killed or ends in the middle of a picture", { timeout: 30_000 }, async () => {
    expect(shapeOf(slow)).toBeDefined();
    const directory = mkdtempSync(join(tmpdir(), "ff-png-"));
    for (const ending of ["process.kill(process.pid, 'SIGKILL')", "process.exit(0)"]) {
      const script = join(directory, "caller.mjs");
      writeFileSync(script, [
        `import { toPng } from ${JSON.stringify(new URL("./index.ts", import.meta.url).pathname)};`,
        `const svg = ${JSON.stringify(slow)};`,
        `void toPng({ ok: true, svg, width: ${W}, height: ${W}, warnings: [], mustFix: [], advice: [], notes: [] }, { timeout: 30000 });`,
        `setTimeout(() => { ${ending}; }, 1500);`,
      ].join("\n"));
      const caller = spawn(process.execPath, [script], { stdio: "ignore" });
      await new Promise((settle) => setTimeout(settle, 1200));
      const drawers = childrenOf(caller.pid!);
      expect(drawers.length, ending).toBeGreaterThan(0);
      await new Promise((settle) => caller.on("exit", settle));
      await new Promise((settle) => setTimeout(settle, 1000));
      for (const drawer of drawers) expect(alive(drawer), ending).toBe(false);
    }
  });

  it("start a picture's time once a process is ready, not while it starts", { timeout: 30_000 }, async () => {
    const directory = mkdtempSync(join(tmpdir(), "ff-png-"));
    const script = join(directory, "cold.mjs");
    writeFileSync(script, [
      `import { renderPng } from ${JSON.stringify(new URL("./index.ts", import.meta.url).pathname)};`,
      `const result = await renderPng(${JSON.stringify(FLOW)}, { scale: 1, timeout: 100 });`,
      `console.log(JSON.stringify({ png: result.ok && result.png !== undefined, notes: result.ok ? result.notes : result.errors }));`,
    ].join("\n"));
    // A process of its own, so that no drawing process is warm: the first picture waits for one to start.
    const output = execFileSync(process.execPath, [script], { encoding: "utf8" });
    expect(JSON.parse(output.trim())).toEqual({ png: true, notes: [] });
  });

  it("never sets a timer with a negative delay, however many pictures wait", { timeout: 30_000 }, async () => {
    const warnings: string[] = [];
    const listen = (warning: Error): void => {
      warnings.push(warning.name);
    };
    process.on("warning", listen);
    const result = { ok: true as const, svg: slow, width: W, height: W, warnings: [], mustFix: [], advice: [], notes: [] };
    const answers = await Promise.all(R(12, () => toPng(result, { timeout: 150 })));
    await new Promise((settle) => setTimeout(settle, 50));
    process.off("warning", listen);
    expect(warnings).not.toContain("TimeoutNegativeWarning");
    for (const answer of answers) expect(made(answer).png).toBeUndefined();
    // A picture that waited for a busy process is not blamed for it.
    const notes = answers.map((answer) => made(answer).notes.at(-1) ?? "");
    for (const note of notes) expect(note.startsWith("png: took more than 150 ms") || note.startsWith("png: every drawing process was busy for 150 ms")).toBe(true);
    for (const answer of answers) if (made(answer).notes.at(-1)!.includes("busy")) expect(made(answer).mustFix).toEqual([]);
  });
});

describe("the system's fonts", () => {
  /** A font's `cmap` with `segments` segments of format 4, each of many characters looked up one by one. */
  function crafted(segments: number): DataView {
    const subtable = 14 + 8 * segments + 2 + 2 * 0xffff;
    const cmap = 12 + 2 * 16;
    const size = cmap + 4 + 8 + subtable;
    const data = new DataView(new ArrayBuffer(size));
    data.setUint16(4, 2);
    data.setUint32(12, 0x636d6170);
    data.setUint32(12 + 8, cmap);
    data.setUint32(12 + 12, size - cmap);
    // An outline table, so the face is one resvg could draw from.
    data.setUint32(28, 0x676c7966);
    data.setUint16(cmap + 2, 1);
    data.setUint16(cmap + 4, 3);
    data.setUint16(cmap + 6, 1);
    data.setUint32(cmap + 8, 12);
    const at = cmap + 12;
    data.setUint16(at, 4);
    data.setUint16(at + 6, segments * 2);
    for (let k = 0; k < segments; k++) {
      data.setUint16(at + 14 + 2 * k, 0xfffe);
      data.setUint16(at + 14 + 2 * segments + 2 + 2 * k, 1);
      data.setUint16(at + 14 + 6 * segments + 2 + 2 * k, 2);
    }
    return data;
  }

  it("are read with a bound on the work one font's table may ask for", () => {
    const data = crafted(32_000);
    const started = performance.now();
    const ranges = rangesOf((offset, length) => new DataView(data.buffer, offset, Math.min(length, data.byteLength - offset)), data.byteLength);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(ranges.length).toBeLessThanOrEqual(200_000);
  });
});

describe("a hostile spec or host", () => {
  it("never throws or rejects, and a refused spec comes back with the engine's errors", { timeout: 30_000 }, async () => {
    const over = JSON.stringify({ ...FLOW, title: "x".repeat(LIMITS.input) });
    for (const input of [over, "not json", "{", "[]", null, undefined, 42, { type: "nothing" }, { type: "flow", nodes: [{ id: "a", "__proto__": { label: "x" } }] }]) {
      const result = await renderPng(input);
      const figure = renderFigure(input);
      expect(result.ok, String(input).slice(0, 40)).toBe(figure.ok);
      if (!result.ok && !figure.ok) expect(result.errors).toEqual(figure.errors);
    }
    for (const options of [null, 42, "dark", [], { theme: "neon", maxWidth: -5, step: "x", scale: "big", timeout: "soon" }]) {
      expect((await renderPng(FLOW, options as never)).ok).toBe(true);
    }
  });

  it("draws markup in text as text", { timeout: 30_000 }, async () => {
    const markup = "<image href='/etc/passwd'/><script>alert(1)</script>&amp;";
    const result = made(await renderPng({ type: "flow", title: markup, nodes: [{ id: "a", label: markup, note: markup }] }, { scale: 1 }));
    expect(result.svg).not.toContain("<image");
    expectSized(result);
    const words = "see url(picture.png), href=\"/etc/hosts\" and xlink:href='x' é:style";
    expect((await renderPng({ ...FLOW, title: words, steps: [{ caption: words, show: ["a"] }] }, { scale: 1 })).ok).toBe(true);
  });

  it("makes no PNG of an SVG with anything the engine never writes", async () => {
    const figure = drawn(FLOW);
    const at = (body: string, root: string = ""): string => `<svg xmlns="http://www.w3.org/2000/svg"${root} width="${figure.width}" height="${figure.height}" viewBox="0 0 ${figure.width} ${figure.height}">${body}</svg>`;
    // The frame alone is one the engine could write: each payload is refused for what it adds.
    expect(shapeOf(at(`<rect width="10" height="10"/>`))).toBeDefined();
    const payloads = [
      at(`<image href="/etc/hosts" width="10" height="10"/>`),
      at(`<image\nhref="picture.png" width="10" height="10"/>`),
      at(`<s:image href="/etc/hosts" width="10" height="10"/>`, ` xmlns:s="http://www.w3.org/2000/svg"`),
      at(`<é:style>rect{fill:url(/etc/hosts)}</é:style>`, ` xmlns:é="http://www.w3.org/2000/svg"`),
      at(`<rect é:href="/etc/hosts" width="10" height="10"/>`),
      at(`<filter id="f"><feImage href="picture.png"/></filter><rect width="10" height="10" filter="url(#f)"/>`),
      at(`<use xlink:href="other.svg#a"/>`),
      at(`<use href="other.svg#a"/>`),
      at(`<rect width="10" height="10" fill="url(picture.png)"/>`),
      at(`<rect width="10" height="10" style='fill:url( picture.png)'/>`),
      at(`<desc> data-timeline='</desc><filter id="f"><feImage href="picture.png"/></filter><rect width="10" height="10" filter="url(#f)"/><desc>'</desc>`),
      at(`<!DOCTYPE x [<!ENTITY e SYSTEM "/etc/hosts">]><text>&e;</text>`),
      at(`<text><![CDATA[x]]></text>`),
      at(`<?xml-stylesheet href="x.css"?><rect width="10" height="10"/>`),
      at(`<foreignObject width="10" height="10"/>`),
      at(`<style>*{fill:url(/etc/hosts)}</style>`),
      at(`<text>&unknown;</text>`),
      at(`<rect width="10" height="10"/>`) + `<rect/>`,
      "<html></html>",
      42 as unknown as string,
    ];
    for (const svg of payloads) {
      const result = await toPng({ ...figure, svg });
      expect(result, String(svg).slice(0, 80)).toEqual({ ok: false, errors: [NOT_THE_ENGINES], warnings: [] });
    }
    expect(await toPng({ ok: false, errors: ["spec: x"], warnings: ["w"] })).toEqual({ ok: false, errors: ["spec: x"], warnings: ["w"] });
    expect((await toPng(figure, null as never)).ok).toBe(true);
  });

  it("makes no PNG of an SVG with more of anything than the engine writes: refused at once, before it is drawn", { timeout: 30_000 }, async () => {
    const W = 1414;
    const at = (body: string, box: string = `0 0 ${W} ${W}`): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="${box}">${body}</svg>`;
    expect(shapeOf(at(`<rect width="10" height="10"/>`))).toBeDefined();
    const tile = `<pattern id="p" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="2"/></pattern>`;
    const full = `width="${W}" height="${W}"`;
    const laughs = (n: number): string => {
      let defs = `<g id="l0"><rect width="10" height="10" fill="#f00"/></g>`;
      for (let i = 1; i <= n; i++) defs += `<g id="l${i}">${R(10, () => `<use href="#l${i - 1}"/>`).join("")}</g>`;
      return at(`<defs>${defs}</defs><use href="#l${n}"/>`);
    };
    const payloads: Record<string, string> = {
      "a morphology filter": at(`<filter id="f"><feMorphology radius="15"/></filter><rect ${full} filter="url(#f)"/>`),
      "a pattern scaled 10,000 times": at(`<pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="scale(10000)"><rect width="5" height="5"/></pattern><rect ${full} fill="url(#p)"/>`),
      "a convolution of order 30": at(`<filter id="f"><feConvolveMatrix order="30" kernelMatrix="${Array(900).fill(1).join(" ")}"/></filter><rect ${full} filter="url(#f)"/>`),
      "500 groups with an opacity, one in another": at(`<g opacity="0.9">`.repeat(500) + `<rect ${full}/>` + "</g>".repeat(500)),
      "a chain of 100 masks": at(R(100, (i) => `<mask id="m${i}"><rect ${full} fill="#fff"${i > 0 ? ` mask="url(#m${i - 1})"` : ""}/></mask>`).join("") + `<rect ${full} mask="url(#m99)"/>`),
      "a blur of 1,000,000": at(`<filter id="f" x="-10" y="-10" width="20" height="20"><feGaussianBlur stdDeviation="1000000"/></filter><rect ${full} filter="url(#f)"/>`),
      "a billion uses": laughs(9),
      "a tile of a hundredth": at(`<pattern id="p" width="0.01" height="0.01" patternUnits="userSpaceOnUse"><rect width="0.005" height="0.005"/></pattern><rect ${full} fill="url(#p)"/>`),
      "a dash of a ten-thousandth, scaled": at(`<path d="M0 0L1 1" stroke="#f00" stroke-dasharray="0.0001" transform="scale(1414)"/>`),
      "a turbulence filter": at(`<filter id="f"><feTurbulence baseFrequency="0.01" numOctaves="10"/></filter><rect ${full} filter="url(#f)"/>`),
      "a stroke a million wide": at(`<path d="M0 0L${W} ${W}" stroke="#f00" stroke-width="1000000"/>`),
      "1,000 groups, one in another": at("<g>".repeat(1000) + "</g>".repeat(1000)),
      "a use of itself": at(`<g id="a"><use href="#a"/></g>`),
      "a reference to nothing": at(`<rect ${full} mask="url(#nothing)"/>`),
      "an id twice": at(`<g id="a"/><g id="a"/>`),
      "no viewBox": `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}"><rect width="10" height="10"/></svg>`,
      "a root viewBox that enlarges 1,414 times": at(`<defs>${tile}</defs><rect width="10" height="10" fill="url(#p)"/>`, "0 0 1 1"),
      "a panel that enlarges 1,414 times": at(`<svg x="0" y="0" width="${W}" height="${W}" viewBox="0 0 1 1"><defs>${tile}</defs><rect width="1" height="1" fill="url(#p)"/></svg>`),
      "a panel within a panel": at(`<svg x="0" y="0" width="10" height="10" viewBox="0 0 10 10"><svg x="0" y="0" width="10" height="10" viewBox="0 0 10 10"/></svg>`),
      "scale(3) within scale(3)": at(`<defs>${tile}</defs><g transform="scale(3)"><g transform="scale(3)"><rect width="1" height="1" fill="url(#p)"/></g></g>`),
      "scale(3) used at scale(3)": at(`<defs>${tile}</defs><g id="a" transform="scale(3)"><rect width="1" height="1" fill="url(#p)"/></g><use href="#a" transform="scale(3)"/>`),
      "a tile of 1,000": at(`<defs><pattern id="p" width="1000" height="1000" patternUnits="userSpaceOnUse"><rect width="10" height="10"/></pattern></defs><rect ${full} fill="url(#p)"/>`),
      "a pathLength of a million": at(`<path d="M0 0L${W} ${W}" pathLength="1000000" stroke="#f00" stroke-dasharray="2 2"/>`),
      "a million dashes along a long path": at(`<path d="M0 0${" L50000 0 L0 0".repeat(60)}" stroke="#f00" stroke-dasharray="1 1"/>`),
      "3,000 masks": at(`<defs><mask id="m"><rect ${full} fill="#fff"/></mask></defs>` + R(3000, () => `<rect width="1" height="1" mask="url(#m)"/>`)),
      "100 filters": at(`<defs><filter id="f"><feGaussianBlur stdDeviation="5"/></filter></defs>` + R(100, () => `<rect width="1" height="1" filter="url(#f)"/>`)),
      "text 2,000 high": at(`<text x="0" y="0" font-size="2000">W</text>`),
      "a tile sized by what it fills": at(`<defs><pattern id="p" width="0.001" height="0.001" patternUnits="objectBoundingBox"><rect width="10" height="10"/></pattern></defs><rect ${full} fill="url(#p)"/>`),
      "a tile without its units": at(`<defs><pattern id="p" width="10" height="10"><rect width="5" height="5"/></pattern></defs><rect ${full} fill="url(#p)"/>`),
      "a filter sized by its element": at(`<defs><filter id="f" filterUnits="objectBoundingBox"><feGaussianBlur stdDeviation="5"/></filter></defs><rect ${full} filter="url(#f)"/>`),
      "a mask sized by its element": at(`<defs><mask id="m" maskUnits="objectBoundingBox"><rect ${full} fill="#fff"/></mask></defs><rect ${full} mask="url(#m)"/>`),
      "a gradient sized by its element": at(`<defs><linearGradient id="g" gradientUnits="objectBoundingBox"/></defs><rect ${full} fill="url(#g)"/>`),
      "a mask's content units": at(`<defs><mask id="m" maskContentUnits="objectBoundingBox"><rect width="1" height="1"/></mask></defs><rect ${full} mask="url(#m)"/>`),
      "a pattern's content units": at(`<defs><pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse" patternContentUnits="objectBoundingBox"><rect width="1" height="1"/></pattern></defs><rect ${full} fill="url(#p)"/>`),
      "dashes along smooth curves whose control points run away": at(`<path d="M0 0 Q0 0 0 0${" T1 0 T0 0".repeat(400)}" stroke="#f00" stroke-dasharray="1 1" fill="none"/>`),
      "path data that isn't": at(`<path d="M0 0 X10 10" stroke="#f00"/>`),
      "a raw control character": at(`<text>\u0001</text>`),
      "half a character": at(`<text>\ud800</text>`),
    };
    for (const [name, svg] of Object.entries(payloads)) {
      const started = performance.now();
      const result = await toPng({ ok: true, svg, width: W, height: W, warnings: [], mustFix: [], advice: [], notes: [] }, { scale: 2 });
      expect(result, name).toEqual({ ok: false, errors: [NOT_THE_ENGINES], warnings: [] });
      expect(performance.now() - started, name).toBeLessThan(500);
    }
  });

  it("makes no PNG of a result whose size is not its SVG's, so the image is held to its most pixels", async () => {
    const figure = drawn(FLOW);
    const large = `<svg xmlns="http://www.w3.org/2000/svg" width="40000" height="40000"><rect width="10" height="10"/></svg>`;
    for (const forged of [
      { ...figure, svg: large, width: 10, height: 10 },
      { ...figure, svg: `<svg xmlns="http://www.w3.org/2000/svg" data-q=' width="10" height="10"' width='40000' height='40000'><rect width="10" height="10"/></svg>`, width: 10, height: 10 },
      { ...figure, width: Number.NaN },
      { ...figure, height: "100" as unknown as number },
      { ...figure, width: figure.width * 2 },
    ]) {
      expect(await toPng(forged, { scale: 4 })).toEqual({ ok: false, errors: [NOT_THE_ENGINES], warnings: figure.warnings });
    }
  });

  it("never throws or rejects on a result or options that are not what they should be", async () => {
    const figure = drawn(FLOW);
    const throwing = new Proxy({}, { get: () => { throw new Error("no"); } });
    for (const result of [null, undefined, 42, "svg", [], { ok: true }, throwing]) expect((await toPng(result as never)).ok).toBe(false);
    expect(made(await toPng({ ...figure, advice: undefined, notes: 7 } as never)).notes).toEqual([]);
    const getter = { get scale(): number { throw new Error("no"); } };
    expect(await renderPng(FLOW, getter as never)).toEqual({ ok: false, errors: ["png: could not be drawn"], warnings: [] });
    expect((await renderPng(FLOW, throwing as never)).ok).toBe(false);
    expect((await toPng(figure, throwing as never)).ok).toBe(false);
  });

  it("draws a dense diagram at the limits, as panels, and answers with its notes", { timeout: 60_000 }, async () => {
    const result = made(await renderPng(DENSE, { stepsAsPanels: true, scale: 1, timeout: 60_000 }));
    expectSized(result);
    expect(result.notes.length).toBeGreaterThan(0);
  });
});
