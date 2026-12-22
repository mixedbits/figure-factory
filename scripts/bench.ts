/**
 * Times every example (`node scripts/bench.ts [rounds]`), and the illustrations that move over time
 * (`examples/loops`): reading the spec, laying it out and writing its SVG (with its loop), all in one call, as a
 * host would make it. Prints each example's median time, the size of its SVG, and how many notes
 * it comes back with. Not shipped.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createFigures } from "../dist/src/index.js";
import { chess } from "../packages/chess/dist/index.js";
import { renderFigure as renderCore } from "../src/index.ts";

// An add-on draws with the built engine: the copy its own imports find.
const withChess = createFigures({ kinds: [chess] });

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

const examples = new URL("../examples/", import.meta.url).pathname;
const rounds = Number(process.argv[2] ?? 300);
console.log("example".padEnd(24), "median ms".padStart(10), "bytes".padStart(8), "elements".padStart(9), "notes".padStart(6));
const files = ["", "loops/"].flatMap((folder) => readdirSync(examples + folder).sort().map((name) => folder + name)).filter((file) => file.endsWith(".json"));
const specs = files.map((file): [string, string] => [file, readFileSync(examples + file, "utf8")]);
specs.push(["chess-full-board", 'chess "Full board"\narrow "g1>f3"\nmark "e4 d4"']);
specs.push(["chess-opening", 'chess "The Ruy Lopez"\nmoves "e4 e5 Nf3 Nc6 Bb5"']);
for (const [file, text] of specs) {
  const renderFigure = file.startsWith("chess") ? withChess.renderFigure : renderCore;
  // Warm up first, so the numbers are the steady state and not the first compile.
  for (let k = 0; k < 60; k++) renderFigure(text);
  const times: number[] = [];
  let svg = "";
  let notes = 0;
  for (let k = 0; k < rounds; k++) {
    const started = performance.now();
    const result = renderFigure(text);
    times.push(performance.now() - started);
    if (result.ok) {
      svg = result.svg;
      notes = result.notes.length;
    }
  }
  const elements = (svg.match(/<[a-zA-Z]/g) ?? []).length;
  console.log(
    file.replace(".json", "").padEnd(24),
    median(times).toFixed(3).padStart(10),
    String(svg.length).padStart(8),
    String(elements).padStart(9),
    String(notes).padStart(6),
  );
}
