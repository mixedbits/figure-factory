import { CHART_TYPES, GRAPH_TYPES } from "./format.ts";
import { FIGURES_HELP, FIGURES_HELP_FULL } from "./help.ts";
import { type Kinds, NO_KINDS } from "./kinds.ts";

/**
 * One kind's part of the help, for a host that gives a model the instructions a kind at a time (the MCP server's
 * `figure_help`, the command-line tool's `help <kind>`). `HELP.md` is split at its `##` headings: a heading names its
 * kinds in backticks, or, with none, by its first word (`## Steps (any type)` is `steps`). Each kind's help is the
 * opening lines every figure needs, its section, and the list of kinds. A section may say more here than in the whole
 * help: what follows `<!-- more -->` in it is given only with that kind's help.
 */

interface Section {
  kinds: string[];
  text: string;
}

function sectionsOf(help: string): { opening: string; sections: Section[] } {
  const [opening, ...rest] = help.split(/\n(?=## )/);
  const sections = rest.map((text) => {
    const heading = text.slice(0, text.indexOf("\n"));
    const named = [...heading.matchAll(/`([a-z]+)`/g)].map((match) => match[1]!);
    const kinds = named.length > 0 ? named : [heading.slice(3).split(/\W/)[0]!.toLowerCase()];
    return { kinds, text: text.trim() };
  });
  return { opening: opening!.trim(), sections };
}

const { opening, sections } = sectionsOf(FIGURES_HELP_FULL);

/** Every kind `helpFor` has instructions for, in the order of `HELP.md`. */
export const HELP_KINDS: readonly string[] = sections.flatMap((section) => section.kinds);

/**
 * The kinds the engine lays out: the writer says what is there, never where, and the engine's notes say what it could
 * not place or fit. So a drawing without notes seldom needs a second look. Not `plot`, whose `range` can crop a curve.
 */
export const LAID_OUT_KINDS: readonly string[] = [...GRAPH_TYPES, "sequence", ...CHART_TYPES.filter((type) => type !== "plot")];

function listOf(kinds: Kinds): string {
  return `Kinds: ${[...HELP_KINDS, ...kinds.types].join(", ")}.`;
}

/**
 * The instructions for one kind (a type such as `flow` or `bar`, or `steps`): what every figure needs, that kind's
 * section of the help, and the list of kinds. For anything that is not a kind, only the list.
 */
export function helpFor(kind: unknown): string {
  return helpWith(kind, NO_KINDS);
}

export function helpWith(kind: unknown, kinds: Kinds): string {
  const name = typeof kind === "string" ? kind.trim().toLowerCase() : "";
  const list = listOf(kinds);
  const added = kinds.get(kinds.named(name) ?? "");
  if (added !== undefined) return `${opening}\n\n${added.kind.help.trim()}\n\n${list}`;
  const section = sections.find((each) => each.kinds.includes(name));
  if (section === undefined) return `No help for that kind. ${list}`;
  // Shared sections teach the same fields. Send just the requested example.
  const body = section.kinds.length === 1 ? section.text : section.text
    .replace(/```figurescript\n([a-z]+)[\s\S]*?\n```\n*/g, (block, type) => type === name ? block : "")
    .trim();
  return `${opening}\n\n${body}\n\n${list}`;
}

const brief = sectionsOf(FIGURES_HELP).sections;

/**
 * The instructions for some kinds at once, for a host that knows which its subject draws: the opening, each kind's
 * section as `FIGURES_HELP` has it, in its order, and the list of every kind. Unknown kinds are passed over; with none
 * left, only the list.
 */
export function helpForKinds(kinds: readonly string[]): string {
  const wanted = new Set(kinds.map((kind) => kind.trim().toLowerCase()));
  const chosen = brief.filter((section) => section.kinds.some((kind) => wanted.has(kind)));
  if (chosen.length === 0) return helpFor(undefined);
  return [opening, ...chosen.map((section) => section.text), listOf(NO_KINDS)].join("\n\n");
}
