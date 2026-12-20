/**
 * The net of a solid: its faces laid flat as they would be cut from card, joined along the edges they fold on.
 * Fold lines are dashed, the cut outline is firm.
 */
import type { Tones } from "../figure/materials.ts";
import { type Box } from "../svg.ts";
import type { NetSource } from "./types.ts";
/** The size of a net in its own units. */
export declare function netBox(source: NetSource): Box;
/** The net drawn `scale` pixels to the unit with the top-left of its box at `(x, y)`. */
export declare function drawNet(source: NetSource, tones: Tones, scale: number, x: number, y: number): string;
