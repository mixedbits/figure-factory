import { describe, expect, it } from "vitest";
import { ROLES } from "./diagram.ts";
import { LIGHT, renderFigure } from "./index.ts";
import { Report } from "./report.ts";
import { readSolidScene } from "./solid/validate.ts";

/** The colours of a figure that names none: different things apart, things that belong together alike, no red and blue pair. */

function svgOf(spec: unknown): string {
  const result = renderFigure(spec, { id: "f" });
  if (!result.ok) throw new Error(result.errors.join("; "));
  return result.svg;
}

function materialsOf(spec: Record<string, unknown>): string[] {
  return readSolidScene(spec, new Report())!.solids.map((solid) => solid.material);
}

describe("colours nothing names", () => {
  it("give no role red or blue", () => {
    for (const [kind, role] of Object.entries(ROLES)) expect(["rose", "blue"], kind).not.toContain(role.hue);
  });

  it("give states one calm accent, or their group's hue", () => {
    const plain = svgOf({ type: "state", nodes: [{ id: "a" }, { id: "b" }], edges: [{ from: "a", to: "b" }] });
    expect(plain).toContain(LIGHT.hues.teal.tint);
    expect(plain).not.toContain(LIGHT.hues.blue.tint);
    const grouped = svgOf({
      type: "state",
      groups: [{ id: "g", label: "On" }, { id: "h", label: "Off" }],
      nodes: [{ id: "a", group: "g" }, { id: "b", group: "g" }, { id: "c", group: "h" }],
      edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }],
    });
    expect(grouped).toContain(LIGHT.hues.amber.tint);
    expect(grouped).toContain(LIGHT.hues.violet.tint);
    const named = svgOf({ type: "state", nodes: [{ id: "a", color: "blue" }] });
    expect(named).toContain(LIGHT.hues.blue.tint);
  });

  it("give solids of different shapes different materials, and solids of one shape one", () => {
    expect(materialsOf({ solids: [{ id: "a", box: [1, 1, 1] }, { sphere: 0.5, on: "a" }, { cone: [0.5, 1], beside: "a" }] })).toEqual(["sky", "yellow", "teal"]);
    expect(materialsOf({ solids: [{ id: "a", sphere: 0.5 }, { sphere: 0.3, beside: "a" }, { box: [1, 1, 1], beside: "a" }] })).toEqual(["sky", "sky", "yellow"]);
  });

  it("skip a material another solid names, keep what is named, and count only solids drawn", () => {
    expect(materialsOf({ solids: [{ id: "a", box: [1, 1, 1] }, { sphere: 0.5, on: "a", material: "sky" }] })).toEqual(["yellow", "sky"]);
    expect(materialsOf({ solids: [{ box: [-1, 1, 1] }, { sphere: 0.5 }] })).toEqual(["sky"]);
  });
});
