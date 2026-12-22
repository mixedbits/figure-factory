/**
 * The rules of chess (`figurefactory-chess/rules`): a position read from FEN and written as it, the legal moves of
 * one, and a move played as a person writes it (`Nf3`, `O-O`, `e8=Q+`) or as a chess engine does (`g1f3`, `e1g1`,
 * `e7e8q`). Nothing is drawn here and nothing is judged: it says what may be played, not what is good.
 *
 * A square is a number from 0 (`a1`) to 63 (`h8`), rank by rank; `nameOf` and `squareOf` turn it into its name and
 * back. This file imports nothing.
 */

export type Side = "w" | "b";
/** A piece as FEN writes it, a capital for White; or nothing. */
export type Piece = "P" | "N" | "B" | "R" | "Q" | "K" | "p" | "n" | "b" | "r" | "q" | "k";

export interface Position {
  /** The 64 squares from `a1`. */
  readonly board: readonly (Piece | undefined)[];
  readonly turn: Side;
  /** Who may still castle where: letters of `KQkq`, or none. */
  readonly castling: string;
  /** The square a pawn just passed over, where it may be taken. */
  readonly enPassant: number | undefined;
  readonly halfmoves: number;
  readonly fullmove: number;
}

export interface Move {
  from: number;
  to: number;
  piece: Piece;
  captured?: Piece;
  /** Where the captured piece stood, when that is not `to`: taken en passant. */
  capturedAt?: number;
  promotion?: "q" | "r" | "b" | "n";
  /** The rook's own move when this is castling. */
  rook?: { from: number; to: number };
}

export type Read = { ok: true; position: Position } | { ok: false; error: string };
export type Played = { ok: true; position: Position; fen: string; san: string; uci: string; move: Move } | { ok: false; error: string };

export const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const FILES = "abcdefgh";
const PIECES = "PNBRQKpnbrqk";
/** The longest FEN read: the longest there can be is under 100. */
const MOST_FEN = 120;
/** The most either count of moves goes to. */
const MOST_COUNT = 9999;

export function nameOf(square: number): string {
  return `${FILES[square & 7]}${(square >> 3) + 1}`;
}

/** The number of a square from its name, in either case; nothing for what is no square. */
export function squareOf(name: string): number | undefined {
  if (!/^[a-h][1-8]$/i.test(name)) return undefined;
  return FILES.indexOf(name[0]!.toLowerCase()) + 8 * (Number(name[1]) - 1);
}

function sideOf(piece: Piece): Side {
  return piece < "a" ? "w" : "b";
}

function other(side: Side): Side {
  return side === "w" ? "b" : "w";
}

// ---------------------------------------------------------------------------------------------------------------
// FEN

/** Each right to castle: its letter, where the king and the rook stand for it, and where they go. */
const CASTLES = [
  { letter: "K", side: "w", king: 4, rook: 7, kingTo: 6, rookTo: 5, clear: [5, 6] },
  { letter: "Q", side: "w", king: 4, rook: 0, kingTo: 2, rookTo: 3, clear: [3, 2, 1] },
  { letter: "k", side: "b", king: 60, rook: 63, kingTo: 62, rookTo: 61, clear: [61, 62] },
  { letter: "q", side: "b", king: 60, rook: 56, kingTo: 58, rookTo: 59, clear: [59, 58, 57] },
] as const;

function readBoard(text: string): (Piece | undefined)[] | string {
  const ranks = text.split("/");
  if (ranks.length !== 8) return `has ${ranks.length} ranks; a board has 8, from rank 8 down, with / between them`;
  const board = new Array<Piece | undefined>(64).fill(undefined);
  for (const [k, rank] of ranks.entries()) {
    const at = 7 - k;
    let file = 0;
    for (const letter of rank) {
      if (/[1-8]/.test(letter)) file += Number(letter);
      else if (PIECES.includes(letter)) {
        if (file < 8) board[8 * at + file] = letter as Piece;
        file += 1;
      } else return `has something in rank ${at + 1} that is no piece and no number of empty squares`;
    }
    if (file !== 8) return `has ${file} squares in rank ${at + 1}; a rank has 8`;
  }
  return board;
}

