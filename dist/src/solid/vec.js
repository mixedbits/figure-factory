export function vec(x, y, z) {
    return { x, y, z };
}
export const ORIGIN = { x: 0, y: 0, z: 0 };
export const X_AXIS = { x: 1, y: 0, z: 0 };
export const Y_AXIS = { x: 0, y: 1, z: 0 };
export const Z_AXIS = { x: 0, y: 0, z: 1 };
export function add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
export function sub(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
export function scale(a, k) {
    return { x: a.x * k, y: a.y * k, z: a.z * k };
}
/** `a + b·k`: a point moved along a direction. */
export function along(a, b, k) {
    return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
}
export function dot(a, b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}
export function cross(a, b) {
    return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
export function norm(a) {
    return Math.hypot(a.x, a.y, a.z);
}
/** `a` at length one; a vector with no length has no direction, so it becomes `fallback`. */
export function unit(a, fallback = Z_AXIS) {
    const length = norm(a);
    if (length < 1e-9)
        return fallback;
    return { x: a.x / length, y: a.y / length, z: a.z / length };
}
export function mix3(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
/** Any direction at right angles to `a` (a unit vector). */
export function anyPerpendicular(a) {
    const helper = Math.abs(a.z) < 0.9 ? Z_AXIS : X_AXIS;
    return unit(cross(helper, a));
}
export const WORLD = { origin: ORIGIN, ex: X_AXIS, ey: Y_AXIS, ez: Z_AXIS };
export function toWorld(frame, p) {
    return {
        x: frame.origin.x + frame.ex.x * p.x + frame.ey.x * p.y + frame.ez.x * p.z,
        y: frame.origin.y + frame.ex.y * p.x + frame.ey.y * p.y + frame.ez.y * p.z,
        z: frame.origin.z + frame.ex.z * p.x + frame.ey.z * p.y + frame.ez.z * p.z,
    };
}
export function directionToWorld(frame, d) {
    return toWorld({ ...frame, origin: ORIGIN }, d);
}
/** Whether a frame mirrors what it places (its axes are left-handed): a face's winding is then the other way round. */
export function isMirrored(frame) {
    return dot(cross(frame.ex, frame.ey), frame.ez) < 0;
}
/** `frame` turned by `degrees` about the world's vertical through its own origin. */
export function turned(frame, degrees) {
    const angle = (degrees * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const spin = (d) => ({ x: d.x * cos - d.y * sin, y: d.x * sin + d.y * cos, z: d.z });
    return { origin: frame.origin, ex: spin(frame.ex), ey: spin(frame.ey), ez: spin(frame.ez) };
}
/**
 * A camera `azimuth` degrees round the vertical from the x axis and `elevation` degrees above the ground, looking
 * at the scene.
 */
export function cameraAt(azimuth, elevation) {
    const az = (azimuth * Math.PI) / 180;
    const el = (elevation * Math.PI) / 180;
    const toward = { x: Math.cos(el) * Math.cos(az), y: Math.cos(el) * Math.sin(az), z: Math.sin(el) };
    const right = { x: -Math.sin(az), y: Math.cos(az), z: 0 };
    const up = { x: -Math.sin(el) * Math.cos(az), y: -Math.sin(el) * Math.sin(az), z: Math.cos(el) };
    return { right, up, toward, azimuth, elevation };
}
export function project(view, p) {
    return { x: view.ox + view.scale * dot(p, view.camera.right), y: view.oy - view.scale * dot(p, view.camera.up) };
}
/** A direction as it lies on the page, in pixels per unit (y down). */
export function projectDirection(view, d) {
    return { x: view.scale * dot(d, view.camera.right), y: -view.scale * dot(d, view.camera.up) };
}
