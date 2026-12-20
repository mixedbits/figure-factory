/**
 * Turns a part's shape into what the renderer and the callout placer need: path data in pixels, the filled regions
 * as polygons for hit tests, and a few good spots to point a leader at.
 */
import { boundsOf, cubicsToPath, cubicsToSegments, degreesToRadians, flatten, pathLength, polygonToPath, resample, ribbon, seededRandom, smoothClosed, smoothOpen, } from "./geometry.js";
import { n1 } from "../svg.js";
const CIRCLE_STEPS = 32;
const MAX_BRANCHES = 160;
function mapper(placement) {
    return (p) => ({ x: placement.dx + p.x * placement.scale, y: placement.dy + p.y * placement.scale });
}
function area(d, polygons, hints = []) {
    return { d, evenOdd: false, linear: false, ribs: "", shadow: "", polygons, holes: [], box: boundsOf(polygons.flat()), hints };
}
function ellipsePolygon(centre, rx, ry, rotation) {
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const points = [];
    for (let k = 0; k < CIRCLE_STEPS; k++) {
        const angle = (2 * Math.PI * k) / CIRCLE_STEPS;
        const x = Math.cos(angle) * rx;
        const y = Math.sin(angle) * ry;
        points.push({ x: centre.x + x * cos - y * sin, y: centre.y + x * sin + y * cos });
    }
    return points;
}
function ellipsePath(centre, rx, ry, rotation) {
    const ax = Math.cos(rotation) * rx;
    const ay = Math.sin(rotation) * rx;
    const degrees = n1((rotation * 180) / Math.PI);
    const arc = `A${n1(rx)} ${n1(ry)} ${degrees} 1 0 `;
    const start = `${n1(centre.x - ax)} ${n1(centre.y - ay)}`;
    const opposite = `${n1(centre.x + ax)} ${n1(centre.y + ay)}`;
    return `M${start}${arc}${opposite}${arc}${start}Z`;
}
function roundedRectPath(x, y, w, h, r) {
    if (r <= 0)
        return `M${n1(x)} ${n1(y)}h${n1(w)}v${n1(h)}h${n1(-w)}Z`;
    const corner = (dx, dy) => `a${n1(r)} ${n1(r)} 0 0 1 ${n1(dx)} ${n1(dy)}`;
    return (`M${n1(x + r)} ${n1(y)}h${n1(w - 2 * r)}${corner(r, r)}v${n1(h - 2 * r)}${corner(-r, r)}` +
        `h${n1(2 * r - w)}${corner(-r, -r)}v${n1(2 * r - h)}${corner(r, -r)}Z`);
}
/** The rounded rectangle as points, its corners cut the way the curve cuts them, for hit tests. */
function roundedRectPolygon(x, y, w, h, r) {
    if (r <= 0)
        return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    const centres = [
        { x: x + w - r, y: y + r, from: -90 },
        { x: x + w - r, y: y + h - r, from: 0 },
        { x: x + r, y: y + h - r, from: 90 },
        { x: x + r, y: y + r, from: 180 },
    ];
    const points = [];
    for (const centre of centres) {
        for (let k = 0; k <= 3; k++) {
            const angle = degreesToRadians(centre.from + k * 30);
            points.push({ x: centre.x + Math.cos(angle) * r, y: centre.y + Math.sin(angle) * r });
        }
    }
    return points;
}
/** A point on a circle at an angle measured the way a protractor reads: 0 to the right, 90 straight up. */
function onCircle(centre, radius, degrees) {
    const angle = degreesToRadians(degrees);
    return { x: centre.x + Math.cos(angle) * radius, y: centre.y - Math.sin(angle) * radius };
}
function arcPoints(centre, radius, from, to) {
    const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 12));
    const points = [];
    for (let k = 0; k <= steps; k++)
        points.push(onCircle(centre, radius, from + ((to - from) * k) / steps));
    return points;
}
function sectorGeometry(centre, radius, inner, from, to) {
    const large = to - from > 180 ? 1 : 0;
    const outerStart = onCircle(centre, radius, from);
    const outerEnd = onCircle(centre, radius, to);
    const outerArc = `A${n1(radius)} ${n1(radius)} 0 ${large} 0 ${n1(outerEnd.x)} ${n1(outerEnd.y)}`;
    const middle = onCircle(centre, (radius + inner) / 2, (from + to) / 2);
    if (inner <= 0) {
        const d = `M${n1(centre.x)} ${n1(centre.y)}L${n1(outerStart.x)} ${n1(outerStart.y)}${outerArc}Z`;
        return area(d, [[centre, ...arcPoints(centre, radius, from, to)]], [middle]);
    }
    const innerStart = onCircle(centre, inner, from);
    const innerEnd = onCircle(centre, inner, to);
    const d = `M${n1(innerStart.x)} ${n1(innerStart.y)}L${n1(outerStart.x)} ${n1(outerStart.y)}${outerArc}` +
        `L${n1(innerEnd.x)} ${n1(innerEnd.y)}A${n1(inner)} ${n1(inner)} 0 ${large} 1 ${n1(innerStart.x)} ${n1(innerStart.y)}Z`;
    const polygon = [...arcPoints(centre, radius, from, to), ...arcPoints(centre, inner, to, from)];
    return area(d, [polygon], [middle]);
}
function capsulePath(a, b, radius) {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = (-(b.y - a.y) / length) * radius;
    const ny = ((b.x - a.x) / length) * radius;
    const cap = `A${n1(radius)} ${n1(radius)} 0 0 0 `;
    return (`M${n1(a.x + nx)} ${n1(a.y + ny)}L${n1(b.x + nx)} ${n1(b.y + ny)}${cap}${n1(b.x - nx)} ${n1(b.y - ny)}` +
        `L${n1(a.x - nx)} ${n1(a.y - ny)}${cap}${n1(a.x + nx)} ${n1(a.y + ny)}Z`);
}
/** How thick a spring's wire is drawn, for a spring so many pixels across. */
function wireOf(width) {
    return Math.max(1.6, Math.min(4, width * 0.16));
}
/**
 * A spring between two points: a zigzag of `coils` turns with a short straight lead at each end, as the outline of
 * its wire. Stretched along its length it still reads as a spring, which is what a link does to it.
 */
