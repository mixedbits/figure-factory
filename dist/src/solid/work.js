const FINE = { sideStops: 13, fanSlices: 48, coverStep: 6, arcSteps: 18, shadows: true };
const MEDIUM = { sideStops: 7, fanSlices: 24, coverStep: 10, arcSteps: 14, shadows: true };
const COARSE = { sideStops: 5, fanSlices: 12, coverStep: 16, arcSteps: 10, shadows: true };
const COARSEST = { sideStops: 3, fanSlices: 8, coverStep: 24, arcSteps: 6, shadows: false };
/** Two tones to a round side and nothing else: what is left when even the coarsest drawing is too large. */
const PLAIN = { sideStops: 2, fanSlices: 4, coverStep: 48, arcSteps: 6, shadows: false };
/** What there is to draw, counted in surfaces, up to which each level of detail is used. */
const FINE_UP_TO = 260;
const MEDIUM_UP_TO = 900;
const COARSE_UP_TO = 3200;
const COARSEST_UP_TO = 4400;
/** What asking "is this point hidden" may cost in one render, counted in the surfaces looked at. */
const HIDING_BUDGET = 220_000;
/** How many surfaces a solid has to draw, and to look through when asked whether it hides a point. */
export function surfacesOf(solid) {
    const body = solid.body;
    if (body.kind === "round")
        return Math.max(1, body.rings.length - 1);
    if (body.kind === "ball")
        return body.layers.length * 4;
    if (body.kind === "poly")
        return body.faces.length;
    return 1;
}
export function surfacesIn(scene) {
    let surfaces = 0;
    for (const solid of scene.solids)
        surfaces += surfacesOf(solid);
    return surfaces;
}
function detailFor(surfaces) {
    if (surfaces <= FINE_UP_TO)
        return FINE;
    if (surfaces <= MEDIUM_UP_TO)
        return MEDIUM;
    if (surfaces <= COARSE_UP_TO)
        return COARSE;
    if (surfaces <= COARSEST_UP_TO)
        return COARSEST;
    return PLAIN;
}
export class Work {
    /** How many times over the scene is drawn for good in this render: its views, its panels. */
    panels;
    drawings = 1;
    surfaces = 0;
    hiding = HIDING_BUDGET;
    /** How deep in drawings made only to be measured the engine is. */
    measuring = 0;
    /** While a figure is dragged: every frame is drawn coarsely and nothing is asked about what hides what. */
    held = false;
    /** Whether the budget for what hides what ran out: the figure then says so, once. */
    spent = false;
    told = false;
    /** Set for a second go at a figure whose first drawing came out too large to hand over. */
    plain = false;
    constructor(panels = 1) {
        this.panels = Math.max(1, panels);
    }
    /** Says what is about to be drawn: a scene, and how many times its layout draws it (three views draw it four times). */
    scene(scene, drawings) {
        this.surfaces = surfacesIn(scene);
        this.drawings = Math.max(1, drawings);
    }
    get detail() {
        if (this.plain)
            return PLAIN;
        if (this.held)
            return COARSEST;
        const detail = detailFor(this.surfaces * this.drawings * this.panels);
        // A drawing that is only measured is painted as cheaply as can be, and is otherwise the drawing it measures:
        // its shadows and what its labels are found to be behind decide its size and its sides.
        if (this.measuring > 0)
            return { ...detail, sideStops: COARSEST.sideStops, fanSlices: COARSEST.fanSlices };
        return detail;
    }
    /** Runs `draw` as a drawing that is only measured: coarse, since only its size is used. */
    measure(draw) {
        this.measuring += 1;
        try {
            return draw();
        }
        finally {
            this.measuring -= 1;
        }
    }
    /**
     * Whether there is budget left to ask if `solid` hides a point, and takes what asking costs. With none left the
     * answer is taken to be "no": nothing more is found to be hidden.
     */
    mayAsk(solid) {
        if (this.held)
            return false;
        if (this.hiding <= 0) {
            this.spent = true;
            return false;
        }
        this.hiding -= surfacesOf(solid);
        return true;
    }
}
let current = new Work();
/** Starts counting the work of one render; `endWork` gives back what was counted. */
export function beginWork(work) {
    current = work;
}
export function endWork() {
    const done = current;
    current = new Work();
    return done;
}
/** The work of the render under way. */
export function work() {
    return current;
}
