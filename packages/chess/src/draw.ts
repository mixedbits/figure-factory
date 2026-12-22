import { type Box, caption, CAPTION_GAP, heading, type HueName, type KindDrawing, type KindSetting, type LineMark, mark, markLine, n, openFigure, type Pt, SPACE, textAt, type Theme } from "figurefactory/kind";
import { actorsOf, checkedAfter } from "./game.ts";
import { DARK_INK, type Kind, pieceShape } from "./pieces.ts";
import { type Arrow, type Chess, type Mark, shows } from "./read.ts";
import { nameOf, type Piece } from "./rules.ts";

/** Drawing a board: the squares, what is marked on them, the pieces, the arrows, and the names along two sides. */

/** The colours of the squares, for each theme. On paper the light theme's are used. */
export const SQUARES = {
  light: { light: "#eceff3", dark: "#a9b8c9" },
  dark: { light: "#8f9dad", dark: "#56657a" },
} as const;

/** The largest and the smallest a square is, in pixels: a board that needs smaller ones is wider than was asked. */
const MOST_CELL = 60;
const LEAST_CELL = 20;
/** Room for the ranks' names beside the board and the files' under it, and how large they are set. */
const NAMES = 20;
const NAME_SIZE = 12;
/** The least width a title is set to, over a small part of a board. */
const TITLE_WIDTH = 260;
/** Under this many pixels a square, a piece's edge is drawn a little wider, or it would be lost. */
const SMALL_CELL = 40;

const NAMED: Readonly<Record<Kind, string>> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
const ORDER: readonly Kind[] = ["K", "Q", "R", "B", "N", "P"];

