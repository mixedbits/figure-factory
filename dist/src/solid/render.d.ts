import { type Report } from "../report.ts";
import { type Theme } from "../theme.ts";
import type { Kept } from "./labels.ts";
import { type Scene3, type ViewName } from "./types.ts";
import { type Camera } from "./vec.ts";
export type SolidFigure = {
    svg: string;
    width: number;
    height: number;
};
/**
 * Where the camera stands when whoever is looking has turned the scene, in degrees; and, while they are still turning
 * it, where its labels were in the frame before.
 */
export type Turn = {
    azimuth: number;
    elevation: number;
    kept?: Kept;
};
export declare function cameraOf(view: ViewName): Camera;
/**
 * Draws a 3D scene that has been read from its spec. With `turn`, it is drawn from where it has been turned
 * to, at a size that does not change as it turns.
 */
export declare function renderSolid(scene: Scene3, theme: Theme, id: string, maxWidth: number, report: Report, turn?: Turn): SolidFigure;
