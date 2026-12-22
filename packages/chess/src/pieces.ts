/**
 * The pieces: one set, drawn for this project in the engine's flat style. Each is drawn on a square of 100 by 100 and
 * stands near its foot. A white piece is white with a dark edge; a black one is dark, with a light edge round it and
 * light seams between its parts. So each stands out on both colours of square, on a light page, a dark one and paper.
 */

export type Kind = "P" | "N" | "B" | "R" | "Q" | "K";

interface Shape {
  /** The parts, from the back to the front, each a closed outline. */
  body: readonly string[];
  /** Lines on it. */
  lines?: readonly string[];
  /** Where two parts meet: a white piece shows it by their edges, a black one needs the line. */
  seams: readonly string[];
  /** Dots on it: a knight's eye. */
  dots?: readonly (readonly [x: number, y: number, r: number])[];
}

const FOOT = "M21 89V86Q21 77 29 77H71Q79 77 79 86V89Z";
const FOOT_SEAM = "M29 77H71";

const SHAPES: Readonly<Record<Kind, Shape>> = {
  P: { body: ["M42 49C42 62 37 70 31 77H69C63 70 58 62 58 49Z", "M50 17A14.5 14.5 0 1 1 50 46A14.5 14.5 0 1 1 50 17Z", "M37 44H63Q67 44 67 48T63 52H37Q33 52 33 48T37 44Z", FOOT], seams: ["M37 44H63", "M41 52H59", FOOT_SEAM] },
  R: { body: ["M37 42H63L67 70H33Z", "M26 16H38V25H45V16H55V25H62V16H74V34L65 43H35L26 34Z", "M31 68H69Q73 68 73 72.5T69 77H31Q27 77 27 72.5T31 68Z", FOOT], seams: ["M35 43H65", "M33 68H67", FOOT_SEAM] },
  N: { body: ["M30 77C30 65 47 61 50 48C45 52 40 53 36 57C32 62 25 62 21 57C17 52 21 46 25 40C27 30 32 24 40 20L40 8L51 17C70 20 79 37 78 57C77 66 74 71 73 77Z", FOOT], lines: ["M55 26C66 32 70 45 68 60", "M27 55L31 51.5"], dots: [[39, 34, 3.4]], seams: [FOOT_SEAM] },
  B: { body: ["M41 60H59C59 67 64 72 69 77H31C36 72 41 67 41 60Z", "M50 19C63 28 70 37 68 46C67 52 63 55 59 56H41C37 55 33 52 32 46C30 37 37 28 50 19Z", "M50 8A6 6 0 1 1 50 20A6 6 0 1 1 50 8Z", "M36 54H64Q68 54 68 58T64 62H36Q32 62 32 58T36 54Z", FOOT], lines: ["M58 27L48 41"], seams: ["M37 54H63", "M41 62H59", FOOT_SEAM] },
  Q: { body: ["M35 62H65C65 68 68 72 72 77H28C32 72 35 68 35 62Z", "M33 60L16 31L34 45L36 21L50 42L64 21L66 45L84 31L67 60Z", "M16 24A5 5 0 1 1 16 34A5 5 0 1 1 16 24Z", "M36 12.5A5 5 0 1 1 36 22.5A5 5 0 1 1 36 12.5Z", "M64 12.5A5 5 0 1 1 64 22.5A5 5 0 1 1 64 12.5Z", "M84 24A5 5 0 1 1 84 34A5 5 0 1 1 84 24Z", "M32 57H68Q72 57 72 61T68 65H32Q28 65 28 61T32 57Z", FOOT], seams: ["M32 57H68", "M35 65H65", FOOT_SEAM] },
  K: { body: ["M36 61H64C64 68 68 72 72 77H28C32 72 36 68 36 61Z", "M46 5H54V11H61V19H54V30H46V19H39V11H46Z", "M24 35Q50 21 76 35L66 58H34Z", "M32 56H68Q72 56 72 60T68 64H32Q28 64 28 60T32 56Z", FOOT], lines: ["M31 42Q50 33 69 42"], seams: ["M34 56H66", "M36 64H64", FOOT_SEAM] },
};

export const DARK_INK = "#1f2937";
export const WHITE_FACE = "#ffffff";
export const LIGHT_EDGE = "#f3f4f6";

function paths(list: readonly string[], paint: string): string {
  return `<g ${paint}>${list.map((d) => `<path d="${d}"/>`).join("")}</g>`;
}

/** A piece on its square of 100 by 100, for `defs`: `edge` is how wide its edge is there. */
export function pieceShape(kind: Kind, white: boolean, edge: number, id: string): string {
  const { body, lines = [], seams, dots = [] } = SHAPES[kind];
  const [light, line] = white ? [WHITE_FACE, DARK_INK] : [LIGHT_EDGE, LIGHT_EDGE];
  const width = (times: number): string => String(Math.round(edge * times * 100) / 100);
  return (
    `<g id="${id}" stroke-linejoin="round" stroke-linecap="round">` +
    paths(body, `fill="${light}" stroke="${light}" stroke-width="${width(2)}"`) +
    paths(body, `fill="${white ? light : DARK_INK}" stroke="${DARK_INK}" stroke-width="${width(1)}"`) +
    paths(white ? lines : [...lines, ...seams], `fill="none" stroke="${line}" stroke-width="${width(white ? 0.8 : 0.65)}"`) +
    dots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${line}"/>`).join("") +
    "</g>"
  );
}