export function drawChess(data: Chess, { theme, id, maxWidth, played }: KindSetting): KindDrawing {
  const { part, view } = data;
  const files = part.files[1] - part.files[0] + 1;
  const ranks = part.ranks[1] - part.ranks[0] + 1;
  const room = maxWidth - 2 * SPACE.margin - NAMES;
  const cell = Math.max(LEAST_CELL, Math.min(MOST_CELL, Math.floor(room / files)));
  const [wide, high] = [files * cell, ranks * cell];
  const inner = Math.max(wide + NAMES, Math.min(TITLE_WIDTH, maxWidth - 2 * SPACE.margin));
  const width = inner + 2 * SPACE.margin;
  const head = heading(theme, data.title, data.subtitle, SPACE.margin, SPACE.margin, inner);
  const left = SPACE.margin + NAMES + (inner - NAMES - wide) / 2;
  const top = SPACE.margin + head.height;
  /** The corner of a square on the page: the one place the board's own names become pixels. */
  const cornerOf = (square: number): Pt => {
    const file = (square & 7) - part.files[0];
    const rank = (square >> 3) - part.ranks[0];
    return { x: left + cell * (view === "w" ? file : files - 1 - file), y: top + cell * (view === "w" ? ranks - 1 - rank : rank) };
  };
  const middleOf = (square: number): Pt => {
    const { x, y } = cornerOf(square);
    return { x: x + cell / 2, y: y + cell / 2 };
  };

  const shown = Array.from({ length: 64 }, (_, square) => square).filter((square) => shows(part, square));
  const colours = theme.print === true ? SQUARES.light : SQUARES[theme.name];
  let board = `<rect x="${n(left)}" y="${n(top)}" width="${wide}" height="${high}" fill="${colours.light}"/>`;
  let dark = "";
  for (const square of shown) {
    if (((square & 7) + (square >> 3)) % 2 !== 0) continue;
    const { x, y } = cornerOf(square);
    dark += `M${n(x)} ${n(y)}h${cell}v${cell}h${-cell}z`;
  }
  // Marked, though no step names it, so that a figure with steps always has something that is.
  board = mark("board", `${board}<path d="${dark}" fill="${colours.dark}"/>`);
  const wash = (square: number, hue: HueName, opacity: number): string => {
    if (!shows(part, square)) return "";
    const { x, y } = cornerOf(square);
    return `<rect x="${n(x)}" y="${n(y)}" width="${cell}" height="${cell}" fill="${theme.hues[hue].solid}" opacity="${opacity}"/>`;
  };
  const washes = (marks: readonly Mark[]): string =>
    marks
      .map(({ square, hue }) => {
        const { x, y } = cornerOf(square);
        const colour = theme.hues[hue ?? "amber"].solid;
        // A wash of grey is near the squares' own colour, so a marked square has an edge too, and grey a dark one.
        return `<path d="M${n(x + 1.5)} ${n(y + 1.5)}h${cell - 3}v${cell - 3}h${3 - cell}z" fill="${colour}" fill-opacity="0.65" stroke="${hue === "slate" ? DARK_INK : colour}" stroke-width="3"/>`;
      })
      .join("");
  // Under what the spec marks: the squares of the move just played, and a king in check.
  data.steps.forEach(({ moves: [from, to] }, k) => {
    if (to === from) return;
    const { move } = data.game.moves[to - 1]!;
    board += mark(`t${k}`, wash(move.from, "teal", 0.4) + wash(move.to, "teal", 0.4));
    const king = checkedAfter(data.game, to - 1);
    if (king !== undefined) board += mark(`c${k}`, wash(king, "rose", 0.6));
  });
  board += washes(data.marks);
  data.steps.forEach(({ marks }, k) => (board += mark(`m${k}`, washes(marks))));

  let names = "";
  const label = (x: number, y: number, text: string): string => textAt(x, y, text, { size: NAME_SIZE, weight: 500, fill: theme.textMuted, anchor: "middle" });
  for (let k = 0; k < files; k++) names += label(middleOf(8 * part.ranks[0] + part.files[0] + k).x, top + high + NAMES / 2 + 1, "abcdefgh"[part.files[0] + k]!);
  for (let k = 0; k < ranks; k++) names += label(left - NAMES / 2, middleOf(8 * (part.ranks[0] + k) + part.files[0]).y, String(part.ranks[0] + k + 1));

  const defs = new Map<Piece, string>();
  let pieces = "";
  const actors = actorsOf(data.game).actors.filter(({ stands, passes }) => [...stands, ...passes].some((square) => shows(part, square)));
  // What moves is drawn over what stands, and a knight, which jumps, over everything.
  const over = ({ piece, stands }: (typeof actors)[number]): number => (stands.length === 1 ? 0 : piece.toUpperCase() === "N" ? 2 : 1);
  for (const { key, piece, square } of actors.sort((a, b) => over(a) - over(b))) {
    const white = piece < "a";
    const kind = piece.toUpperCase() as Kind;
    const name = `${id}-${white ? "w" : "b"}${kind}`;
    if (!defs.has(piece)) defs.set(piece, pieceShape(kind, white, cell < SMALL_CELL ? 4.8 : 4, name));
    const { x, y } = cornerOf(square);
    pieces += mark(key, `<use href="#${name}" transform="translate(${n(x)} ${n(y)}) scale(${cell / 100})"/>`);
  }
  // A piece that comes from a part of the board not shown, or goes there, is seen only on the part that is.
  const clip = shown.length < 64 && data.game.moves.length > 0 ? `${id}-part` : "";
  if (clip !== "") pieces = `<g clip-path="url(#${clip})">${pieces}</g>`;
  const arrowOf = (arrow: Arrow): Drawn => drawArrow(arrow, middleOf(arrow.from), middleOf(arrow.to), cell, theme);
  let arrows = data.arrows.map((arrow) => arrowOf(arrow).svg).join("");
  data.steps.forEach((step, k) =>
    step.arrows.forEach((arrow, at) => {
      const { svg, line } = arrowOf(arrow);
      arrows += markLine(`a${k}x${at}`, svg, line);
    }),
  );

  let bottom = top + high + NAMES;
  const foot = caption(theme, data.caption, SPACE.margin, bottom + CAPTION_GAP, inner);
  if (foot.height > 0) bottom += CAPTION_GAP + foot.height;
  const height = Math.ceil(bottom + SPACE.margin);
  const opening = openFigure(theme, { id, width, height, dots: false, cards: false, label: describe(data, played) });
  const places: Record<string, Box> = {};
  for (const square of shown) places[nameOf(square)] = { ...cornerOf(square), w: cell, h: cell };
  const clipped = clip === "" ? "" : `<clipPath id="${clip}"><rect x="${n(left)}" y="${n(top)}" width="${wide}" height="${high}"/></clipPath>`;
  const shapes = defs.size === 0 && clip === "" ? "" : `<defs>${clipped}${[...defs.values()].join("")}</defs>`;
  return { svg: `${opening}${shapes}${head.svg}${board}${names}${pieces}${arrows}${foot.svg}</svg>`, width, height, unit: cell, places };
}

