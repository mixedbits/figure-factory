/**
 * Every element the engine writes, with every attribute it writes on it. Nothing else is ever mounted by the player,
 * nor made a PNG by `figurefactory-png`. This file imports nothing: the player loads it without the engine.
 */
export const WRITTEN_SVG: Readonly<Record<string, readonly string[]>> = {
  circle: "cx cy fill fill-opacity opacity r stroke stroke-width".split(" "),
  clipPath: "clip-path id".split(" "),
  defs: [],
  ellipse: "cx cy fill opacity rx ry transform".split(" "),
  feDropShadow: "dx dy flood-color flood-opacity stdDeviation".split(" "),
  feGaussianBlur: ["stdDeviation"],
  filter: "filterUnits height id width x y".split(" "),
  g: "clip-path data-k display fill filter id mask opacity stroke stroke-linecap stroke-linejoin stroke-width transform".split(" "),
  linearGradient: "gradientUnits id x1 x2 y1 y2".split(" "),
  mask: "height id maskUnits width x y".split(" "),
  path: "clip-path clip-rule d data-k fill fill-opacity fill-rule id opacity paint-order pathLength stroke stroke-dasharray stroke-linecap stroke-linejoin stroke-opacity stroke-width transform".split(" "),
  pattern: "height id patternUnits width".split(" "),
  radialGradient: "cx cy fx fy gradientUnits id r".split(" "),
  rect: "fill height mask opacity rx width x y".split(" "),
  stop: "offset stop-color".split(" "),
  svg: "aria-label data-timeline font-family height role style viewBox width x y".split(" "),
  text: "fill font-size font-style font-weight letter-spacing paint-order stroke stroke-linejoin stroke-opacity stroke-width text-anchor x y".split(" "),
  use: "fill href stroke stroke-linejoin stroke-opacity stroke-width transform".split(" "),
};
