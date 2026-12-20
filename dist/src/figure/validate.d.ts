/**
 * Reads an illustration's spec (`"type": "figure"`) into the typed model. Everything is checked here, once: numbers
 * are finite and in range, names come from the closed lists, counts are under the limits, and text is cleaned. The
 * renderer trusts the model it is given.
 *
 * Like the rest of the reader it is lenient: a key it does not know is ignored, a part it cannot read is left out, a
 * material or colour outside the lists is replaced by the default, a reference to nothing is dropped. Each of these
 * is a warning; the figure is drawn from what is left.
 */
import { LINK_SIDES } from "../format.ts";
import { type Bag } from "../read.ts";
import { Report } from "../report.ts";
import type { Pt } from "../svg.ts";
import type { Figure } from "./types.ts";
type LinkSide = (typeof LINK_SIDES)[number];
/**
 * What a link's end names. The whole text is an id where a part has it; otherwise `"block.left"` is the middle of
 * the left side of the part "block".
 */
export declare function readLinkTarget(text: string, parts: ReadonlySet<string>): {
    id: string;
    side?: LinkSide;
};
/** Where on a part's box a link's end sits. */
export declare function linkSpot(box: {
    x: number;
    y: number;
    w: number;
    h: number;
}, side: LinkSide | undefined): Pt;
/** Reads the value of an illustration's spec, already known to be an object. */
export declare function readIllustration(raw: Bag, out: Report): Figure | undefined;
export {};
