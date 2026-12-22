/**
 * What an add-on is written against (`figurefactory/kind`): the shape of a kind of figure, and the pieces of the
 * engine a kind reads and draws with. Nothing else of the engine is meant for one. `createFigures({ kinds })` gives
 * an engine that knows the kinds it is handed; see `docs/add-ons.md`.
 */
export { COLOR_ALIASES, COLORS } from "./format.js";
export { figureFormat, objectFormat } from "./format.js";
export { LIMITS } from "./limits.js";
export { isBag, listOf, numberOf, textOf, wordOf } from "./read.js";
export { clamped, Entry, nameIn, NO_ALIASES, readName, titlesOf } from "./reading.js";
export { quoted, shown } from "./report.js";
export { CAPTION_GAP } from "./diagram.js";
export { arrowHead, caption, heading, openFigure, textAt } from "./paint.js";
export { outlined, printing } from "./print.js";
export { esc, n, n1, roundedPath, roundedRect } from "./svg.js";
export { measure, wrap } from "./text.js";
export { HUE_OF, LEADING, READABLE, SPACE, TYPE } from "./theme.js";
export { mark, markLine } from "./motion/marks.js";