/**
 * A position from FEN. The board alone is enough: White is then to move, and who may castle is taken from where the
 * kings and rooks stand. A right to castle, or a square to take en passant on, that the board rules out is dropped.
 */
export function readFen(text: string): Read {
  if (text.length > MOST_FEN) return { ok: false, error: `is longer than a position in FEN can be (${MOST_FEN} characters)` };
  const fields = text.trim().split(/\s+/);
  const board = readBoard(fields[0]!);
  if (typeof board === "string") return { ok: false, error: board };
  const turn = (fields[1] ?? "w").toLowerCase();
  if (turn !== "w" && turn !== "b") return { ok: false, error: 'must say who is to move after the board: "w" or "b"' };
  const rights = fields[2] ?? "KQkq";
  if (!/^(?:-|[KQkq]{1,4})$/.test(rights)) return { ok: false, error: 'must say who may castle as letters of "KQkq", or "-"' };
  const castling = CASTLES.filter(({ letter, side, king, rook }) => rights.includes(letter) && board[king] === (side === "w" ? "K" : "k") && board[rook] === (side === "w" ? "R" : "r"))
    .map(({ letter }) => letter)
    .join("");
  const passed = fields[3] ?? "-";
  let enPassant = squareOf(passed);
  if (enPassant === undefined && passed !== "-") return { ok: false, error: 'must give the square to take en passant on, such as "e3", or "-"' };
  if (enPassant !== undefined && !passedOver(board, turn, enPassant)) enPassant = undefined;
  const count = (field: string | undefined, least: number): number => (field !== undefined && /^\d+$/.test(field) ? Math.max(least, Math.min(MOST_COUNT, Number(field))) : least);
  return { ok: true, position: { board, turn, castling, enPassant, halfmoves: count(fields[4], 0), fullmove: count(fields[5], 1) } };
}

/** Whether a pawn of the side that just moved can have passed over `square` with its last move. */
function passedOver(board: readonly (Piece | undefined)[], turn: Side, square: number): boolean {
  const [rank, ahead, pawn] = turn === "w" ? [5, -8, "p"] : [2, 8, "P"];
  return square >> 3 === rank && board[square] === undefined && board[square + (ahead as number)] === pawn && board[square - (ahead as number)] === undefined;
}

export function writeFen(position: Position): string {
  const ranks: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let text = "";
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = position.board[8 * rank + file];
      if (piece === undefined) {
        empty += 1;
        continue;
      }
      text += (empty > 0 ? String(empty) : "") + piece;
      empty = 0;
    }
    ranks.push(text + (empty > 0 ? String(empty) : ""));
  }
  const passed = position.enPassant === undefined ? "-" : nameOf(position.enPassant);
  return `${ranks.join("/")} ${position.turn} ${position.castling || "-"} ${passed} ${position.halfmoves} ${position.fullmove}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Moves

const STRAIGHT = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
const DIAGONAL = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
const AROUND = [...STRAIGHT, ...DIAGONAL] as const;
const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const;
const PROMOTIONS = ["q", "r", "b", "n"] as const;

/** The square `files` to the right of `square` and `ranks` up, or nothing off the board. */
function step(square: number, files: number, ranks: number): number | undefined {
  const file = (square & 7) + files;
  const rank = (square >> 3) + ranks;
  return file < 0 || file > 7 || rank < 0 || rank > 7 ? undefined : 8 * rank + file;
}

type Board = readonly (Piece | undefined)[];

function pieceOf(side: Side, kind: string): Piece {
  return (side === "w" ? kind.toUpperCase() : kind) as Piece;
}

/** Whether a piece of `by` attacks `square`. */
function attacked(board: Board, square: number, by: Side): boolean {
  const pawnFrom = by === "w" ? -1 : 1;
  const stands = (files: number, ranks: number, kind: string): boolean => {
    const at = step(square, files, ranks);
    return at !== undefined && board[at] === pieceOf(by, kind);
  };
  if (stands(-1, pawnFrom, "p") || stands(1, pawnFrom, "p")) return true;
  if (JUMPS.some(([files, ranks]) => stands(files, ranks, "n"))) return true;
  if (AROUND.some(([files, ranks]) => stands(files, ranks, "k"))) return true;
  for (const [ways, kind] of [[STRAIGHT, "r"], [DIAGONAL, "b"]] as const) {
    for (const [files, ranks] of ways) {
      let at = step(square, files, ranks);
      while (at !== undefined && board[at] === undefined) at = step(at, files, ranks);
      if (at !== undefined && (board[at] === pieceOf(by, kind) || board[at] === pieceOf(by, "q"))) return true;
    }
  }
  return false;
}

/** Whether the side to move is in check. */
export function inCheck(position: Position): boolean {
  const king = position.board.indexOf(pieceOf(position.turn, "k"));
  return king !== -1 && attacked(position.board, king, other(position.turn));
}

/** Why no move can be played from a position, or nothing when one can: moves need a king on each side. */
export function unplayable(position: Position): string | undefined {
  for (const [king, side] of [["K", "White"], ["k", "Black"]] as const) {
    const kings = position.board.filter((piece) => piece === king).length;
    if (kings !== 1) return `${side} has ${kings === 0 ? "no king" : `${kings} kings`}`;
  }
  if (inCheck({ ...position, turn: other(position.turn) })) return `${position.turn === "w" ? "Black" : "White"} is in check, and it isn't their move`;
  if (position.board.some((piece, square) => (piece === "P" || piece === "p") && (square < 8 || square > 55))) return "a pawn stands on the first or the last rank";
  return undefined;
}

