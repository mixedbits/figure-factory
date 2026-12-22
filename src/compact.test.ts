import { describe, expect, it } from "vitest";
import { createFigureLibrary, formatSpec, LIMITS, normalise, renderFigure } from "./index.ts";

const grid = (cols: number, rows: number) => "illustration\n" +
  Array.from({ length: cols*rows }, (_,i) =>
    `ellipse metal [${5+i%cols*10},${10+Math.floor(i/cols)*10},2] id=p${String(i).padStart(2,"0")}`).join("\n");
const simple = 'flow\nnode a Start\nnode b End\nedge a b';
const engine = 'illustration "Arm"\nrect wood [10,10,10,5] id=beam\nmotion {"period":2,"parts":{"beam":{"turn":"10*sin(2*pi*t)"}}}';

describe("tile", () => {
  it("writes identical independent items in row order, even on the limit", () => {
    for (const [cols, rows] of [[10,8],[1,8],[8,1],[6,6]] as const) {
      const source = grid(cols, rows);
      const compact = formatSpec(source);
      expect(compact.ok).toBe(true);
      if (!compact.ok) continue;
      expect(compact.text).toContain(`tile ${cols} ${rows}`);
      if (cols*rows >= 36) expect(compact.text.length*10).toBeLessThan(source.length);
      expect(normalise(compact.text)).toEqual(normalise(source));
      const options = { id: "compare" };
      const full = renderFigure(source, options);
      expect(full.ok).toBe(true);
      expect(renderFigure(compact.text, options)).toEqual(full);
    }
  });

  it("translates on the integer grid and keeps references and partial rows", () => {
    const source = 'illustration\ngrid 1000\ntile 3 2 -20 30 rect wood [150,40,10,20] id=b07\nstep Move focus=["b12"]';
    const n = normalise(source);
    expect(n.ok && n.spec.parts).toMatchObject([
      {id:"b07", rect:[15,4,1,2]}, {id:"b08"}, {id:"b09"}, {id:"b10"}, {id:"b11"}, {id:"b12",rect:[11,7,1,2]},
    ]);
    const partial = grid(4,4).replace("id=p10","id=other");
    const out = formatSpec(partial);
    expect(out.ok && normalise(out.text)).toEqual(normalise(partial));
    const missing = renderFigure(source.replace("b12", "missing"));
    expect(missing.ok && missing.warnings.join(" ")).toContain("missing");
  });

  it("refuses nested or excessive expansion, unsafe ids, missing shapes and inherited keys", () => {
    for (const row of [
      "81 1 1 0 rect green [0,0,2,3]", "9 9 1 1 ellipse red [1,1,2]", "0 1 1 0 ellipse blue [1,1,2]",
      "-1 -1 1 0 ellipse blue [1,1,2]", "2 1 1e999 0 rect wood [0,0,2,2]", "1 1 1 1 constructor",
      "2 1 1 0 tile 1 2 3 4 rect red [1,1,1,1]", "3 1 5 0 ellipse red [1,1,1] id=a",
      "2 1 1 0 rect red [0,0,1,1] repeat={}", "1 2 1 1 ellipse red [0,0,2] __proto__=x",
      '80 1 1 0 ellipse red [1,1,2] label="' + "a".repeat(3000) + '"',
    ]) expect(normalise("illustration\ntile " + row).ok, row.slice(0,80)).toBe(false);
    expect(normalise(grid(10,8) + "\ntile 1 1 1 1 ellipse blue [1,1,2]").ok).toBe(false);
    const result = renderFigure('illustration\ntile 2 1 30 0 ellipse blue [10,20,5] label="<script>do()</script>"');
    expect(result.ok && !result.svg.includes("<script>")).toBe(true);
  });
});

