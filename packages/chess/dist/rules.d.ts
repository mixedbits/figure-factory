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
    rook?: {
        from: number;
        to: number;
    };
}
export type Read = {
    ok: true;
    position: Position;
} | {
    ok: false;
    error: string;
};
export type Played = {
    ok: true;
    position: Position;
    fen: string;
    san: string;
    uci: string;
    move: Move;
} | {
    ok: false;
    error: string;
};
export declare const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export declare function nameOf(square: number): string;
/** The number of a square from its name, in either case; nothing for what is no square. */
export declare function squareOf(name: string): number | undefined;
/**
 * A position from FEN. The board alone is enough: White is then to move, and who may castle is taken from where the
 * kings and rooks stand. A right to castle, or a square to take en passant on, that the board rules out is dropped.
 */
export declare function readFen(text: string): Read;
export declare function writeFen(position: Position): string;
/** Whether the side to move is in check. */
export declare function inCheck(position: Position): boolean;
/** Why no move can be played from a position, or nothing when one can: moves need a king on each side. */
export declare function unplayable(position: Position): string | undefined;
/** The position after `move`, which must be one of the position's. */
export declare function after(position: Position, move: Move): Position;
/** Every legal move of a position with a king on each side. */
export declare function legalMoves(position: Position): Move[];
/** How many ways the next `depth` moves can go: what the published counts of move generators are compared with. */
export declare function perft(position: Position, depth: number): number;
/** A move as a chess engine writes it. */
export declare function uciOf(move: Move): string;
/** A move in standard algebraic notation; `legal` is every legal move of the position. */
export declare function sanOf(position: Position, move: Move, legal?: readonly Move[]): string;
/**
 * Plays a move written as SAN or as a chess engine writes it. The position is one read before or its FEN. A move that
 * can't be played, or could be one of two, is never guessed at: the answer says so, with what could be.
 */
export declare function play(from: Position | string, written: string): Played;