/** Every move by how the pieces go, before asking whether it leaves the king in check. */
function candidates(position: Position): Move[] {
  const { board, turn } = position;
  const moves: Move[] = [];
  const add = (from: number, to: number, piece: Piece): void => {
    const captured = board[to];
    moves.push(captured === undefined ? { from, to, piece } : { from, to, piece, captured });
  };
  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (piece === undefined || sideOf(piece) !== turn) continue;
    const kind = piece.toLowerCase();
    if (kind === "p") {
      pawnMoves(position, from, piece, moves);
      continue;
    }
    const ways = kind === "n" ? JUMPS : kind === "r" ? STRAIGHT : kind === "b" ? DIAGONAL : AROUND;
    const slides = kind !== "n" && kind !== "k";
    for (const [files, ranks] of ways) {
      let to = step(from, files, ranks);
      while (to !== undefined) {
        const there = board[to];
        if (there === undefined || sideOf(there) !== turn) add(from, to, piece);
        if (!slides || there !== undefined) break;
        to = step(to, files, ranks);
      }
    }
  }
  for (const castle of CASTLES) {
    if (castle.side !== turn || !position.castling.includes(castle.letter)) continue;
    if (castle.clear.some((square) => board[square] !== undefined)) continue;
    // The king is not in check, and passes over no attacked square; where it lands is asked of every move.
    if (attacked(board, castle.king, other(turn)) || attacked(board, castle.rookTo, other(turn))) continue;
    moves.push({ from: castle.king, to: castle.kingTo, piece: pieceOf(turn, "k"), rook: { from: castle.rook, to: castle.rookTo } });
  }
  return moves;
}

function pawnMoves(position: Position, from: number, piece: Piece, moves: Move[]): void {
  const { board, turn, enPassant } = position;
  const up = turn === "w" ? 1 : -1;
  const [home, last] = turn === "w" ? [1, 7] : [6, 0];
  const add = (move: Move): void => {
    if (move.to >> 3 !== last) moves.push(move);
    else for (const promotion of PROMOTIONS) moves.push({ ...move, promotion });
  };
  const ahead = step(from, 0, up);
  if (ahead !== undefined && board[ahead] === undefined) {
    add({ from, to: ahead, piece });
    const further = from >> 3 === home ? step(ahead, 0, up) : undefined;
    if (further !== undefined && board[further] === undefined) add({ from, to: further, piece });
  }
  for (const files of [-1, 1]) {
    const to = step(from, files, up);
    if (to === undefined) continue;
    const captured = board[to];
    if (captured !== undefined && sideOf(captured) !== turn) add({ from, to, piece, captured });
    else if (to === enPassant) add({ from, to, piece, captured: pieceOf(other(turn), "p"), capturedAt: to - 8 * up });
  }
}

