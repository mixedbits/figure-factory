import { add, cross, dot, isMirrored, norm, scale, toWorld, unit, vec, X_AXIS, Y_AXIS, Z_AXIS } from "./vec.js";
/** A face's normal from its corners (Newell's sum), which holds for a face that is not quite flat or not convex. */
function loopNormal(vertices, loop) {
    let sum = vec(0, 0, 0);
    for (let i = 0; i < loop.length; i++) {
        const here = vertices[loop[i]];
        const next = vertices[loop[(i + 1) % loop.length]];
        sum = add(sum, cross(here, next));
    }
    return unit(sum);
}
function loopCentre(vertices, loop) {
    let sum = vec(0, 0, 0);
    for (const index of loop)
        sum = add(sum, vertices[index]);
    return scale(sum, 1 / loop.length);
}
function edgesOf(faces) {
    const byKey = new Map();
    faces.forEach((face, faceIndex) => {
        for (let i = 0; i < face.loop.length; i++) {
            const a = face.loop[i];
            const b = face.loop[(i + 1) % face.loop.length];
            const key = a < b ? `${a}-${b}` : `${b}-${a}`;
            const known = byKey.get(key);
            if (known)
                known.right = faceIndex;
            else
                byKey.set(key, { a, b, left: faceIndex, right: -1 });
        }
    });
    return [...byKey.values()];
}
/** A body of flat faces from its corners in its own frame; each face's corners run anticlockwise seen from outside. */
export function polyBody(frame, points, loops, convex) {
    const vertices = points.map((p) => toWorld(frame, p));
    const mirrored = isMirrored(frame);
    const faces = loops.map((loop) => {
        const ordered = mirrored ? [...loop].reverse() : [...loop];
        return { loop: ordered, normal: loopNormal(vertices, ordered), centre: loopCentre(vertices, ordered) };
    });
    return { kind: "poly", vertices, faces, edges: edgesOf(faces), convex };
}
function signedArea(outline) {
    let area = 0;
    for (let i = 0; i < outline.length; i++) {
        const here = outline[i];
        const next = outline[(i + 1) % outline.length];
        area += here.x * next.y - next.x * here.y;
    }
    return area / 2;
}
/** `outline` running anticlockwise, whichever way it was given. */
export function anticlockwise(outline) {
    if (signedArea(outline) < 0)
        return [...outline].reverse();
    return [...outline];
}
export function isConvex(outline) {
    const count = outline.length;
    for (let i = 0; i < count; i++) {
        const a = outline[i];
        const b = outline[(i + 1) % count];
        const c = outline[(i + 2) % count];
        if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) < -1e-9)
            return false;
    }
    return true;
}
/** An outline on the floor of `frame`, raised `height` along its z. */
export function prismBody(frame, outline, height) {
    const base = anticlockwise(outline);
    const count = base.length;
    const points = [];
    for (const p of base)
        points.push(vec(p.x, p.y, 0));
    for (const p of base)
        points.push(vec(p.x, p.y, height));
    const loops = [];
    loops.push(base.map((_, i) => count - 1 - i));
    loops.push(base.map((_, i) => count + i));
    for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        loops.push([i, next, count + next, count + i]);
    }
    return polyBody(frame, points, loops, isConvex(base));
}
/** An outline on the floor of `frame` with every corner joined to a point `height` above its middle. */
export function pyramidBody(frame, outline, height) {
    const base = anticlockwise(outline);
    const count = base.length;
    const points = base.map((p) => vec(p.x, p.y, 0));
    points.push(vec(0, 0, height));
    const loops = [base.map((_, i) => count - 1 - i)];
    for (let i = 0; i < count; i++)
        loops.push([i, (i + 1) % count, count]);
    return polyBody(frame, points, loops, true);
}
/** A regular polygon of `sides` edges each `edge` long, centred on the origin, with one edge facing the viewer. */
export function regularOutline(sides, edge) {
    const radius = edge / (2 * Math.sin(Math.PI / sides));
    // Turned so that an edge, not a corner, faces along x: a square is then square to the axes.
    const start = Math.PI / sides;
    const outline = [];
    for (let i = 0; i < sides; i++) {
        const angle = start + (i * 2 * Math.PI) / sides;
        outline.push({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
    }
    return outline;
}
export function rectangleOutline(width, depth) {
    return [
        { x: -width / 2, y: -depth / 2 },
        { x: width / 2, y: -depth / 2 },
        { x: width / 2, y: depth / 2 },
        { x: -width / 2, y: depth / 2 },
    ];
}
/** A profile turned about the z of `frame`: `rim` marks the rings drawn as edges. */
export function roundBody(frame, profile) {
    const rings = profile.map((ring) => ({ centre: toWorld(frame, vec(0, 0, ring.z)), r: ring.r, rim: ring.rim }));
    return { kind: "round", axis: frame.ez, rings };
}
export const CELLS = 8;
/** The sign (+1 or -1) of cell `cell` along axis 0, 1 or 2. */
export function cellSign(cell, axis) {
    return (cell >> axis) & 1 ? 1 : -1;
}
export function allCells(present) {
    return new Array(CELLS).fill(present);
}
/**
 * A ball of shells about the origin of `frame`. `missing` are the cells cut away from every shell but, when
 * `keepCore`, the innermost: the ball at the heart of a planet or an atom is left whole to be seen round.
 */
export function ballBody(frame, drafts, missing, keepCore, dome, cut) {
    const layers = drafts.map((draft, index) => {
        const present = allCells(true);
        const isCore = keepCore && index === drafts.length - 1 && drafts.length > 1;
        if (!isCore)
            for (const cell of missing)
                present[cell] = false;
        return { ...draft, present };
    });
    const body = { kind: "ball", centre: frame.origin, frame, layers, plain: missing.length === 0 && layers.length === 1, dome };
    if (cut !== undefined)
        body.cut = cut;
    return body;
}
export function sheetBody(points) {
    const loop = points.map((_, i) => i);
    return { kind: "sheet", vertices: [...points], normal: loopNormal(points, loop) };
}
/** How far `body` reaches along `d` (a unit vector): the largest `p · d` over its points. */
export function support(body, d) {
    switch (body.kind) {
        case "poly":
        case "sheet": {
            let most = -Infinity;
            for (const vertex of body.vertices)
                most = Math.max(most, dot(vertex, d));
            return most;
        }
        case "round": {
            const across = Math.sqrt(Math.max(0, 1 - dot(body.axis, d) ** 2));
            let most = -Infinity;
            for (const ring of body.rings)
                most = Math.max(most, dot(ring.centre, d) + ring.r * across);
            return most;
        }
        case "ball":
            return dot(body.centre, d) + ballReach(body, d);
    }
}
/** How far a ball reaches from its centre along `d`: its radius, or less where the cells facing `d` are cut away. */
function ballReach(body, d) {
    const outer = body.layers[0];
    if (!body.dome)
        return outer.r;
    // A dome reaches its full radius sideways and up, and nothing below its flat face.
    const down = -dot(body.frame.ez, d);
    if (down <= 0)
        return outer.r;
    return outer.r * Math.sqrt(Math.max(0, 1 - down * down));
}
export function boundsOf(body) {
    const low = vec(-support(body, scale(X_AXIS, -1)), -support(body, scale(Y_AXIS, -1)), -support(body, scale(Z_AXIS, -1)));
    const high = vec(support(body, X_AXIS), support(body, Y_AXIS), support(body, Z_AXIS));
    return { low, high };
}
export function centreOf(bounds) {
    return scale(add(bounds.low, bounds.high), 0.5);
}
/** The directions worth trying to tell two bodies apart along: the normals of a body's flat faces and its axis. */
export function tellingDirections(body) {
    switch (body.kind) {
        case "poly":
            return body.faces.slice(0, 16).map((face) => face.normal);
        case "sheet":
            return [body.normal];
        case "round":
            return [body.axis];
        case "ball":
            return body.dome ? [body.frame.ez] : [];
    }
}
/** A frame at `origin` whose z runs along `axis`. */
export function frameAlong(origin, axis) {
    const ez = unit(axis);
    // Kept level where it can be, so a rod's rings are drawn the same way up as an upright cylinder's.
    let ex = cross(Z_AXIS, ez);
    if (norm(ex) < 1e-6)
        ex = X_AXIS;
    ex = unit(ex);
    return { origin, ex, ey: cross(ez, ex), ez };
}
function isSquareToWorld(frame) {
    return [frame.ex, frame.ey, frame.ez].every((axis) => Math.max(Math.abs(axis.x), Math.abs(axis.y), Math.abs(axis.z)) > 1 - 1e-9);
}
export function ownBox(body, frame) {
    const axes = isSquareToWorld(frame) ? [X_AXIS, Y_AXIS, Z_AXIS] : [frame.ex, frame.ey, frame.ez];
    const reach = (axis) => support(body, axis);
    const back = (axis) => -support(body, scale(axis, -1));
    return { axes, low: [back(axes[0]), back(axes[1]), back(axes[2])], high: [reach(axes[0]), reach(axes[1]), reach(axes[2])] };
}
/** The point of an own box so far along each of its directions: 0 its low side, 1 its high side, 0.5 its middle. */
export function ownPoint(box, part) {
    let point = { x: 0, y: 0, z: 0 };
    for (let k = 0; k < 3; k++)
        point = add(point, scale(box.axes[k], box.low[k] + (box.high[k] - box.low[k]) * part[k]));
    return point;
}