interface Drawn {
  svg: string;
  line: LineMark;
}

/** An arrow as one outline, from beside the middle of its first square to the middle of its last. */
function drawArrow(arrow: Arrow, from: Pt, to: Pt, cell: number, theme: Theme): Drawn {
  const { solid } = theme.hues[arrow.hue ?? "orange"];
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const [ux, uy] = [(to.x - from.x) / length, (to.y - from.y) / length];
  const at = (along: number, across: number): string => `${n(from.x + ux * along - uy * across)} ${n(from.y + uy * along + ux * across)}`;
  const start = cell * 0.32;
  const neck = length - cell * 0.36;
  const [half, wing] = [cell * 0.075, cell * 0.2];
  const d = `M${at(start, -half)}L${at(neck, -half)}L${at(neck, -wing)}L${at(length, 0)}L${at(neck, wing)}L${at(neck, half)}L${at(start, half)}z`;
  const svg = `<path d="${d}" fill="${solid}" stroke="${theme.canvas}" stroke-width="1" stroke-linejoin="round" opacity="0.88"/>`;
  const box = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
  return { svg, line: { d: `M${at(start, 0)}L${at(length, 0)}`, length: length - start, cover: 2 * wing + 4, box } };
}

/** The figure in words, for someone who can't see it, as it is once `played` steps have played: who is to move, what is shown, where the pieces stand, what is marked. */
export function describe(data: Chess, played: number): string {
  const step = data.steps[played - 1];
  const count = step?.moves[1] ?? 0;
  const { board, turn } = data.game.positions[count]!;
  const side = (white: boolean): string => {
    const kinds = ORDER.flatMap((kind) => {
      const piece = (white ? kind : kind.toLowerCase()) as Piece;
      const squares = board.flatMap((there, square) => (there === piece && shows(data.part, square) ? [nameOf(square)] : []));
      if (squares.length === 0) return [];
      return [`${NAMED[kind]}${squares.length > 1 ? "s" : ""} ${squares.join(" ")}`];
    });
    return `${white ? "White" : "Black"}: ${kinds.join(", ") || "none"}`;
  };
  const title = data.title === "" ? "Chessboard" : data.title;
  const after = count === 0 ? "" : ` After ${data.game.moves[count - 1]!.caption}:`;
  const { files, ranks } = data.part;
  const whole = files[1] - files[0] === 7 && ranks[1] - ranks[0] === 7;
  const part = whole ? "" : ` Only ${nameOf(8 * ranks[0] + files[0])} to ${nameOf(8 * ranks[1] + files[1])} is shown.`;
  const marked = [...data.marks, ...(step?.marks ?? [])];
  const pointed = [...data.arrows, ...(step?.arrows ?? [])];
  const marks = marked.length === 0 ? "" : ` Marked: ${marked.map(({ square }) => nameOf(square)).join(" ")}.`;
  const arrows = pointed.length === 0 ? "" : ` Arrows: ${pointed.map(({ from, to }) => `${nameOf(from)} to ${nameOf(to)}`).join(", ")}.`;
  return `${title}.${after} ${turn === "w" ? "White" : "Black"} to move.${part} ${side(true)}. ${side(false)}.${marks}${arrows}`;
}