/** The position after `move`, which must be one of the position's. */
export function after(position: Position, move: Move): Position {
  const board = position.board.slice();
  const { from, to, piece } = move;
  board[from] = undefined;
  if (move.capturedAt !== undefined) board[move.capturedAt] = undefined;
  board[to] = move.promotion === undefined ? piece : pieceOf(position.turn, move.promotion);
  if (move.rook !== undefined) {
    board[move.rook.to] = board[move.rook.from];
    board[move.rook.from] = undefined;
  }
  let castling = position.castling;
  // A king or a rook that moves, or a rook that is taken, ends the rights that needed it where it was.
  if (castling !== "") for (const { letter, king, rook } of CASTLES) if ([from, to].some((square) => square === king || square === rook)) castling = castling.replace(letter, "");
  const pawn = piece === "P" || piece === "p";
  return {
    board,
    turn: other(position.turn),
    castling,
    enPassant: pawn && Math.abs(to - from) === 16 ? (from + to) / 2 : undefined,
    halfmoves: pawn || move.captured !== undefined ? 0 : Math.min(MOST_COUNT, position.halfmoves + 1),
    fullmove: Math.min(MOST_COUNT, position.fullmove + (position.turn === "b" ? 1 : 0)),
  };
}

/** Every legal move of a position with a king on each side. */
export function legalMoves(position: Position): Move[] {
  return candidates(position).filter((move) => !inCheck({ ...after(position, move), turn: position.turn }));
}

/** How many ways the next `depth` moves can go: what the published counts of move generators are compared with. */
export function perft(position: Position, depth: number): number {
  if (depth <= 0) return 1;
  const moves = legalMoves(position);
  if (depth === 1) return moves.length;
  return moves.reduce((sum, move) => sum + perft(after(position, move), depth - 1), 0);
}

// ---------------------------------------------------------------------------------------------------------------
// Moves as they are written

/** A move as a chess engine writes it. */
export function uciOf(move: Move): string {
  return `${nameOf(move.from)}${nameOf(move.to)}${move.promotion ?? ""}`;
}

/** A move in standard algebraic notation; `legal` is every legal move of the position. */
export function sanOf(position: Position, move: Move, legal: readonly Move[] = legalMoves(position)): string {
  const next = after(position, move);
  const sign = !inCheck(next) ? "" : legalMoves(next).length === 0 ? "#" : "+";
  return plainSan(move, legal) + sign;
}

function plainSan(move: Move, legal: readonly Move[]): string {
  if (move.rook !== undefined) return move.rook.from > move.from ? "O-O" : "O-O-O";
  const kind = move.piece.toUpperCase();
  const takes = move.captured === undefined ? "" : "x";
  const to = nameOf(move.to);
  if (kind === "P") return `${takes === "" ? "" : FILES[move.from & 7]}${takes}${to}${move.promotion === undefined ? "" : `=${move.promotion.toUpperCase()}`}`;
  const rivals = legal.filter((each) => each.piece === move.piece && each.to === move.to && each.from !== move.from);
  let which = "";
  if (rivals.length > 0) {
    if (!rivals.some((each) => (each.from & 7) === (move.from & 7))) which = FILES[move.from & 7]!;
    else if (!rivals.some((each) => each.from >> 3 === move.from >> 3)) which = String((move.from >> 3) + 1);
    else which = nameOf(move.from);
  }
  return `${kind}${which}${takes}${to}`;
}

const CASTLING = /^[O0o]-?[O0o](-?[O0o])?$/;
/** The longest a move is written: more is no move, and is not cut down to one. */
const MOST_WRITTEN = 20;
const WRITTEN = /^([KQRBN])?([a-h])?([1-8])?([x:-])?([a-h][1-8])(?:=?\(?([QRBNqrbn])\)?)?$/;
const NAMES: Readonly<Record<string, string>> = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };
/** The most moves an answer names. */
const MOST_NAMED = 12;

