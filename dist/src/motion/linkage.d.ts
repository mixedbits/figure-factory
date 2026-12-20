import type { BodyPose } from "../figure/scene.ts";
import type { Scene } from "../figure/types.ts";
import { type Report } from "../report.ts";
import type { Pt } from "../svg.ts";
import type { DrivenDraft } from "./drive.ts";
/**
 * Linkages: parts that follow others through rods. A part that `slide`s moves along a line, and one that `swing`s
 * turns about a point, each just so far that a rod (a `link`) fastened to it keeps the length it is drawn with while
 * its other end is carried by a part already posed: a crank's pin, or another solved part. Each is solved frame by
 * frame in closed form (a line or a circle met by a circle), taking at each frame the answer nearest the one
 * before, so a piston does not jump to the other side of its crank.
 */
/** A part to solve: what the spec says of it, its body's key, and the point it slides along or swings about. */
export interface Joint {
    draft: DrivenDraft;
    key: string;
    /** Its body's middle, which its poses are about. */
    middle: Pt;
    /** The point it swings about; nothing when it slides. */
    pivot?: Pt;
}
/** Where `point`, on a body whose middle is `middle`, is in `pose`. */
export declare function posedPoint(point: Pt, middle: Pt, pose: BodyPose): Pt;
/**
 * Solves every joint, each from a rod whose other end is carried by a body already posed (or by nothing that
 * moves), adding its poses to `poses`. A joint whose rods all lead to joints not yet solved waits for them; one
 * left waiting, or with no rod, stays where it is drawn, with a word.
 */
export declare function solveLinkages(joints: readonly Joint[], scene: Scene, middles: readonly Pt[], poses: Map<string, BodyPose[]>, frames: number, out: Report): void;
