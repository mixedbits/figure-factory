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