function named(moves: readonly Move[], legal: readonly Move[]): string {
  const all = [...new Set(moves.map((move) => plainSan(move, legal)))];
  return all.slice(0, MOST_NAMED).join(", ") + (all.length > MOST_NAMED ? "…" : "");
}

/**
 * Plays a move written as SAN or as a chess engine writes it. The position is one read before or its FEN. A move that
 * can't be played, or could be one of two, is never guessed at: the answer says so, with what could be.
 */
export function play(from: Position | string, written: string): Played {
  let position: Position;
  if (typeof from === "string") {
    const read = readFen(from);
    if (!read.ok) return { ok: false, error: `the position ${read.error}` };
    position = read.position;
  } else position = from;
  const why = unplayable(position);
  if (why !== undefined) return { ok: false, error: `no move can be played from here: ${why}` };
  const legal = legalMoves(position);
  const given = written.trim();
  const text = given.slice(0, MOST_WRITTEN).replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[+#!?=\u00b1\u2213\u2a72\u2a71\u25a1\u221e]+$/, "");
  const shown = `"${text.replace(/[^\x21-\x7e]|["<>&]/g, " ")}"`;
  const side = position.turn === "w" ? "White" : "Black";
  if (given.length <= MOST_WRITTEN && legal.length === 0) return { ok: false, error: `${shown} can't be played: the game is over, by ${inCheck(position) ? "checkmate" : "stalemate"}` };
  const castling = CASTLING.exec(text);
  let fitting: Move[];
  let kind = "K";
  if (castling !== null) {
    const queens = castling[1] !== undefined;
    fitting = legal.filter((move) => move.rook !== undefined && move.rook.from > move.from !== queens);
  } else {
    const parts = given.length > MOST_WRITTEN ? null : WRITTEN.exec(text);
    if (parts === null) return { ok: false, error: `${shown} is not a move: write one as Nf3, exd5, O-O or e8=Q, or as g1f3` };
    const [, letter, file, rank, sign, to, promotion] = parts;
    // From square to square says which piece it is; a square alone is a pawn's move.
    const bySquares = letter === undefined && file !== undefined && rank !== undefined;
    const start = bySquares ? position.board[squareOf(file + rank)!] : undefined;
    kind = letter ?? (bySquares ? (start?.toUpperCase() ?? "P") : "P");
    if (bySquares && start === undefined) return { ok: false, error: `${shown} can't be played: there is no piece on ${file}${rank}` };
    fitting = legal.filter(
      (move) =>
        nameOf(move.to) === to &&
        // Castling is written O-O, or from the king's square; Kg1 is a step to the next square.
        (bySquares || (move.piece.toUpperCase() === kind && move.rook === undefined)) &&
        // A move written as taking something takes something: written so where nothing is, it was meant for another board.
        ((sign !== "x" && sign !== ":") || move.captured !== undefined) &&
        (file === undefined || FILES[move.from & 7] === file) &&
        (rank === undefined || String((move.from >> 3) + 1) === rank),
    );
    const promotes = fitting.some((move) => move.promotion !== undefined);
    if (promotes && promotion === undefined) return { ok: false, error: `${shown} must say what the pawn becomes: ${named(fitting, legal)}` };
    if (promotion !== undefined) fitting = fitting.filter((move) => move.promotion === promotion.toLowerCase());
  }
  if (fitting.length > 1) return { ok: false, error: `${shown} could be more than one move: ${named(fitting, legal)}` };
  const move = fitting[0];
  if (move === undefined) {
    const could = legal.filter((each) => each.piece.toUpperCase() === kind);
    const instead = could.length === 0 ? `no ${NAMES[kind]} of theirs can move` : `their ${NAMES[kind]} moves are ${named(could, legal)}`;
    return { ok: false, error: `${shown} can't be played by ${side} here: ${instead}` };
  }
  const next = after(position, move);
  return { ok: true, position: next, fen: writeFen(next), san: sanOf(position, move, legal), uci: uciOf(move), move };
}