describe("named FigureScript libraries", () => {
  const library = createFigureLibrary({ sample: simple, arm: engine });
  it("writes minimal changes and restores full text or JSON, including playback", () => {
    const variant = engine.replace('"period":2','"period":4');
    const output = library.formatSpec(variant);
    expect(output.ok && output.text).toBe("use arm\nmotion.period 4");
    if (!output.ok) return;
    expect(library.formatSpec(output.text, "full")).toEqual(formatSpec(variant));
    expect(library.formatSpec(output.text, "json")).toEqual(formatSpec(variant, "json"));
    expect(library.renderFigure(output.text,{id:"same"})).toEqual(renderFigure(variant,{id:"same"}));
    expect(library.formatSpec(variant.replace("Arm", "My arm")).ok).toBe(true);
    expect(library.renderFigure(simple)).toEqual(renderFigure(simple));
    expect(library.formatSpec("molecule\nsmiles O")).toEqual(formatSpec("molecule\nsmiles O"));
  });

  it("preserves JSON repair and the full input budget for large numeric tables", () => {
    const prose = 'use this: {"type":"flow","nodes":[{"id":"a"}]}';
    for (const text of [prose, prose.replace(": ", ":\n"), prose.replace(": ", " figure\n```json\n") + "\n```"]) {
      expect(library.renderFigure(text)).toEqual(renderFigure(text));
    }
    const part = { poly: Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]), material: "water" };
    const panels = Array.from({ length: 6 }, (_, i) => ({ title: "Panel " + i, parts: Array(50).fill(part) }));
    const input = JSON.stringify({ type: "illustration", panels });
    const large = createFigureLibrary({ large: input });
    expect(large.formatSpec("use large","full")).toEqual(formatSpec(input));
  });

  it("allows the id version inside step maps", () => {
    const source = 'illustration\nrect metal [1,2,3,4] id=version\nstep "Turn" turn={"version":45}';
    const variant = createFigureLibrary({ test:source });
    expect(variant.renderFigure("use test").ok).toBe(true);
    expect(variant.formatSpec("use test","full")).toEqual(formatSpec(source));
  });

  it("safely edits one value and isolates each call, library and supplied definition", () => {
    const input = {type:"flow", nodes:[{id:"a",label:"Original"}]};
    const other = createFigureLibrary({ sample:input });
    input.nodes[0]!.label = "Changed";
    const edited = library.renderFigure('use sample\nnodes.0.label "<script>do()</script>"');
    expect(edited.ok && !edited.svg.includes("<script>")).toBe(true);
    expect(library.formatSpec("use sample","full")).toEqual(formatSpec(simple));
    expect(other.formatSpec("use sample","full")).toEqual(formatSpec("flow\nnode a Original"));
    const missing = library.renderFigure("use sample\nedges.0.to missing");
    expect(missing.ok && missing.warnings.join(" ")).toContain("missing");
  });

  it("bounds changes and refuses invalid paths, prototype properties and overlapping writes", () => {
    expect(library.renderFigure("use sample".padEnd(LIMITS.input)).ok).toBe(true);
    expect(library.renderFigure("use sample".padEnd(LIMITS.input+1)).ok).toBe(false);
    for (const name of ["constructor", "toString", "__proto__", "missing","../arm"]) {
      expect(library.renderFigure("use "+name).ok).toBe(false);
    }
    for (const edit of [
      "version 2","type state", "constructor.name x","__proto__.test y","nodes.length 3","nodes.8.id x",
      "nodes.0.id.a x","nodes.0.label x\nnodes.0.label y","nodes.0 {}\nnodes.0.id x","nodes.0.id x\nnodes.0 {}",
      "nodes.toString x","nodes.0.label two words","nodes.0.label 1e999",
      'nodes [{"id":"a","label":1e999}]',"nodes " + "[".repeat(65) + "]".repeat(65),
    ]) expect(library.renderFigure("use sample\n"+edit).ok,edit).toBe(false);
    expect(Object.hasOwn(Object.prototype,"test")).toBe(false);
    expect(() => createFigureLibrary({ bad: "use arm" })).toThrow();
    expect(() => createFigureLibrary({ constructor: simple })).toThrow();
  });
});
