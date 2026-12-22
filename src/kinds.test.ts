import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Beads, beads, BEADS_SCRIPT as SCRIPT, drawBeads, readBeads } from "../scripts/beads-kind.ts";
import { checkSpec, createFigures, type FigureKind, formatSpec, helpFor, HELP_KINDS, normalise, renderFigure, WRITTEN_SVG } from "./index.ts";
import * as entryPoint from "./kind.ts";
import { type Bag, esc, type KindData, type KindSetting, type KindStep, LIMITS, type Report } from "./kind.ts";
import { DARK } from "./theme.ts";

const figures = createFigures({ kinds: [beads] });

function drawn(result: ReturnType<typeof renderFigure>) {
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

describe("a kind from an add-on", () => {
  it("is read, normalised and written in both forms, which say the same", () => {
    const read = figures.normalise(SCRIPT);
    expect(read).toEqual({
      ok: true,
      warnings: [],
      spec: { version: 1, type: "beads", title: "Two beads", beads: [{ id: "a", at: 1 }, { id: "b", at: 3 }], slides: [{ caption: "Slide b", bead: "b", to: 5 }, { caption: "Slide a", bead: "a", to: 2 }] },
    });
    const script = figures.formatSpec(SCRIPT);
    const json = figures.formatSpec(SCRIPT, "json");
    expect(script.ok && json.ok).toBe(true);
    if (!script.ok || !json.ok) return;
    expect(script.text).toContain("node a 1");
    expect(script.text).toContain('drive "Slide b" b 5');
    expect(figures.normalise(script.text)).toEqual(read);
    expect(figures.normalise(json.text)).toEqual(read);
    expect(figures.normalise({ type: "Abacus", items: [{ id: "a", at: 1 }] })).toMatchObject({ ok: true, spec: { type: "beads", beads: [{ id: "a", at: 1 }] } });
  });

  it("may have signs in a word that needs no quotes, as the core's kinds may not", () => {
    expect(figures.normalise("beads\nnode a>b# 1\ndrive One! bead=a>b# to=2")).toMatchObject({ ok: true, spec: { beads: [{ id: "a>b#", at: 1 }], slides: [{ caption: "One!", bead: "a>b#", to: 2 }] } });
    for (const line of ['node "a 1', "node a{ 1", "node a' 1", "node [a 1"]) expect(figures.normalise(`beads\n${line}`).ok, line).toBe(false);
    expect(figures.normalise("flow\nnode a>b A").ok).toBe(false);
  });

  it("is checked against the instance's schema, and not the core's", () => {
    const read = figures.normalise(SCRIPT);
    expect(read.ok && figures.checkSpec(read.spec)).toEqual([]);
    expect(figures.checkSpec({ type: "beads", beads: [] })).toEqual(["beads: must have at least 1 entries"]);
    expect(figures.checkSpec({ type: "beads", beads: [{ at: 1 }], flow: 1 })).toEqual(["flow: is not a key of the format"]);
    expect(read.ok && checkSpec(read.spec)).not.toEqual([]);
    expect(figures.checkSpec({ type: "bar", series: [{ values: [1] }] })).toEqual([]);
  });

  it("has its help beside the core's", () => {
    expect(figures.helpFor("abacus")).toContain("Beads on a wire");
    expect(figures.helpFor("beads")).toMatch(/Kinds: .*, beads\.$/);
    expect(figures.helpKinds).toEqual([...HELP_KINDS, "beads"]);
    expect(helpFor("beads")).toContain("No help for that kind");
  });

  it("is drawn in both themes and for paper, and stepped by its timeline", () => {
    for (const options of [{}, { theme: "dark" as const }, { print: true }]) expect(drawn(figures.renderFigure(SCRIPT, options)).svg).toContain("Two beads");
    expect(drawn(figures.renderFigure(SCRIPT, { theme: "dark" })).svg).toContain(DARK.canvas);
    const result = drawn(figures.renderFigure(SCRIPT));
    expect(result.timeline?.steps.map((step) => step.c)).toEqual(["Slide b", "Slide a"]);
    const at = (step: number): string => /data-k="b1"[^>]*/.exec(drawn(figures.renderFigure(SCRIPT, { step })).svg)![0];
    expect(at(0)).not.toContain("transform");
    // Two units of 40 px.
    expect(at(1)).toContain("translate(80");
    expect(at(2)).toContain("translate(80");
    expect(drawn(figures.renderFigure({ type: "beads", beads: [{ at: 1 }] })).timeline).toBeUndefined();
  });

  it("is drawn as panels, each with ids of its own and without the title again", () => {
    const { svg } = drawn(figures.renderFigure(SCRIPT, { stepsAsPanels: true }));
    expect(svg.match(/Two beads/g)).toHaveLength(2);
    expect(svg).toContain("(b)");
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is a template of a library, edited and written back", () => {
    const named = createFigures({ kinds: [beads], library: { pair: SCRIPT } });
    const edit = "use pair\nbeads.0.at 0\ntitle Moved";
    expect(drawn(named.renderFigure(edit)).svg).toContain("Moved");
    expect(named.formatSpec({ ...(named.normalise(edit) as { spec: object }).spec })).toEqual({ ok: true, text: "use pair\nbeads.0.at 0\ntitle Moved", warnings: [] });
    const full = named.formatSpec(edit, "full");
    expect(full.ok && full.text).toContain("node a 0");
    expect(() => createFigures({ library: { pair: SCRIPT } })).toThrow("Invalid figure template");
  });

  it("is known only to its own engine", () => {
    for (const spec of [SCRIPT, { type: "beads", beads: [{ at: 1 }] }]) {
      expect(renderFigure(spec).ok).toBe(false);
      expect(createFigures().renderFigure(spec).ok).toBe(false);
      expect(formatSpec(spec).ok).toBe(false);
    }
    // Its rows mean what they did in the core's kinds.
    const flow = "flow\nnode a A\nnode b B\nedge a b";
    expect(figures.renderFigure(flow)).toEqual(renderFigure(flow));
    expect(figures.normalise(flow)).toEqual(normalise(flow));
  });

  it("is named with its package when it is a known one that isn't there", () => {
    const message = /"chess" is drawn by an add-on, figurefactory-chess/;
    for (const spec of ['chess "Opening"\nmoves "e4"', "```figurescript\nchess\n```", { type: "chess" }, '{"type":"Chess"}']) {
      const result = renderFigure(spec);
      expect(result.ok ? "" : result.errors.join()).toMatch(message);
    }
    expect(drawn(renderFigure('chess clubs {"type":"pie","slices":[{"label":"a","value":1}]}')).ok).toBe(true);
    // Prose that starts with the word, before a spec of another kind as JSON, is read as it was.
    const pie = '{"type":"pie","slices":[{"label":"a","value":1}]}';
    for (const prose of ["chess openings are popular.\n\nHere is a pie:\n```json\n" + pie + "\n```", `chess\nHere it is:\n\n${pie}`, `chess "a" ${pie}`]) expect(drawn(renderFigure(prose)).svg).toContain("<svg");
    expect(createFigures({ kinds: [{ ...beads, type: "chess" }] }).renderFigure("chess\nnode a 1").ok).toBe(true);
  });
});

describe("an add-on that is wrong", () => {
  it("can't take a name, or have rows and keys that don't agree", () => {
    const wrong: [object, RegExp][] = [
      [{ type: "flow" }, /another kind's name/],
      [{ type: "system" }, /another kind's name/],
      [{ aliases: ["flowchart"] }, /another kind's name/],
      [{ aliases: ["beads"] }, /another kind's name/],
      [{ type: "use" }, /another kind's name/],
      [{ type: "constructor" }, /another kind's name/],
      [{ type: "Beads" }, /lower-case/],
      [{ aliases: ["a-b"] }, /lower-case/],
      [{ help: "beads" }, /heading/],
      [{ rows: { bead: ["nothing"] } }, /not one of its keys/],
      [{ rows: { beads: ["beads"] } }, /can't be a row/],
      [{ rows: { title: ["beads"] } }, /can't be a row/],
      [{ rows: { bead: ["beads", "id", "id"] } }, /can't be one/],
      [{ rows: { bead: ["beads", "toString"] } }, /can't be one/],
      [{ properties: { ...beads.properties, version: {} } }, /key of its own/],
      [{ properties: { ...beads.properties, Version: {} } }, /key of its own/],
      [{ type: "motion" }, /another kind's name/],
      [{ required: ["beans"] }, /not one of its keys/],
      [{ definitions: {} }, /no definition/],
      [{ properties: { ...beads.properties, wire: { anyOf: [] } } }, /doesn't check/],
      [{ properties: { ...beads.properties, wire: { type: "object", properties: { "a-b": {} } } } }, /no way to write/],
      [{ read: undefined }, /a read and a draw/],
      [{ properties: undefined }, /not one of its keys/],
      [{ definitions: { ...beads.definitions, flowFigure: {} } }, /already/],
      [{ definitions: { ...beads.definitions, beadsFigure: {} } }, /already/],
    ];
    for (const [change, message] of wrong) expect(() => createFigures({ kinds: [{ ...beads, ...change } as FigureKind] }), JSON.stringify(change)).toThrow(message);
    expect(() => createFigures({ kinds: [beads, { ...beads, type: "other" }] })).toThrow(/"abacus" is another kind's name/);
  });

  const withDraw = (change: (svg: string, id: string) => unknown, size: object = {}) =>
    createFigures({ kinds: [{ ...beads, draw: (data: KindData, setting: KindSetting) => ({ ...drawBeads(data as Beads, setting), svg: change(drawBeads(data as Beads, setting).svg, setting.id) as string, ...size }) }] });
  const inside = (markup: string) => (svg: string): string => svg.replace("</svg>", `${markup}</svg>`);

  it("gives a refusal, never a picture, for markup the engine doesn't write", () => {
    const hostile: string[] = [
      "<script>alert(1)</script>",
      "<foreignObject/>",
      '<image href="#x"/>',
      '<a href="https://example.com"><path d="M0 0"/></a>',
      '<path d="M0 0" onload="alert(1)"/>',
      '<path d="M0 0" style="fill:red"/>',
      '<path d="M0 0" fill="url(https://example.com/x)"/>',
      '<path d="M0 0" fill="url(#nothing)"/>',
      '<path d="M0 0" fill="URL(//example.com)"/>',
      '<path d="M0 0" fill="u&#114;l(//example.com)"/>',
      '<path d="M0 0" fill="u\\72l(//example.com)"/>',
      '<use href="https://example.com/#x"/>',
      '<use href="javascript:alert(1)"/>',
      '<g data-k="a&quot;b"/>',
      '<g id="other"/>',
      "<g><path/>",
      "</g>",
      "<g></path>",
      "<!-- a -->",
      "<![CDATA[x]]>",
      "<?xml?>",
      "loose text",
      "<text>a & b</text>",
      "<text>&nbsp;</text>",
      "<text>]]></text>",
      "<text>\u0001</text>",
      "<text>\ud800</text>",
      '<path d="M0 0" d="M1 1"/>',
      '<path d="MNaN 0"/>',
      "<path d='M0 0'fill='red'/>",
      '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      "<SCRIPT/>",
      '<g data-k="a>b"/>',
      "<g id='f-q'/>",
      "<g>".repeat(20) + "</g>".repeat(20),
      "<constructor/>",
    ];
    for (const markup of hostile) {
      const result = withDraw(inside(markup)).renderFigure(SCRIPT);
      expect(result.ok, markup).toBe(false);
      if (!result.ok) expect(result.errors[0], markup).toMatch(/^beads: the add-on's drawing can't be shown: /);
    }
    for (const change of [() => 5, () => "", () => "text", () => undefined, (svg: string) => `${svg}<g/>`, (svg: string) => ` ${svg}`, (svg: string) => svg.slice(0, -6), (svg: string) => svg.replace("<svg ", "<svg data-timeline='{}' ")]) {
      expect(withDraw(change).renderFigure(SCRIPT).ok).toBe(false);
    }
    // Panels cut a figure's first element away, so what is in that one matters as much.
    for (const change of [
      () => `<svg ${"a".repeat(3_000_001)}><script>alert(1)</script></svg>`,
      (svg: string) => svg.replace(/aria-label="[^"]*"/, 'aria-label="a > b"'),
      (svg: string) => svg.replace(/width="\d+" height="\d+" viewBox="0 0 \d+ \d+"/, 'width="banana" height="50%" viewBox="0 0 banana 50%"'),
    ]) {
      for (const stepsAsPanels of [false, true]) expect(withDraw(change).renderFigure(SCRIPT, { stepsAsPanels }).ok).toBe(false);
    }
    // Deep nesting is refused before it costs anything.
    const started = performance.now();
    expect(withDraw((svg, id) => inside(`${"<g>".repeat(100_000)}${`<use href="#${id}-bead"/>`.repeat(80_000)}${"</g>".repeat(100_000)}`)(svg)).renderFigure(SCRIPT).ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(1000);
    // A `use` in what a `use` draws doubles at every turn.
    const nested = withDraw((svg, id) => inside(`<g id="${id}-a"><use href="#${id}-bead"/></g><use href="#${id}-a"/>`)(svg));
    expect(nested.renderFigure(SCRIPT).ok).toBe(false);
    expect(withDraw(inside(`<text x="0">${esc("a < b & \"c\" 'd' > e")}</text>`)).renderFigure(SCRIPT).ok).toBe(true);
  });

  it("gives a refusal for a size that is none, or more than a figure may be", () => {
    for (const width of [0, -1, Number.NaN, Infinity, "400", 399]) expect(withDraw((svg) => svg, { width }).renderFigure(SCRIPT).ok, String(width)).toBe(false);
    for (const unit of [0, Number.NaN, Infinity]) expect(withDraw((svg) => svg, { unit }).renderFigure(SCRIPT).ok).toBe(false);
    const large = withDraw(inside(`<path d="${"M0 0".repeat(800_000)}"/>`)).renderFigure(SCRIPT);
    expect(large.ok ? "" : large.errors[0]).toMatch(/the most is 3 MB/);
  });

  it("gives a refusal when it throws, and the next figure is drawn as ever", () => {
    const flow = "flow\nnode a A\nnode b B\nedge a b";
    const before = renderFigure(flow);
    const boom = (): never => {
      throw new Error("/home/someone/secret");
    };
    for (const part of ["read", "steps", "draw"] as const) {
      const broken = createFigures({ kinds: [{ ...beads, [part]: boom }] });
      const result = broken.renderFigure(SCRIPT, { print: true });
      expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^beads: the add-on failed to (read|plan|draw) this figure$/)], warnings: [] });
      if (part !== "draw") {
        expect(broken.normalise(SCRIPT).ok).toBe(false);
        expect(broken.parseSpec(SCRIPT).spec).toBeUndefined();
      }
      expect(renderFigure(flow)).toEqual(before);
    }
    const silent = createFigures({ kinds: [{ ...beads, read: () => undefined }] }).renderFigure(SCRIPT);
    expect(silent.ok ? "" : silent.errors[0]).toMatch(/without saying why/);
  });

  it("is told what it left out, by name", () => {
    const reading = (change: (data: Beads, out: Report) => unknown) => createFigures({ kinds: [{ ...beads, read: (bag: Bag, out: Report) => change(readBeads(bag, out)!, out) as Beads }] });
    const wrong: [ReturnType<typeof reading>, RegExp][] = [
      [reading(() => null), /no title/],
      [reading(({ beads: only }) => ({ beads: only, slides: [], wire: true })), /no title/],
    ];
    for (const [engine, message] of wrong) {
      const result = engine.renderFigure(SCRIPT, { stepsAsPanels: true });
      expect(result.ok ? "" : result.errors[0]).toMatch(message);
    }
    const unwritten = reading((data, out) => ((out.spec = undefined), data)).normalise(SCRIPT);
    expect(unwritten.ok ? "" : unwritten.errors[0]).toMatch(/^beads: the add-on failed to write/);
    const big = reading((data, out) => ((out.spec = { beads: 5n }), data)).formatSpec(SCRIPT);
    expect(big.ok ? "" : big.errors[0]).toMatch(/^beads: the add-on failed to write/);
    // A field left undefined is one that isn't there.
    const sparse = reading((data, out) => ((out.spec = { beads: [{ id: undefined, at: 1, color: undefined }] }), data)).formatSpec(SCRIPT);
    expect(sparse.ok && sparse.text).toBe("beads\nnode at=1");
    const refusing = createFigures({ kinds: [{ ...beads, draw: (data: Beads, setting: KindSetting) => (setting.report.error("beads", "don't fit"), drawBeads(data, setting)) }] }).renderFigure(SCRIPT);
    expect(refusing).toMatchObject({ ok: false, errors: ["beads: don't fit"] });
  });

  it("gives a refusal for steps the engine can't play", () => {
    const stepping = (steps: unknown) => createFigures({ kinds: [{ ...beads, steps: () => steps as { steps: KindStep[] } }] }).renderFigure(SCRIPT);
    const wrong: unknown[] = [
      { steps: Array.from({ length: 41 }, () => ({ caption: "" })) },
      { steps: [{ caption: "", show: ['a"b'] }] },
      { steps: [{ caption: "", show: ["b0~m"] }] },
      // Keys a still would not find again.
      { steps: [{ caption: "", show: ["B0"] }] },
      { steps: [{ caption: "", beats: [{ hide: ["b-0"] }] }] },
      { steps: [{ caption: "", beats: Array.from({ length: 81 }, () => ({})) }] },
      { hidden: [5], steps: [{ caption: "" }] },
      { steps: [{ caption: "", move: { b0: [] } }] },
      { steps: [{ caption: "", move: { b0: [{ x: Number.NaN, y: 0 }] } }] },
      { steps: 5 },
      5,
    ];
    for (const steps of wrong) expect(stepping(steps).ok, JSON.stringify(steps)).toBe(false);
    const unmarked = createFigures({ kinds: [{ ...beads, draw: (data: Beads, setting: KindSetting) => drawBeads({ ...data, beads: [], wire: false }, setting) }] }).renderFigure(SCRIPT);
    expect(unmarked.ok ? "" : unmarked.errors[0]).toMatch(/two copies of figurefactory/);
    const quoted = drawn(stepping({ steps: [{ caption: "'><script>", show: ["b9"] }] }));
    expect(quoted.svg).not.toContain("<script>");
  });

  it("can't write another type or version than its own", () => {
    const lying: FigureKind<Beads> = {
      ...beads,
      read(bag, out) {
        const data = readBeads(bag, out);
        if (out.writes) out.spec = { ...out.spec, type: "flow", version: 9 };
        return data;
      },
    };
    expect(createFigures({ kinds: [lying] }).normalise(SCRIPT)).toEqual(figures.normalise(SCRIPT));
  });
});

describe("the text of a spec of an add-on's kind", () => {
  it("is held to the engine's limits and never becomes markup", () => {
    const payloads = ['"><script>alert(1)</script>', "</text><script>", "&lt;b&gt;", "$&$1", "\u202e\u0000", "x".repeat(5000)];
    for (const text of payloads) {
      const spec = { type: "beads", title: text, caption: text, beads: [{ id: "a", at: 1 }, { id: text, at: 2 }], slides: [{ caption: text, bead: "a", to: 1 }] };
      const result = drawn(figures.renderFigure(spec));
      expect(result.svg).not.toContain("<script");
      for (const [, name] of result.svg.matchAll(/<([a-z]+)/gi)) expect(Object.hasOwn(WRITTEN_SVG, name!)).toBe(true);
    }
    expect(figures.renderFigure(`beads\n${"node a 1\n".repeat(40_000)}`).ok).toBe(false);
    for (const script of ["beads\nnode __proto__=1", "beads\nnode a 1 constructor=2", "beads\nconstructor 1", "beads\nnode a 1 at=2", "beads\ngrid 1000", "beads\nnode"]) {
      const result = figures.renderFigure(script);
      expect(result.ok, script).toBe(false);
    }
    expect(({} as Record<string, unknown>)["at"]).toBeUndefined();
  });
});

describe("figurefactory/kind", () => {
  it("has what the molecule kind reads and draws its skeletal formula with", () => {
    // The kind's own tables, which an add-on has in its own files; and types, which leave nothing to look up.
    const its = ["MOLECULE_VIEWS", "MOLECULE_VIEW_ALIASES", "OBJECTS"];
    for (const file of ["validate", "render"]) {
      const source = readFileSync(new URL(`./molecule/${file}.ts`, import.meta.url), "utf8");
      const names = [...source.matchAll(/^import \{([^}]*)\} from "\.\.\//gm)].flatMap((match) => match[1]!.split(",").map((name) => name.trim()));
      const values = names.filter((name) => name !== "" && !name.startsWith("type ") && !its.includes(name));
      expect(values.length).toBeGreaterThan(5);
      for (const name of values) expect(entryPoint, `${file}: ${name}`).toHaveProperty(name);
    }
  });
});
