import { type Bag } from "../read.ts";
import { Report } from "../report.ts";
import type { Figure } from "./types.ts";
/** Reads the value of an illustration's spec, already known to be an object. */
export declare function readIllustration(raw: Bag, out: Report): Figure | undefined;