function springGeometry(a, b, width, coils) {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const along = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
    const across = { x: -along.y, y: along.x };
    const lead = Math.min(length * 0.12, width);
    const at = (run, side) => ({ x: a.x + along.x * run + across.x * side, y: a.y + along.y * run + across.y * side });
    const spine = [a, at(lead, 0)];
    const pitch = (length - 2 * lead) / (coils * 2);
    for (let k = 0; k < coils * 2; k++) {
        const side = k % 2 === 0 ? width / 2 : -width / 2;
        spine.push(at(lead + (k + 0.5) * pitch, side));
    }
    spine.push(at(length - lead, 0), b);
    const half = wireOf(width) / 2;
    const left = [];
    const right = [];
    spine.forEach((point, k) => {
        const before = spine[Math.max(0, k - 1)];
        const after = spine[Math.min(spine.length - 1, k + 1)];
        const angle = Math.atan2(after.y - before.y, after.x - before.x);
        const normal = { x: -Math.sin(angle), y: Math.cos(angle) };
        left.push({ x: point.x + normal.x * half, y: point.y + normal.y * half });
        right.push({ x: point.x - normal.x * half, y: point.y - normal.y * half });
    });
    const outline = [...left, ...right.reverse()];
    return area(polygonToPath(outline), [outline], [at(length / 2, 0)]);
}
function subpathGeometry(subpaths, map) {
    let d = "";
    const polygons = [];
    for (const subpath of subpaths) {
        let cursor = map(subpath.start);
        const polygon = [cursor];
        d += `M${n1(cursor.x)} ${n1(cursor.y)}`;
        for (const segment of subpath.segments) {
            const end = map(segment.p);
            if (segment.c1 && segment.c2) {
                const cubic = { p0: cursor, c1: map(segment.c1), c2: map(segment.c2), p1: end };
                d += cubicsToSegments([cubic]);
                polygon.push(...flatten([cubic], 6).slice(1));
            }
            else {
                d += `L${n1(end.x)} ${n1(end.y)}`;
                polygon.push(end);
            }
            cursor = end;
        }
        d += "Z";
        polygons.push(polygon);
    }
    return area(d, polygons);
}
/** How many points a spine is cut into: enough to follow its bends, few enough to keep the path short. */
function spineSteps(lengthPx) {
    return Math.max(6, Math.min(40, Math.round(lengthPx / 9)));
}
/**
 * A ribbon as smooth path data. The two long sides are curves through the offset points; the ends are half circles,
 * so a tube reads as round and a tapered branch comes to a soft tip.
 */
