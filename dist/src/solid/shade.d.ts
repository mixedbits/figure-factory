import type { Tones } from "../figure/materials.ts";
import { type Camera, type Vec3 } from "./vec.ts";
export declare function lightOf(camera: Camera): Vec3;
/** Where on a ball's disc its highlight sits, as a part of its radius right and down from the centre. */
export declare const HIGHLIGHT: {
    x: number;
    y: number;
};
/** How brightly a surface with normal `normal` is lit, from 0 (turned away) to 1 (square to the light). */
export declare function brightness(normal: Vec3, light: Vec3): number;
/**
 * How brightly a curved surface is lit where its normal is `normal`: as a flat one, with a soft glint where it
 * mirrors the light to the eye and a little less light where it turns away toward its outline. That is what makes
 * a cylinder read as round instead of as a band of colour.
 */
export declare function roundBrightness(normal: Vec3, light: Vec3, toward: Vec3): number;
export declare function mixHex(a: string, b: string, t: number): string;
/** The colour of a material lit `level` brightly (0 to 1): its tones, deep to palest, blended between neighbours. */
export declare function litColour(tones: Tones, level: number): string;
/**
 * The gradient of a ball of radius `r` pixels about `(cx, cy)`: the same highlight, body and rim as the 2D
 * `sphere` shade, given in the page's own units so that the pieces of a cut ball share one continuous shading.
 */
export declare function ballGradient(id: string, cx: number, cy: number, r: number, tones: Tones): string;
/** A gradient along the line from `(x1, y1)` to `(x2, y2)` through `colours`, evenly spaced. */
export declare function lineGradient(id: string, x1: number, y1: number, x2: number, y2: number, colours: readonly string[]): string;
