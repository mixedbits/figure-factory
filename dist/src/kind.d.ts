import type { Bag } from "./read.ts";
import type { Report } from "./report.ts";
import type { Schema } from "./schema.ts";
import type { Box, Pt } from "./svg.ts";
import type { Theme } from "./theme.ts";
/**
 * What an add-on is written against (`figurefactory/kind`): the shape of a kind of figure, and the pieces of the
 * engine a kind reads and draws with. Nothing else of the engine is meant for one. `createFigures({ kinds })` gives
 * an engine that knows the kinds it is handed; see `docs/add-ons.md`.
 */
export { COLOR_ALIASES, COLORS } from "./format.ts";
export type { ObjectFormat } from "./format.ts";
export { figureFormat, objectFormat } from "./format.ts";
export { LIMITS } from "./limits.ts";
export { type Bag, isBag, listOf, numberOf, textOf, wordOf } from "./read.ts";
export { clamped, Entry, nameIn, NO_ALIASES, readName, titlesOf } from "./reading.ts";
export { quoted, type Report, shown } from "./report.ts";
export type { Schema } from "./schema.ts";
export { CAPTION_GAP } from "./diagram.ts";
export { arrowHead, caption, heading, openFigure, textAt } from "./paint.ts";
export { outlined, printing } from "./print.ts";
export { type Box, esc, n, n1, type Pt, roundedPath, roundedRect } from "./svg.ts";
export { measure, wrap } from "./text.ts";
export { HUE_OF, type HueName, LEADING, READABLE, SPACE, type Theme, TYPE } from "./theme.ts";
export { type LineMark, mark, markLine, type MarkOptions } from "./motion/marks.ts";
/** What a kind reads a spec into: plain data (it is copied, so an object of a class would lose its methods), with the texts every figure carries. */
export interface KindData {
    title: string;
    subtitle: string;
    caption: string;
}
/** A thing's way, by its key: offsets from where it was drawn, the points it passes through, the last where it stays. */
export type KindMoves = Readonly<Record<string, readonly Pt[]>>;
/** A part of a step that is played before the next one starts. What it hides and shows changes as its moves arrive. */
export interface KindBeat {
    move?: KindMoves;
    hide?: readonly string[];
    show?: readonly string[];
}
/**
 * One step: what changes in it, by the keys the drawing gives to `mark` and `markLine`. A key is lower-case letters
 * and digits. First goes what the step hides, then its beats are played in turn, then comes what it shows.
 */
export interface KindStep {
    caption: string;
    beats?: readonly KindBeat[];
    show?: readonly string[];
    hide?: readonly string[];
    /** What stays lit while everything else dims. A key that starts with `g` is never dimmed. */
    focus?: readonly string[];
    move?: KindMoves;
}
export interface KindSteps {
    /** What is not there before the first step. */
    hidden?: readonly string[];
    /** Lines that are drawn in when they are shown: each marked with `markLine`. */
    draw?: readonly string[];
    steps: readonly KindStep[];
}
export interface KindSetting {
    theme: Theme;
    /** Every id in the SVG is this, or starts with it and a `-`. */
    id: string;
    maxWidth: number;
    report: Report;
    /** How many steps have been played in the picture this is for: what its label in words should say. The drawing itself is as before the first. */
    played: number;
}
export interface KindDrawing {
    /** One SVG, begun by `openFigure`, of the elements and attributes in `WRITTEN_SVG`. */
    svg: string;
    width: number;
    height: number;
    /** Pixels to one unit of a step's `move`; 1 without it. */
    unit?: number;
    /** Where things are in the drawing, by a name of the add-on's, for a host that puts controls of its own over them. */
    places?: Readonly<Record<string, Box>>;
}
/** A kind of figure from outside the core. */
export interface FigureKind<Data extends KindData = KindData> {
    /** The word a spec starts with: lower-case letters. */
    type: string;
    /** Other words read as it: lower-case letters and digits. */
    aliases?: readonly string[];
    /**
     * The rows of its FigureScript: a word, the list it adds to, and the fields that may be written without a name.
     * They are only its own, so a word may mean something else in another kind.
     */
    rows?: Readonly<Record<string, readonly [list: string, ...fields: string[]]>>;
    /** The JSON Schema of each key it has beside `version`, `type`, `title`, `subtitle` and `caption`. */
    properties: Readonly<Record<string, Schema>>;
    required?: readonly string[];
    /** What `properties` refers to as `#/$defs/<name>`, beside the engine's own definitions. */
    definitions?: Readonly<Record<string, Schema>>;
    /** Its section of the help: Markdown that starts with a `##` heading. */
    help: string;
    /**
     * Reads a spec into what `draw` draws, and sets `out.spec` to the `canon` of the entry it read. Nothing, with an
     * error in `out`, refuses the spec.
     */
    read(bag: Bag, out: Report): Data | undefined;
    /** What happens in its steps; nothing for a figure that has none. */
    steps?(data: Data): KindSteps | undefined;
    draw(data: Data, setting: KindSetting): KindDrawing;
}
