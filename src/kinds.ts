import { drawingProblem } from "./drawn.ts";
import { ALL_TYPES, KNOWN_ADD_ONS, TYPE_ALIASES } from "./format.ts";
import type { FigureKind, KindData, KindDrawing, KindMoves, KindSetting, KindSteps } from "./kind.ts";
import { LIMITS } from "./limits.ts";
import type { Plan, PlanStep } from "./motion/plan.ts";
import { textOf } from "./read.ts";
import { FIGURE_SCHEMA, schemaWith } from "./schema.ts";
import { KEYWORDS } from "./schema-check.ts";
import type { Schema } from "./schema.ts";

/**
 * The kinds from add-ons one engine knows beside the core's own. They are handed to `createFigures`, checked once,
 * and passed along with each spec it reads: nothing is registered for anyone else. The reader, the writer, the
 * schema and the help ask here for a kind they don't have themselves; the core alone asks `NO_KINDS`.
 */

/** A row of FigureScript: the list it adds to, and the fields that may stand without a name. */
export type Row = readonly [list: string, ...fields: string[]];

export interface AddedKind {
  kind: FigureKind;
  rows: ReadonlyMap<string, Row>;
  /** For each list, the word of the row that writes it. */
  commands: ReadonlyMap<string, string>;
}

/** An add-on that can't be used as it is: a mistake in its code, not in a spec. */
export class KindFailure extends Error {}

const EVERY_FIGURE = ["version", "type", "title", "subtitle", "caption"];
/** What a spec's first word may be that is no kind. */
const TAKEN = ["use", "chart", "steps", "motion", "figurescript"];
const FIELD = /^[A-Za-z][A-Za-z0-9_]*$/;
/** The keys a still finds again (`applyStates`), without the `~` the engine puts in its own. */
const KEY = /^[a-z][a-z0-9]{0,31}$/;
/** The most steps an add-on's figure is played in, which is the most the player plays, and the most beats of one. */
const MOST_STEPS = 40;
const MOST_BEATS = 80;

function isField(name: unknown): name is string {
  return typeof name === "string" && FIELD.test(name) && !Object.hasOwn(Object.prototype, name);
}

/** What is wrong with an add-on's schemas: a word the engine's checker would pass over, or a reference to nothing. */
function schemaProblem(schemas: Readonly<Record<string, unknown>>, definitions: object): string | undefined {
  const waiting: unknown[] = Object.values(schemas);
  while (waiting.length > 0) {
    const schema = waiting.pop();
    if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
      if (typeof schema === "boolean") continue;
      return "one of its schemas is not an object";
    }
    for (const [word, value] of Object.entries(schema)) {
      if (!KEYWORDS.includes(word)) return `its schema says "${word.slice(0, 40)}", which the engine doesn't check`;
      if (word === "$ref" && !(typeof value === "string" && value.startsWith("#/$defs/") && Object.hasOwn(definitions, value.slice(8)))) return `its schema refers to ${String(value).slice(0, 60)}, which is no definition`;
      if (word === "items" || word === "additionalProperties") waiting.push(value);
      if (word === "oneOf" || word === "prefixItems") waiting.push(...(value as unknown[]));
      if (word === "properties") {
        const bad = Object.keys(value as object).find((name): boolean => !isField(name));
        if (bad !== undefined) return `"${bad.slice(0, 40)}" can't be a key: FigureScript has no way to write it`;
        waiting.push(...Object.values(value as object));
      }
    }
  }
  return undefined;
}

export class Kinds {
  private readonly added = new Map<string, AddedKind>();
  private readonly words = new Map<string, string>();
  /** The schema of a spec this engine reads. */
  readonly schema: Schema;

  constructor(kinds: readonly FigureKind[] = []) {
    for (const kind of kinds) this.add(kind);
    this.schema = kinds.length === 0 ? FIGURE_SCHEMA : schemaWith(kinds);
  }

  private add(kind: FigureKind): void {
    const { type, aliases = [], rows = {}, properties = {}, required = [] } = kind;
    const wrong = (what: string): never => {
      throw new Error(`figure kind "${String(type).slice(0, 40)}": ${what}`);
    };
    if (typeof type !== "string" || !/^[a-z]{2,24}$/.test(type)) wrong("its type must be 2 to 24 lower-case letters");
    for (const word of [type, ...aliases]) {
      if (typeof word !== "string" || !/^[a-z0-9]{2,40}$/.test(word)) wrong("an alias must be lower-case letters and digits");
      const taken = (ALL_TYPES as readonly string[]).includes(word) || TYPE_ALIASES[word] !== undefined || TAKEN.includes(word) || Object.hasOwn(Object.prototype, word);
      if (taken || this.words.has(word)) wrong(`"${word}" is another kind's name already`);
      this.words.set(word, type);
    }
    if (typeof kind.help !== "string" || !kind.help.startsWith("## ")) wrong("its help must start with a ## heading");
    if (typeof kind.read !== "function" || typeof kind.draw !== "function") wrong("it needs a read and a draw");
    for (const name of Object.keys(properties)) {
      if (!isField(name) || EVERY_FIGURE.includes(name.toLowerCase())) wrong(`"${name.slice(0, 40)}" can't be a key of its own`);
    }
    for (const name of required) if (!Object.hasOwn(properties, name)) wrong(`it requires "${name}", which is not one of its keys`);
    const problem = schemaProblem({ ...properties }, { ...(FIGURE_SCHEMA["$defs"] as object), ...kind.definitions }) ?? schemaProblem({ ...kind.definitions }, { ...(FIGURE_SCHEMA["$defs"] as object), ...kind.definitions });
    if (problem !== undefined) wrong(problem);
    const table = new Map<string, Row>();
    const commands = new Map<string, string>();
    for (const [word, row] of Object.entries(rows)) {
      // A row's word that is also a key would leave a line with two readings.
      if (!isField(word) || EVERY_FIGURE.includes(word) || Object.hasOwn(properties, word)) wrong(`"${word.slice(0, 40)}" can't be a row`);
      const [list, ...fields] = row;
      if (!Object.hasOwn(properties, list)) wrong(`its row "${word}" adds to "${list}", which is not one of its keys`);
      if (!fields.every(isField) || new Set(fields).size !== fields.length) wrong(`its row "${word}" has a field that can't be one`);
      table.set(word, row);
      if (!commands.has(list)) commands.set(list, word);
    }
    this.added.set(type, { kind, rows: table, commands });
  }

