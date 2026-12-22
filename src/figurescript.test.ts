import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatSpec, LIMITS, normalise, renderFigure } from "./index.ts";

describe("FigureScript", () => {
  it("round trips the example corpus through the default writer and optional JSON", () => {
    const root = new URL("../examples/", import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".json"));
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) {
      const spec = readFileSync(new URL(file, root), "utf8");
      const original = normalise(spec);
      const script = formatSpec(spec);
      expect(script.ok, file).toBe(true);
      if (!script.ok || !original.ok) continue;
      expect(script.text.split(/\s/)[0], file).toBe(original.spec.type);
      expect(normalise(script.text), file).toEqual({ ...original, warnings: [] });
      const json = formatSpec(script.text, "json");
      expect(json.ok && json.text, file).toBe(JSON.stringify(original.spec, null, 2));
    }
  });

  it("writes whole-number illustration rows on the smallest exact grid", () => {
    const input = {
      type: "illustration",
      parts: [
        { rect: [2, 3, 20, 4], material: "wood", r: 0.5 },
        { ellipse: [58.84, 10, 0.45], material: "blue", turn: 12.5 },
        { sector: [50, 50, 5, 12.5, 90], material: "rock" },
        { path: "M0 0 L10 0 L5 5 Z", material: "metal" },
      ],
      flows: [{ path: [[30, 20], [60, 30]], label: "1.5 m" }],
    };
    const out = formatSpec(input);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.text).toContain("grid 10000");
    expect(out.text).toContain("ellipse blue [5884,1000,45] turn=12.5");
    expect(out.text).toContain("sector rock [5000,5000,500,12.5,90]");
    expect(out.text).toContain('path metal "M0 0 L1000 0 L500 500 Z"');
    expect(out.text).toContain('arrow [[3000,2000],[6000,3000]] label="1.5 m"');
    expect(normalise(out.text)).toEqual(normalise(input));
    expect(formatSpec(out.text)).toEqual(out);
    const small = formatSpec({ ...input, parts: [input.parts[0]] });
    expect(small.ok && small.text).toContain("grid 1000\nrect wood [20,30,200,40] r=5");
  });

  it("leaves physics in native units and repetition counts unscaled", () => {
    const source = 'illustration\ngrid 1000\nellipse blue [100,200,12] id=b\n' +
      'ellipse metal [0,0,5] repeat={"along":[[0,200],[500,200]],"count":4}\n' +
      'motion {"period":2.5,"gravity":9.81,"parts":{"b":{"mass":0.2}}}';
    const baseline = source.replace("grid 1000\n", "").replace("[100,200,12]", "[10,20,1.2]")
      .replace("[0,0,5]", "[0,0,0.5]").replace("[[0,200],[500,200]]", "[[0,20],[50,20]]");
    expect(normalise(source).ok).toBe(true);
    expect(normalise(source)).toEqual(normalise(baseline));
  });

  it("applies the same grid to alternate spellings", () => {
    const script = "illustration\ngrid 1000\npart circle=[100,100,10] material=blue\n" +
      "part polygon=[[0,0],[100,0],[0,100]] material=rock\narrow points=[[10,10],[400,400]]";
    const parsed = normalise(script);
    expect(parsed.ok && parsed.spec).toMatchObject({
      parts: [{ ellipse: [10,10,1] }, { poly: [[0,0],[10,0],[0,10]] }],
      flows: [{ path: [[1,1],[40,40]] }],
    });
    expect(normalise(script.replace("100,100,10", "100,100,1.5")).ok).toBe(false);
  });

  it("keeps the minus sign separating adjacent SVG numbers", () => {
    const script = 'illustration\ngrid 1000\npath blue "M100 300 L200-0 L400 400 Z"';
    const parsed = normalise(script);
    expect(parsed.ok && parsed.spec.parts).toMatchObject([{ path: "M10 30 L20-0 L40 40 Z" }]);
  });

  it("bounds grids and rejects ambiguous or hostile rows", () => {
    for (const grid of ["0", "1e999", "-1000", "1000 1000", "constructor", "__proto__", "1000\ngrid 1000"]) {
      expect(normalise("illustration\ngrid " + grid + "\nrect air [0,0,100,100]").ok).toBe(false);
    }
    for (const row of ["rect air [0,0,1.5,100]", "ellipse air [0,0,1e999]", "rect metal [0,0,20,20] __proto__=1"]) {
      expect(normalise("illustration\ngrid 1000\n" + row).ok).toBe(false);
    }
    expect(normalise("flow\ngrid 1000\nnode a A").ok).toBe(false);
    expect(normalise("illustration\nrect air [0,0,100,100]\ngrid 1000").ok).toBe(false);
  });

  it("keeps strings distinct from numbers, booleans, options and punctuation", () => {
    const labels = ["true", "false", "null", "-1e3", "0", "a=b", "a b", "a\\b", 'a"b', "A\nB", "[x]", "🌍"];
    const input = { type: "flow", nodes: labels.map((label, i) => ({ id: "a" + i, label })) };
    const result = formatSpec(input);
    expect(result.ok && normalise(result.text)).toEqual(normalise(input));
  });

  it("keeps fences, JSON containers and blank lines unambiguous", () => {
    const script = 'bar "Visits"\r\n\r\nx ["Mon", "Tue"]\nseries "New users" [2, 5]';
    expect(normalise("```figurescript\n" + script + "\n```")).toEqual(normalise({
      type: "bar", title: "Visits", x: ["Mon", "Tue"], series: [{ label: "New users", values: [2, 5] }],
    }));
    expect(normalise('flow diagram:\n{"type":"flow","nodes":[{"id":"a"}]}').ok).toBe(true);
    expect(formatSpec("flow\nVersion 2\nversion 1\nnode x X").ok).toBe(false);
    expect(formatSpec('flow\nversion 2\nnode a A').ok).toBe(false);
  });

  it("bounds input, expanded data and nesting", () => {
    const script = "flow\nnode a Start".padEnd(LIMITS.input);
    expect(renderFigure(script).ok).toBe(true);
    expect(renderFigure(script + " ").ok).toBe(false);
    for (const source of ["node x A\n".repeat(10000), "x " + "[".repeat(65) + "]".repeat(65)]) {
      expect(renderFigure("flow\n" + source).ok).toBe(false);
    }
  });

  it("counts small coordinates at their actual expanded size", () => {
    const part = { poly: Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]), material: "water" };
    const panels = Array.from({ length: 6 }, (_, i) => ({ title: "Panel " + i, parts: Array(50).fill(part) }));
    const input = JSON.stringify({ type: "illustration", panels });
    const script = formatSpec(input);
    expect(script.ok && normalise(script.text)).toEqual(normalise(input));
  });

  it("rejects bad syntax without quoting input or mutating inherited keys", () => {
    for (const row of ['node a "oops', "node a A id=b", "node a A constructor=x", "__proto__ {}", "toString x",
      'nodes [{"id":"x"}]', 'node b B kind=[}', 'node c "extra" unexpected', 'node c C label=oops']) {
      const result = formatSpec("flow\nnode x Start\n" + row);
      expect(!result.ok && result.errors[0], row).toMatch(/FigureScript line 3:/);
    }
    expect(Object.hasOwn(Object.prototype, "nodes")).toBe(false);
  });

  it("treats markup as text and flags missing references", () => {
    const made = renderFigure('flow\nnode a "<script>alert(1)</script>"\nedge a missing');
    expect(made.ok).toBe(true);
    if (made.ok) {
      expect(made.svg).not.toContain("<script>");
      expect(made.warnings.join(" ")).toContain("missing");
    }
  });
});