function ribbonPath(spine, widthAt) {
    const outline = ribbon(spine, widthAt, false);
    const half = outline.length / 2;
    const left = outline.slice(0, half);
    const right = outline.slice(half);
    const endRadius = n1(Math.max(0.1, widthAt(1) / 2));
    const startRadius = n1(Math.max(0.1, widthAt(0) / 2));
    const firstRight = right[0];
    const firstLeft = left[0];
    return (cubicsToPath(smoothOpen(left), false) +
        `A${endRadius} ${endRadius} 0 0 0 ${n1(firstRight.x)} ${n1(firstRight.y)}` +
        cubicsToSegments(smoothOpen(right)) +
        `A${startRadius} ${startRadius} 0 0 0 ${n1(firstLeft.x)} ${n1(firstLeft.y)}Z`);
}
/** The spine moved toward the light (or away from it, for a negative amount). */
function towardLight(spine, amount) {
    return spine.map((point) => ({ at: { x: point.at.x - amount * 0.5, y: point.at.y - amount }, angle: point.angle }));
}
/**
 * A tube or a set of branches. Two streaks inside each make it read as round: a pale one along the side the light
 * falls on and a dark one along the other.
 */
function rod(spines, widths, hints) {
    let d = "";
    let ribs = "";
    let shadow = "";
    const polygons = [];
    spines.forEach((spine, index) => {
        const widthAt = widths[index];
        d += ribbonPath(spine, widthAt);
        polygons.push(ribbon(spine, widthAt, true));
        // On a branch a few pixels wide the streaks would only muddy it.
        if (widthAt(0) < 4)
            return;
        const middleWidth = widthAt(0.5);
        ribs += ribbonPath(towardLight(spine, middleWidth * 0.17), (t) => widthAt(t) * 0.24);
        shadow += ribbonPath(towardLight(spine, -middleWidth * 0.17), (t) => widthAt(t) * 0.3);
    });
    return { d, evenOdd: false, linear: true, ribs, shadow, polygons, holes: [], box: boundsOf(polygons.flat()), hints };
}
function tubeGeometry(points, widthStart, widthEnd) {
    const line = flatten(smoothOpen(points));
    const spine = resample(line, spineSteps(pathLength(line)));
    const widthAt = (t) => widthStart + (widthEnd - widthStart) * t;
    const hints = resample(line, 5)
        .slice(1, 4)
        .map((point) => point.at);
    // The middle of the tube is the most telling place to point at, then a quarter of the way from either end.
    return rod([spine], [widthAt], [hints[1], hints[0], hints[2]]);
}
function treeGeometry(tree, map, scale) {
    const random = seededRandom(tree.seed);
    const spines = [];
    const widths = [];
    const hints = [];
    const grow = (from, degrees, length, width, depth) => {
        if (spines.length >= MAX_BRANCHES)
            return;
        const angle = degreesToRadians(degrees);
        const end = { x: from.x + Math.cos(angle) * length, y: from.y - Math.sin(angle) * length };
        // Each branch leans a little to one side, so the tree doesn't look ruled.
        const lean = (random() - 0.5) * 0.36 * length;
        const bend = { x: (from.x + end.x) / 2 + Math.sin(angle) * lean, y: (from.y + end.y) / 2 + Math.cos(angle) * lean };
        const line = flatten(smoothOpen([from, bend, end]), 4);
        spines.push(resample(line, 6));
        const tipWidth = depth > 1 ? width * 0.62 : width * 0.3;
        widths.push((t) => width + (tipWidth - width) * t);
        if (hints.length < 4)
            hints.push(bend);
        if (depth <= 1)
            return;
        const children = random() < 0.3 ? 3 : 2;
        for (let k = 0; k < children; k++) {
            const side = (k / (children - 1)) * 2 - 1;
            const turn = tree.spread * side * (0.75 + random() * 0.4);
            grow(end, degrees + turn, length * (0.6 + random() * 0.2), width * 0.62, depth - 1);
        }
    };
    grow(map(tree.root), tree.angle, tree.length * scale, tree.width * scale, tree.depth);
    return rod(spines, widths, hints);
}
/** The geometry of a shape placed in the drawing. */
export function buildGeometry(shape, placement) {
    const map = mapper(placement);
    const scale = placement.scale;
    switch (shape.kind) {
        case "blob": {
            const cubics = smoothClosed(shape.points.map(map));
            return area(cubicsToPath(cubics, true), [flatten(cubics, 6)]);
        }
        case "poly": {
            const points = shape.points.map(map);
            return area(polygonToPath(points), [points]);
        }
        case "path":
            return subpathGeometry(shape.subpaths, map);
        case "ellipse": {
            const centre = map({ x: shape.cx, y: shape.cy });
            // A spec turns shapes anticlockwise, as angles are drawn on paper; the screen's y axis runs the other way.
            const rotation = -degreesToRadians(shape.rot);
            const d = ellipsePath(centre, shape.rx * scale, shape.ry * scale, rotation);
            return area(d, [ellipsePolygon(centre, shape.rx * scale, shape.ry * scale, rotation)]);
        }
        case "rect": {
            const corner = map({ x: shape.x, y: shape.y });
            const w = shape.w * scale;
            const h = shape.h * scale;
            const r = shape.r * scale;
            return area(roundedRectPath(corner.x, corner.y, w, h, r), [roundedRectPolygon(corner.x, corner.y, w, h, r)]);
        }
        case "capsule": {
            const a = map(shape.a);
            const b = map(shape.b);
            const width = shape.width * scale;
            if (shape.coils !== undefined)
                return springGeometry(a, b, width, shape.coils);
            const spine = resample([a, b], 2);
            return area(capsulePath(a, b, width / 2), [ribbon(spine, () => width, true)]);
        }
        case "ring": {
            const centre = map({ x: shape.cx, y: shape.cy });
            const outer = shape.outer * scale;
            const inner = shape.inner * scale;
            const geometry = area(ellipsePath(centre, outer, outer, 0) + ellipsePath(centre, inner, inner, 0), [ellipsePolygon(centre, outer, outer, 0)]);
            geometry.evenOdd = true;
            geometry.holes = [ellipsePolygon(centre, inner, inner, 0)];
            // The diagonals are where a ring is least often covered by what sits in or around it.
            const middle = (outer + inner) / 2;
            geometry.hints = [onCircle(centre, middle, 45), onCircle(centre, middle, 135), onCircle(centre, middle, 225), onCircle(centre, middle, 315)];
            return geometry;
        }
        case "sector":
            return sectorGeometry(map({ x: shape.cx, y: shape.cy }), shape.r * scale, shape.inner * scale, shape.from, shape.to);
        case "band": {
            const top = smoothOpen(shape.top.map(map));
            const bottom = smoothOpen([...shape.bottom].reverse().map(map));
            const firstBottom = bottom[0].p0;
            const d = `${cubicsToPath(top, false)}L${n1(firstBottom.x)} ${n1(firstBottom.y)}${cubicsToSegments(bottom)}Z`;
            return area(d, [[...flatten(top, 6), ...flatten(bottom, 6)]]);
        }
        case "tube":
            return tubeGeometry(shape.points.map(map), shape.widthStart * scale, shape.widthEnd * scale);
        case "tree":
            return treeGeometry(shape, map, scale);
    }
}
export function placePoint(p, instance) {
    const cos = Math.cos(instance.angle) * instance.size;
    const sin = Math.sin(instance.angle) * instance.size;
    return { x: instance.at.x + p.x * cos - p.y * sin, y: instance.at.y + p.x * sin + p.y * cos };
}
