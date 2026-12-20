import { AXES, VECTOR_DIRECTIONS } from "../format.ts";
import { type Bag } from "../read.ts";
import { type Report } from "../report.ts";
import type { Scene3 } from "./types.ts";
import { type Frame, type Vec3 } from "./vec.ts";
export declare const AXIS_FRAMES: Readonly<Record<(typeof AXES)[number], Frame>>;
/** Where each direction a vector may name points; the three that follow the solid it starts on are worked out there. */
export declare const DIRECTION_VECTORS: Readonly<Record<(typeof VECTOR_DIRECTIONS)[number], Vec3 | undefined>>;
export declare function readSolidScene(raw: Bag, out: Report): Scene3 | undefined;
