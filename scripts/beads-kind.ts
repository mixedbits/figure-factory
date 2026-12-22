import { type Bag, Entry, type FigureKind, figureFormat, heading, isBag, type KindData, type KindDrawing, type KindSetting, type KindStep, LIMITS, listOf, mark, markLine, n, objectFormat, openFigure, type Report, SPACE, textAt, titlesOf } from "../src/kind.ts";

/**
 * A small kind for the tests, as an add-on would write it: beads on a wire, that slide along it a step at a time.
 */
export interface Beads extends KindData {
  beads: { id: string; at: number }[];
  slides: { caption: string; bead: string; to: number }[];
  wire: boolean;
}

const TOP = figureFormat(["beads", "slides", "wire"], { items: "beads" });
const BEAD = objectFormat(["id", "at", "color"]);
const SLIDE = objectFormat(["caption", "bead", "to"]);
const CELL = 40;

export function readBeads(bag: Bag, out: Report): Beads | undefined {
  const top = new Entry(bag, TOP, "spec", out);
  const beads: Beads["beads"] = [];
  const writtenBeads: Bag[] = [];
  for (const [k, raw] of listOf(top.raw("beads")).entries()) {
    if (!isBag(raw)) continue;
    const entry = new Entry(raw, BEAD, `beads[${k}]`, out);
    const id = entry.text("id", LIMITS.label);
    const at = Number(entry.raw("at"));
    if (!Number.isFinite(at)) {
      out.leftOut(`beads[${k}].at`, "is not a number; left out");
      continue;
    }
    entry.put("at", at);
    beads.push({ id, at });
    if (entry.canon) writtenBeads.push(entry.canon);
  }
  if (beads.length === 0) {
    out.error("beads", "is needed: at least one bead");
    return undefined;
  }
  top.put("beads", writtenBeads);
  const slides: Beads["slides"] = [];
  const writtenSlides: Bag[] = [];
  for (const [k, raw] of listOf(top.raw("slides")).entries()) {
    if (!isBag(raw)) continue;
    const entry = new Entry(raw, SLIDE, `slides[${k}]`, out);
    const to = Number(entry.raw("to"));
    entry.put("to", to);
    slides.push({ caption: entry.text("caption", LIMITS.note), bead: entry.text("bead", LIMITS.label), to });
    if (entry.canon) writtenSlides.push(entry.canon);
  }
  if (slides.length > 0) top.put("slides", writtenSlides);
  const wire = top.raw("wire") !== false;
  if (!wire) top.put("wire", false);
  const data = { ...titlesOf(top), beads, slides, wire };
  out.spec = top.canon;
  return data;
}

export function drawBeads(data: Beads, { theme, id, maxWidth }: KindSetting): KindDrawing {
  const width = Math.min(maxWidth, 400);
  const head = heading(theme, data.title, data.subtitle, SPACE.margin, SPACE.margin, width - 2 * SPACE.margin);
  const y = SPACE.margin + head.height + 30;
  const height = Math.ceil(y + 40);
  let body = `<defs><g id="${id}-bead"><circle cx="0" cy="0" r="12"/></g></defs>${head.svg}`;
  if (data.wire) body += markLine("wire", `<path d="M20 ${n(y)}H${n(width - 20)}" stroke="${theme.textMuted}"/>`, { d: `M20 ${n(y)}H${n(width - 20)}`, length: width - 40, cover: 6, box: { x: 20, y, w: width - 40, h: 0 } });
  data.beads.forEach((bead, k) => {
    const x = 40 + bead.at * CELL;
    body += mark(`b${k}`, `<use href="#${id}-bead" fill="${theme.hues.blue.solid}" transform="translate(${n(x)} ${n(y)})"/>${textAt(x, y + 24, bead.id, { size: 12, fill: theme.text, anchor: "middle" })}`, { origin: { x, y } });
  });
  return { svg: `${openFigure(theme, { id, width, height, dots: false, cards: false, label: data.title || "beads" })}${body}</svg>`, width, height, unit: CELL };
}

export const beads: FigureKind<Beads> = {
  type: "beads",
  aliases: ["abacus"],
  // `node` and `drive` are rows of the core's; here they are this kind's own.
  rows: { node: ["beads", "id", "at"], drive: ["slides", "caption", "bead", "to"] },
  properties: {
    beads: { type: "array", minItems: 1, maxItems: 20, items: { $ref: "#/$defs/bead" } },
    slides: { type: "array", maxItems: 20, items: { type: "object", properties: { caption: { type: "string" }, bead: { type: "string" }, to: { type: "number" } }, required: ["bead", "to"], additionalProperties: false } },
    wire: { type: "boolean" },
  },
  required: ["beads"],
  definitions: { bead: { type: "object", properties: { id: { type: "string" }, at: { type: "number" }, color: { type: "string" } }, required: ["at"], additionalProperties: false } },
  help: "## `beads`\n\nBeads on a wire: `node <id> <at>`, then `drive <caption> <bead> <to>` to slide one.",
  read: readBeads,
  steps(data) {
    return {
      draw: ["wire"],
      steps: data.slides.map(({ caption, bead, to }): KindStep => {
        const k = data.beads.findIndex((each) => each.id === bead);
        return { caption, move: { [`b${k}`]: [{ x: to - data.beads[k]!.at, y: 0 }] }, focus: [`b${k}`] };
      }),
    };
  },
  draw: drawBeads,
};

export const BEADS_SCRIPT = 'beads "Two beads"\nnode a 1\nnode b 3\ndrive "Slide b" b 5\ndrive "Slide a" a 2';