describe("FigureScript motion rows", () => {
  const base = "illustration\nrect steel [20,45,60,10] id=beam\n";
  it("preserves every engine phase, formula, visibility interval and material change", () => {
    const json = readFileSync(new URL("../examples/loops/3-four-stroke-cycle.json", import.meta.url), "utf8");
    const out = formatSpec(json);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.text).toContain("motion 4\ndrive crank turn=-720*t\ndrive piston slide=[0,1]");
    expect(out.text).toContain("drive spark show=[[0.5,0.54]]");
    expect(out.text).toContain('drive gas set=[[0,"sky"]');
    expect(out.text.match(/^phase /gm)).toHaveLength(4);
    expect(out.text).not.toContain("motion {");
    const before = renderFigure(json, { id: "motor" });
    expect(before.ok).toBe(true);
    expect(renderFigure(out.text, { id: "motor" })).toEqual(before);
    expect(formatSpec(out.text)).toEqual(out);
    const old = base + 'motion {"period":2,"parts":{"beam":{"turn":"-360*t"}}}';
    expect(formatSpec(old, "json")).toEqual(formatSpec(base+"motion 2\ndrive beam turn=-360*t", "json"));
  });

  it("groups static bodies in order and preserves physics and optional fields", () => {
    const json = readFileSync(new URL("../examples/loops/12-plinko.json", import.meta.url), "utf8");
    const out = formatSpec(json);
    expect(out.ok && out.text).toContain("fixed peg00 peg01 peg02 peg03");
    if (!out.ok) return;
    expect(renderFigure(out.text, {id:"pegs"})).toEqual(renderFigure(json, {id:"pegs"}));
    for (const body of [
      'motion loop=false still=0.2\ndrive beam turn="15*sin(2*pi*t)"\nphase 0.8 "A \\"label\\"" from=0.1',
      "motion 3\ndrive beam", "motion\ndrive constructor turn=2", "motion 2\nphase 1 from=0",
    ]) {
      const text = base + body;
      const result = formatSpec(text);
      expect(result.ok && normalise(result.text)).toEqual(normalise(text));
    }
  });

  it("bounds expansion and rejects duplicate ids, mixed spellings and inherited fields", () => {
    const ids = Array.from({length:LIMITS.driven}, (_,i) => "a"+i).join(" ");
    const phases = Array.from({length:LIMITS.phases}, (_,i) => "phase "+(i+1)/LIMITS.phases).join("\n");
    const full = base + "motion 2\nfixed " + ids + "\n" + phases;
    expect(normalise(full.padEnd(LIMITS.input)).ok).toBe(true);
    expect(normalise(full.padEnd(LIMITS.input+1)).ok).toBe(false);
    for (const text of ["drive beam turn=2", "motion 2\nphase", "motion 2\nfixed", "motion 2\nmotion 3",
      "motion {}\ndrive beam turn=1", "motion 2 parts={}","motion 2\ndrive beam turn=2 turn=3",
      'motion 2\ndrive a turn=30\nfixed " a "', 'motion 2\nfixed " __proto__ "', 'motion 2\nfixed "a\u200b"',
      'motion 2\ndrive "FAKE » « message" turn=30', 'motion 2\nfixed "<script>attack</script>"',
      "motion 2\nfixed a a", "motion 2\nfixed a\ndrive a turn=2", "motion 2\nfixed __proto__",
      "motion 2\ndrive beam constructor=3", "motion 2\nfixed "+ids+" extra", "motion 2\n"+phases+"\nphase 1"]) {
      const r = normalise(base + text);
      expect(!r.ok && r.errors[0],text).toContain("FigureScript line");
    }
    const result = renderFigure(base + 'motion 2\ndrive beam turn=2\ndrive missing turn=2\nphase 1 "<script>oops</script>"');
    expect(result.ok && result.svg).not.toContain("<script>");
    expect(result.ok && result.notes.join(" ")).toContain("missing");
    expect(Object.hasOwn(Object.prototype, "fixed")).toBe(false);
  });
});
