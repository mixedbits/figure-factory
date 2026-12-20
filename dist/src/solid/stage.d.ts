/**
 * A 3D scene as it stands part-way through its steps: each solid where the steps so far have moved, turned and
 * grown it, with whatever was placed on it or marked on it carried along, and the camera where the steps have put
 * it. The scene itself is never changed: every stage is a copy with the moved solids rebuilt.
 */
import type { Plan } from "../motion/plan.ts";
import type { Scene3 } from "./types.ts";
export type Turned = {
    azimuth: number;
    elevation: number;
};
/** How a figure's steps leave its solids and its camera, for any point along them. */
export declare class Stage {
    private readonly scene;
    /** After each number of steps (0: none): every moved solid's shift, what is not there, and the camera. */
    private readonly shifts;
    private readonly absent;
    private readonly cameras;
    /** Whether any step moves a solid or the camera: the picture then keeps one scale through all of them. */
    readonly moving: boolean;
    /** The radius of the ball about the scene's middle that holds it at every step. */
    readonly radius: number;
    constructor(scene: Scene3, plan: Plan);
    get steps(): number;
    /** Where the camera stands once `played` steps have played. */
    cameraAfter(played: number): Turned;
    private shiftAt;
    /** The scene once `at` steps have played; a fraction is part-way through the next. */
    sceneAt(at: number): Scene3;
}