  get types(): string[] {
    return [...this.added.keys()];
  }

  get(type: string): AddedKind | undefined {
    return this.added.get(type);
  }

  /** The kind a word names, by its type or an alias. */
  named(word: string): string | undefined {
    return this.words.get(word);
  }

  /** What to say of a spec whose type is an add-on's that is not here, if it is a known one. */
  missing(type: string): string | undefined {
    const name = KNOWN_ADD_ONS[type];
    if (name === undefined || this.words.has(type)) return undefined;
    return `"${type}" is drawn by an add-on, ${name}, which this engine doesn't have`;
  }
}

export const NO_KINDS = new Kinds();

/** Runs an add-on's own code: what it throws refuses the figure, and says which kind it was. */
export function asked<T>(kind: FigureKind, what: string, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof KindFailure) throw error;
    throw new KindFailure(`${kind.type}: the add-on failed to ${what} this figure`);
  }
}

/** The steps an add-on gives, as the engine plans them. */
export function planOf(kind: FigureKind, given: KindSteps): Plan {
  const wrong = (what: string): never => {
    throw new KindFailure(`${kind.type}: the add-on's steps ${what}`);
  };
  const keys = (list: readonly string[] | undefined): string[] => {
    const all = [...new Set(list ?? [])];
    for (const key of all) if (typeof key !== "string" || !KEY.test(key)) wrong("name a key that is not lower-case letters and digits");
    return all;
  };
  if (given.steps.length > MOST_STEPS) wrong(`are ${given.steps.length}; the most is ${MOST_STEPS}`);
  const posesOf = (moves: KindMoves | undefined): PlanStep["pose"] => {
    const pose: PlanStep["pose"] = new Map();
    for (const [key, way] of Object.entries(moves ?? {})) {
      keys([key]);
      if (way.length === 0 || way.length > LIMITS.movePoints || !way.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))) wrong("move something along what is no way");
      pose.set(key, { way: way.map(({ x, y }) => ({ x, y })), rot: 0, scale: 1 });
    }
    return pose;
  };
  const steps = given.steps.map((step): PlanStep => {
    const beats = (step.beats ?? []).map((beat) => ({ pose: posesOf(beat.move), hide: keys(beat.hide), show: keys(beat.show) }));
    if (beats.length > MOST_BEATS) wrong(`have ${beats.length} beats in one; the most is ${MOST_BEATS}`);
    return { caption: textOf(step.caption, LIMITS.caption), show: keys(step.show), hide: keys(step.hide), focus: keys(step.focus), run: [], pose: posesOf(step.move), swap: [], ...(beats.length > 0 ? { beats } : {}) };
  });
  return { steps, hidden: new Set(keys(given.hidden)), draw: new Set(keys(given.draw)), pulse: new Set(), ring: new Set(), solid: false };
}

/** What a figure larger than any may be is refused with. */
export function tooLarge(size: number, most: number): string {
  return `figure: would be ${(size / 1_000_000).toFixed(1)} MB of SVG; the most is ${most / 1_000_000} MB: use fewer or simpler parts`;
}

/** Whether a plan's steps name anything the drawing should have marked. */
export function namesSomething(plan: Plan): boolean {
  return plan.hidden.size > 0 || plan.steps.some(({ show, hide, focus, pose, beats = [] }) => show.length + hide.length + focus.length + pose.size > 0 || beats.some((beat) => beat.pose.size + beat.hide.length + beat.show.length > 0));
}

/** An add-on's drawing, held to what the engine itself writes. `most` is the most characters a figure may be. */
export function drawAdded(kind: FigureKind, data: KindData, setting: KindSetting, most: number): KindDrawing {
  return asked(kind, "draw", () => {
    const drawn = kind.draw(data, setting);
    if (setting.report.failed) throw new KindFailure(setting.report.errors[0]!);
    if (typeof drawn.svg === "string" && drawn.svg.length > most) throw new KindFailure(tooLarge(drawn.svg.length, most));
    const problem = drawingProblem(drawn.svg, drawn.width, drawn.height, setting.id);
    if (problem !== undefined) throw new KindFailure(`${kind.type}: the add-on's drawing can't be shown: ${problem}`);
    if (drawn.unit !== undefined && !(drawn.unit > 0 && Number.isFinite(drawn.unit))) throw new KindFailure(`${kind.type}: the add-on's unit is not a size`);
    return drawn;
  });
}
