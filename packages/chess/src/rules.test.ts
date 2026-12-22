import { describe, expect, it } from "vitest";
import { after, legalMoves, nameOf, perft, play, type Position, readFen, sanOf, squareOf, START, uciOf, writeFen } from "./rules.ts";

function at(fen: string): Position {
  const read = readFen(fen);
  if (!read.ok) throw new Error(read.error);
  return read.position;
}

/** Published counts (the Chess Programming Wiki's "Perft Results"): castling, pins, en passant and promotion. */
const COUNTS: [string, string, number[]][] = [
  ["the start", START, [20, 400, 8902, 197_281]],
  ["Kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97_862]],
  ["position 3, en passant and pins", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43_238]],
  ["position 4, promotion", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
  ["position 5", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62_379]],
  ["position 6", "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", [46, 2079, 89_890]],
];

describe("the rules", () => {
  for (const [name, fen, counts] of COUNTS) {
    it(`gives the published number of moves from ${name}`, { timeout: 30_000 }, () => {
      expect(counts.map((_, k) => perft(at(fen), k + 1))).toEqual(counts);
    });
  }

  it("reads and writes FEN, and names squares", () => {
    for (const [, fen] of COUNTS) expect(writeFen(at(fen))).toBe(fen);
    expect(writeFen(at("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR"))).toBe(START);
    for (let k = 0; k < 64; k++) expect(squareOf(nameOf(k))).toBe(k);
    expect([squareOf("a1"), squareOf("H8"), squareOf("i1"), squareOf("a9"), squareOf("")]).toEqual([0, 63, undefined, undefined, undefined]);
    // Rights and squares the board rules out are dropped, not believed.
    expect(writeFen(at("4k3/8/8/8/8/8/8/4K3 w KQkq e6 0 1"))).toBe("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
  });

  it("refuses what is not a position, saying what is wrong", () => {
    const wrong: [string, RegExp][] = [
      ["", /1 ranks/],
      ["8/8/8/8/8/8/8", /7 ranks/],
      ["9/8/8/8/8/8/8/8", /rank 8 that is no piece/],
      ["ppppppppp/8/8/8/8/8/8/8", /9 squares in rank 8/],
      ["8/8/8/44/8/7/8/8", /7 squares in rank 3/],
      ["8/8/8/8/8/8/8/8 x", /who is to move/],
      ["8/8/8/8/8/8/8/8 w Z", /castle/],
      ["8/8/8/8/8/8/8/8 w - e9", /en passant/],
      ["p".repeat(200_000), /longer/],
    ];
    for (const [fen, message] of wrong) {
      const read = readFen(fen);
      expect(read.ok ? "" : read.error, fen.slice(0, 40)).toMatch(message);
    }
  });

  it("plays a chess engine's moves and writes them as SAN", () => {
    let fen = START;
    const sans: string[] = [];
    for (const move of ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "g8f6", "e1g1", "f6e4"]) {
      const played = play(fen, move);
      if (!played.ok) throw new Error(played.error);
      expect(played.uci).toBe(move);
      sans.push(played.san);
      fen = played.fen;
    }
    expect(sans).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6", "O-O", "Nxe4"]);
    expect(fen).toBe("r1bqkb1r/pppp1ppp/2n5/1B2p3/4n3/5N2/PPPP1PPP/RNBQ1RK1 w kq - 0 5");
  });

  it("plays both ways of writing every legal move to the same place", () => {
    for (const [, fen] of COUNTS) {
      const position = at(fen);
      const legal = legalMoves(position);
      const sans = legal.map((move) => sanOf(position, move, legal));
      expect(new Set(sans).size).toBe(legal.length);
      legal.forEach((move, k) => {
        const result = writeFen(after(position, move));
        for (const written of [sans[k]!, uciOf(move)]) expect(play(position, written), written).toMatchObject({ ok: true, fen: result, san: sans[k] });
      });
    }
  });

  it("reads the ways people write a move", () => {
    const castle = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    for (const [fen, written, san] of [
      [castle, "0-0", "O-O"],
      [castle, "O-O-O!", "O-O-O"],
      [castle, "Rxh8+", "Rxh8+"],
      ["8/P6k/8/8/8/8/8/K7 w - - 0 1", "a8Q", "a8=Q"],
      ["8/P6k/8/8/8/8/8/K7 w - - 0 1", "a7a8n", "a8=N"],
      ["4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "exd6", "exd6"],
      [START, "Ng1-f3", "Nf3"],
      [START, "Nf3!?", "Nf3"],
      ["7k/8/8/8/8/8/8/KRR5 w - - 0 1", "Rc8#", "Rc8+"],
    ] as const) {
      const played = play(fen, written);
      expect(played.ok ? played.san : played.error, written).toBe(san);
    }
  });

  it("never guesses: a wrong move is refused with what could be played", () => {
    for (const [fen, written, message] of [
      [START, "Nf6", /"Nf6" can't be played by White here: their knight moves are Nc3, Na3, Nh3, Nf3/],
      [START, "Bc4", /no bishop of theirs can move/],
      [START, "Nf3                  Qxh7 nonsense", /is not a move/],
      [START, `Nf3${"!".repeat(30)}x`, /is not a move/],
      [START, "Nxf3", /can't be played by White/],
      [START, "exe4", /can't be played by White/],
      ["r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "Kg1", /their king moves are .*O-O/],
      [START, "O-O", /no king of theirs can move/],
      [START, "e2e5", /can't be played by White/],
      [START, "e7e5", /can't be played by White/],
      [START, "e4e5", /no piece on e4/],
      [START, "hello", /not a move/],
      [START, "", /not a move/],
      ["8/P6k/8/8/8/8/8/K7 w - - 0 1", "a8", /must say what the pawn becomes: a8=Q, a8=R, a8=B, a8=N/],
      ["7k/8/8/8/8/8/8/K1N3N1 w - - 0 1", "Ne2", /more than one move: Nce2, Nge2/],
      ["8/8/8/8/8/8/8/K7 w - - 0 1", "Kb1", /Black has no king/],
      ["R3k3/8/8/8/8/8/8/4K3 w - - 0 1", "Kd1", /Black is in check, and it isn't their move/],
      ["R5k1/5ppp/8/8/8/8/8/K7 b - - 0 1", "h6", /over, by checkmate/],
      ["7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", "Kg8", /over, by stalemate/],
      [START, "<img src=x onerror=alert(1)>", /^"[^<>&]*" is not a move/],
      ["x", "e4", /the position has 1 ranks/],
    ] as const) {
      const played = play(fen, written);
      expect(played.ok ? "" : played.error, `${fen} ${written}`).toMatch(message);
    }
    expect(play(START, "e4".repeat(1_000_000)).ok).toBe(false);
  });

  it("takes en passant only at once, and castles only through safe squares", () => {
    let fen = "4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1";
    for (const move of ["d5", "Kd2", "Kd7"]) {
      const played = play(fen, move);
      if (!played.ok) throw new Error(played.error);
      fen = played.fen;
    }
    expect(play(fen, "exd6").ok).toBe(false);
    expect(play("4kr2/8/8/8/8/8/8/4K2R w K - 0 1", "O-O").ok).toBe(false);
    expect(play("1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1", "O-O-O").ok).toBe(true);
    // The king can't take a square a rook sees through it.
    expect(play("3k4/8/8/8/r3K3/8/8/8 w - - 0 1", "Kf4").ok).toBe(false);
  });
});
