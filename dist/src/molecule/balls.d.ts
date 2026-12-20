import { type Rendered } from "../diagram.ts";
import type { Report } from "../report.ts";
import { type Theme } from "../theme.ts";
import type { Model3 } from "./geometry.ts";
import type { MoleculeSpec } from "./types.ts";
/**
 * A molecule's ball-and-stick model: a ball for every atom, sized by its element and in the colours chemists use
 * (hydrogen white, carbon dark grey, oxygen red, nitrogen blue), sticks for bonds (two or three thin ones for a double
 * or triple bond), each stick half the colour of the atom it leaves. Lit from the upper left as the 3D scenes are,
 * and what is further away fades a little toward the page, so depth reads. Painted far to near. It turns as a
 * `solid` turns: the player asks for it again from each new side, at the same size.
 */
/** Where the model is first seen from, in degrees round and up: a little off square, so it reads as 3D. */
export declare const MOLECULE_CAMERA: {
    readonly azimuth: 22;
    readonly elevation: 16;
};
/**
 * Where a model is first seen from: the usual camera, turned to where its balls cover each other least and no bond
 * points at the eye. Worked out once for each model.
 */
export declare function cameraFor(model: Model3): {
    azimuth: number;
    elevation: number;
};
/**
 * Draws a molecule's 3D model. With `turn`, from where it has been turned to; the figure is the same size from
 * every side, since it is sized to the ball the model turns inside.
 */
export declare function renderBalls(spec: MoleculeSpec, theme: Theme, id: string, maxWidth: number, report: Report, turn?: {
    azimuth: number;
    elevation: number;
}): Rendered;
