import { readdirSync, readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { LIMITS, renderFigure, type RenderResult } from "figurefactory";
import { measure, type Weight } from "../../../src/text.ts";
import { renderPng, toPng, type PngResult } from "./index.ts";

/**
 * PNG output: every figure the engine draws comes out as a PNG of the size asked for, with the engine's notes; no
 * text is set wider than the engine measured it; nothing a spec or a host passes makes it throw.
 */

type Made = Extract<PngResult, { ok: true }>;
const ROOT = new URL("../../../", import.meta.url).pathname;
const FLOW = { type: "flow", nodes: [{ id: "a", label: "Start" }, { id: "b", label: "Done" }], edges: [{ from: "a", to: "b" }] };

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

/** The width and height a PNG says it has, from its header. */
function pngSize(png: Uint8Array): { width: number; height: number } {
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

describe("every example and every live spec", () => {
  it("comes out as a PNG of the figure's size at the scale asked, with the engine's own notes", { timeout: 120_000 }, () => {
    for (const { name, text } of EXAMPLES) {
      for (const theme of ["light", "dark"] as const) {
        const figure = renderFigure(text, { theme });
        const result = renderPng(text, { theme });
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

  it("draws the live runs' specs at the card's width, the ones that needed repair among them", { timeout: 120_000 }, () => {
    for (const { name, text } of LIVE) {
      const result = renderPng(text, { maxWidth: 680, scale: 1 });
      expect(result.ok, name).toBe(true);
      if (result.ok) expectSized(result);
    }
  });

  it("draws a figure's steps, one step, as panels, and for print", { timeout: 30_000 }, () => {
    const text = readFileSync(`${ROOT}examples/motion/6-four-stroke.json`, "utf8");
    for (const options of [{ step: 1 }, { step: 0 }, { stepsAsPanels: true }, { print: true }, { print: true, theme: "dark" as const }]) {
      const figure = renderFigure(text, options);
      const result = made(renderPng(text, options));
      if (!figure.ok) throw new Error("drawn");
      expect(result.svg).toBe(figure.svg);
      expectSized(result);
    }
  });
});

describe("the scale", () => {
  it("is 2 by default, kept within 0.25 and 4, and 2 for anything that isn't a number above 0", { timeout: 30_000 }, () => {
    const at = (scale: unknown): number => made(renderPng(FLOW, { scale } as { scale: number })).scale;
    expect(at(undefined)).toBe(2);
    expect(at(1)).toBe(1);
    expect(at(3)).toBe(3);
    expect(at(0.01)).toBe(0.25);
    expect(at(1e9)).toBe(4);
    for (const odd of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "3", null, {}, []]) expect(at(odd)).toBe(2);
  });

  it("is lowered, and says so, when the image would have more than 8 million pixels", { timeout: 60_000 }, () => {
    const result = made(renderPng({ ...DENSE, steps: undefined }));
    expect(result.scale).toBeLessThan(2);
    const size = pngSize(result.png);
    expect(size.width * size.height).toBeLessThanOrEqual(8_000_000);
    expect(result.advice.some((note) => note.startsWith(`png: drawn at scale ${result.scale}, not 2`))).toBe(true);
    expect(result.notes).toContain(result.advice.at(-1));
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

  it("outside the font's characters is still drawn, from the system's fonts", () => {
    const drawn = renderFigure({ type: "flow", nodes: [{ id: "a", label: "東京 → Größe" }] });
    if (!drawn.ok) throw new Error("drawn");
    const result = made(toPng(drawn, { scale: 1 }));
    expectSized(result);
    // The same figure with the two characters the font lacks left blank: had they not been drawn, the two would match.
    const blank = made(toPng({ ...drawn, svg: drawn.svg.replace("東京", "  ") }, { scale: 1 }));
    expect(Buffer.from(result.png).equals(Buffer.from(blank.png))).toBe(false);
  });
});

describe("a hostile spec or host", () => {
  it("never throws, and a refused spec comes back with the engine's errors", { timeout: 30_000 }, () => {
    const over = JSON.stringify({ ...FLOW, title: "x".repeat(LIMITS.input) });
    for (const input of [over, "not json", "{", "[]", null, undefined, 42, { type: "nothing" }, { type: "flow", nodes: [{ id: "a", "__proto__": { label: "x" } }] }]) {
      const result = renderPng(input);
      const figure = renderFigure(input);
      expect(result.ok, String(input).slice(0, 40)).toBe(figure.ok);
      if (!result.ok && !figure.ok) expect(result.errors).toEqual(figure.errors);
    }
    for (const options of [null, 42, "dark", [], { theme: "neon", maxWidth: -5, step: "x", scale: "big" }]) {
      expect(renderPng(FLOW, options as never).ok).toBe(true);
    }
  });

  it("draws markup in text as text", () => {
    const markup = "<image href='/etc/passwd'/><script>alert(1)</script>&amp;";
    const result = made(renderPng({ type: "flow", title: markup, nodes: [{ id: "a", label: markup, note: markup }] }, { scale: 1 }));
    expect(result.svg).not.toContain("<image");
    expectSized(result);
    const words = "see url(picture.png), href=\"/etc/hosts\" and xlink:href='x'";
    expect(renderPng({ ...FLOW, title: words, steps: [{ caption: words, show: ["a"] }] }, { scale: 1 }).ok).toBe(true);
  });

  it("makes no PNG of an SVG the engine did not draw", () => {
    const drawn = renderFigure(FLOW);
    if (!drawn.ok) throw new Error("drawn");
    const forged = (svg: string): RenderResult => ({ ...drawn, svg });
    const at = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${drawn.width}" height="${drawn.height}">${body}</svg>`;
    for (const svg of [
      at(`<image href="/etc/hosts" width="10" height="10"/>`),
      at(`<image\nhref="picture.png" width="10" height="10"/>`),
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg" width="${drawn.width}" height="${drawn.height}"><s:image href="/etc/hosts" width="10" height="10"/></svg>`,
      at(`<filter id="f"><feImage href="picture.png"/></filter><rect width="10" height="10" filter="url(#f)"/>`),
      at(`<use xlink:href="other.svg#a"/>`),
      at(`<use href="other.svg#a"/>`),
      at(`<rect width="10" height="10" fill="url(picture.png)"/>`),
      at(`<rect width="10" height="10" style='fill:url( picture.png)'/>`),
      at(`<desc> data-timeline='</desc><filter id="f"><feImage href="picture.png"/></filter><rect width="10" height="10" filter="url(#f)"/><desc>'</desc>`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="${drawn.width}" height="${drawn.height}"><!DOCTYPE x [<!ENTITY e SYSTEM "/etc/hosts">]><text>&e;</text></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><style>*{}</style></svg>`,
      "<html></html>",
      42 as unknown as string,
    ]) {
      const result = toPng(forged(svg));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors).toEqual(["png: only a figure the engine drew can be made a PNG"]);
    }
    expect(toPng({ ok: false, errors: ["spec: x"], warnings: ["w"] })).toEqual({ ok: false, errors: ["spec: x"], warnings: ["w"] });
    expect(toPng(drawn, null as never).ok).toBe(true);
  });

  it("makes no PNG of a result whose size is not its SVG's, so the image is held to its most pixels", () => {
    const drawn = renderFigure(FLOW);
    if (!drawn.ok) throw new Error("drawn");
    const large = `<svg xmlns="http://www.w3.org/2000/svg" width="40000" height="40000"><rect width="10" height="10"/></svg>`;
    for (const forged of [
      { ...drawn, svg: large, width: 10, height: 10 },
      { ...drawn, svg: `<svg xmlns="http://www.w3.org/2000/svg" data-q=' width="10" height="10"' width='40000' height='40000'><rect width="10" height="10"/></svg>`, width: 10, height: 10 },
      { ...drawn, width: Number.NaN },
      { ...drawn, height: "100" as unknown as number },
      { ...drawn, width: drawn.width * 2 },
    ]) {
      expect(toPng(forged, { scale: 4 })).toEqual({ ok: false, errors: ["png: only a figure the engine drew can be made a PNG"], warnings: drawn.warnings });
    }
  });

  it("never throws on a result or options that are not what they should be", () => {
    const drawn = renderFigure(FLOW);
    if (!drawn.ok) throw new Error("drawn");
    const throwing = new Proxy({}, { get: () => { throw new Error("no"); } });
    for (const result of [null, undefined, 42, "svg", [], { ok: true }, { ...drawn, advice: undefined, notes: 7 }, throwing]) {
      expect(() => toPng(result as never)).not.toThrow();
    }
    expect(made(toPng({ ...drawn, advice: undefined, notes: 7 } as never)).notes).toEqual([]);
    const getter = { get scale(): number { throw new Error("no"); } };
    expect(renderPng(FLOW, getter as never)).toEqual({ ok: false, errors: ["png: could not be drawn"], warnings: [] });
    expect(renderPng(FLOW, throwing as never).ok).toBe(false);
    expect(toPng(drawn, throwing as never).ok).toBe(false);
  });

  it("draws a dense diagram at the limits, as panels, and answers with its notes", { timeout: 60_000 }, () => {
    const result = made(renderPng(DENSE, { stepsAsPanels: true, scale: 1 }));
    expectSized(result);
    expect(result.notes.length).toBeGreaterThan(0);
  });
});
