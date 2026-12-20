import type { Scene3, Solid } from "./types.ts";
/**
 * How much work one render may spend on a 3D scene, and how finely the scene is drawn for it. A scene within the
 * limits can still ask for a great deal: forty turned profiles of thirty rings each, drawn four times for three
 * views and again for every panel. So the work is counted, in one place, for everything one call draws:
 *
 * - how finely curved surfaces are shaded goes down as what there is to draw goes up (`Detail`);
 * - a drawing made only to be measured, and a frame drawn while the figure is being dragged, are drawn coarsely;
 * - asking what hides what, which is what labels and leaders cost, stops when its budget is spent: from then on
 *   nothing is taken to be hidden, and the figure says so once.
 *
 * The counts are of things, not of time, so the same spec is drawn the same way on every machine.
 */
/** How finely a scene is drawn. */
export interface Detail {
    /** Stops of the gradient across a round side, and slices of a cone's side. */
    sideStops: number;
    fanSlices: number;
    /** Pixels between the places asked about when finding how much of a label's way to its solid is covered. */
    coverStep: number;
    /** Pieces of each quarter of a cut ball's round faces. */
    arcSteps: number;
    /** Whether solids throw shadows on the ground. */
    shadows: boolean;
}
/** How many surfaces a solid has to draw, and to look through when asked whether it hides a point. */
export declare function surfacesOf(solid: Solid): number;
export declare function surfacesIn(scene: Scene3): number;
export declare class Work {
    /** How many times over the scene is drawn for good in this render: its views, its panels. */
    private readonly panels;
    private drawings;
    private surfaces;
    private hiding;
    /** How deep in drawings made only to be measured the engine is. */
    private measuring;
    /** While a figure is dragged: every frame is drawn coarsely and nothing is asked about what hides what. */
    held: boolean;
    /** Whether the budget for what hides what ran out: the figure then says so, once. */
    spent: boolean;
    told: boolean;
    /** Set for a second go at a figure whose first drawing came out too large to hand over. */
    plain: boolean;
    constructor(panels?: number);
    /** Says what is about to be drawn: a scene, and how many times its layout draws it (three views draw it four times). */
    scene(scene: Scene3, drawings: number): void;
    get detail(): Detail;
    /** Runs `draw` as a drawing that is only measured: coarse, since only its size is used. */
    measure<T>(draw: () => T): T;
    /**
     * Whether there is budget left to ask if `solid` hides a point, and takes what asking costs. With none left the
     * answer is taken to be "no": nothing more is found to be hidden.
     */
    mayAsk(solid: Solid): boolean;
}
/** Starts counting the work of one render; `endWork` gives back what was counted. */
export declare function beginWork(work: Work): void;
export declare function endWork(): Work;
/** The work of the render under way. */
export declare function work(): Work;
