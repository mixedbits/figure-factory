import { readdirSync, readFileSync } from "node:fs";
import { createFigures, type renderFigure, WRITTEN_SVG } from "figurefactory";
import { describe, expect, it } from "vitest";
import { chess } from "./index.ts";
import { after, legalMoves, nameOf, play, readFen, START, uciOf } from "./rules.ts";

const figures = createFigures({ kinds: [chess] });

function drawn(spec: unknown, options?: Parameters<typeof renderFigure>[1]) {
  const result = figures.renderFigure(spec, options);
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

/** The board a still shows, read back from where each piece that is seen was drawn and moved to: FEN's first field. */
function boardIn(result: ReturnType<typeof drawn>): string {
  const board = new Map<string, string>();
  for (const [, outer, piece, x, y] of result.svg.matchAll(/<g data-k="[pq]\d+"([^>]*)><use href="#[^"]*-([wb][A-Z])" transform="translate\(([\d.]+) ([\d.]+)\)/g)) {
    if (outer!.includes('display="none"')) continue;
    expect(outer).not.toContain("opacity");
    const moved = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(outer!);
    const [at, up] = [Number(x) + Number(moved?.[1] ?? 0), Number(y) + Number(moved?.[2] ?? 0)];
    const square = Object.entries(result.places!).find(([, box]) => Math.abs(box.x - at) < 0.2 && Math.abs(box.y - up) < 0.2)?.[0];
    expect(square, `${piece} at ${at} ${up}`).toBeDefined();
    expect(board.has(square!), `two pieces on ${square}`).toBe(false);
    board.set(square!, piece![0] === "w" ? piece![1]! : piece![1]!.toLowerCase());
  }
  return [8, 7, 6, 5, 4, 3, 2, 1].map((rank) => [..."abcdefgh"].map((file) => board.get(`${file}${rank}`) ?? "1").join("").replace(/1+/g, (run) => String(run.length))).join("/");
}

function boardsOf(moves: string, start = START): string[] {
  let fen = start;
  return moves.split(" ").map((move) => {
    const played = play(fen, move);
    if (!played.ok) throw new Error(played.error);
    fen = played.fen;
    return fen.split(" ")[0]!;
  });
}

const OPERA = "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#";
const GAMES: [string, string, string?][] = [
  ["the Opera Game", OPERA],
  ["en passant", "e4 a6 e5 d5 exd6 exd6"],
  ["a promotion that takes, and the new queen moving on", "bxa8=Q Kd7 Qxb8 Kc6 Qb3", "rn2k3/1P6/8/8/8/8/8/4K3 w - - 0 1"],
  ["promotion to a knight, which is then taken", "a8=N Kb7 Kd1 Kxa8", "8/P1k5/8/8/8/8/8/4K3 w - - 0 1"],
  ["castling on both sides", "O-O O-O-O", "r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1"],
];

describe("moves played in steps", () => {
  it("shows an opening from two lines", () => {
    const script = 'chess "The Ruy Lopez"\nmoves "e4 e5 Nf3 Nc6 Bb5"';
    expect(script.length).toBeLessThan(60);
    const result = drawn(script);
    expect(result.notes).toEqual([]);
    expect(result.timeline!.steps.map(({ c }) => c)).toEqual(["1. e4", "1… e5", "2. Nf3", "2… Nc6", "3. Bb5"]);
    expect(result.svg).toContain("After 3. Bb5: Black to move.");
    expect(boardIn(result)).toBe("r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R");
  });

  for (const [name, moves, start] of GAMES) {
    it(`has each piece where the rules put it after every step: ${name}`, () => {
      const boards = boardsOf(moves, start);
      const setup = start === undefined ? "" : `\nposition "${start}"`;
      for (const view of ["", "\nview black"]) {
        const script = `chess${setup}${view}\nmoves "${moves}"`;
        expect(boardIn(drawn(script, { step: 0 }))).toBe((start ?? START).split(" ")[0]);
        boards.forEach((board, k) => expect(boardIn(drawn(script, { step: k + 1 })), `step ${k + 1}`).toBe(board));
        expect(boardIn(drawn(script))).toBe(boards.at(-1));
      }
      // The same in one step, where a piece may move more than once and be taken.
      const once = drawn(`chess${setup}\nstep "All of it" moves="${moves}"`);
      expect(once.timeline!.steps).toHaveLength(1);
      expect(boardIn(once)).toBe(boards.at(-1));
    });
  }

  it("follows random games to the same board as the rules", () => {
    let seed = 7;
    const random = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
    for (let game = 0; game < 40; game++) {
      const read = readFen(START);
      if (!read.ok) throw new Error(read.error);
      let position = read.position;
      const moves: string[] = [];
      for (let k = 0; k < 40; k++) {
        const legal = legalMoves(position);
        if (legal.length === 0) break;
        const played = play(position, uciOf(legal[random(legal.length)]!));
        if (!played.ok) throw new Error(played.error);
        moves.push(random(2) === 0 ? played.san : played.uci);
        position = played.position;
      }
      const result = drawn(`chess\nmoves "${moves.join(" ")}"`);
      expect(result.notes).toEqual([]);
      expect(boardIn(result), moves.join(" ")).toBe(boardsOf(moves.join(" ")).at(-1));
    }
  });

  it("moves each piece as it goes in the game", () => {
    const cell = 60;
    /** The offsets each piece passes in a step, by its key. */
    const ways = (script: string, step = 0): Record<string, number[][]> => {
      const poses = drawn(script).timeline!.steps[step]!.a.filter(([kind]) => kind === 1);
      return Object.fromEntries(poses.map((action) => [action[1], Array.from({ length: (action.length - 7) / 5 }, (_, k) => [Number(action[7 + 5 * k]) / cell, Number(action[8 + 5 * k]) / cell])]));
    };
    expect(ways('chess\nmoves "Nf3"')).toEqual({ p6: [[0, -1], [0, -2], [-1, -2]] });
    expect(ways('chess\nmoves "Nf3"\nview black')).toEqual({ p6: [[0, 1], [0, 2], [1, 2]] });
    expect(ways('chess\nposition "4k3/8/8/8/8/8/8/B3K3"\nmoves "Bg7"')).toEqual({ p0: [[6, -6]] });
    // The king goes, and then the rook.
    const castle = drawn('chess\nposition "4k3/8/8/8/8/8/8/4K2R w K - 0 1"\nmoves "O-O"').timeline!.steps[0]!.a.filter(([kind]) => kind === 1);
    expect(castle.map(([, key]) => key)).toEqual(["p4", "p7"]);
    expect(Number(castle[1]![2])).toBeGreaterThanOrEqual(Number(castle[0]![2]) + Number(castle[0]![3]));
    // What is taken goes as the other arrives, not before.
    const takes = drawn('chess\nposition "4k3/8/8/8/8/8/r7/R3K3 w - - 0 1"\nmoves "Rxa2"').timeline!.steps[0]!.a;
    const [slide, gone] = [takes.find(([kind]) => kind === 1)!, takes.find(([kind, key]) => kind === 0 && key === "p8")!];
    expect(Number(gone[2])).toBeGreaterThan(Number(slide[2]) + Number(slide[3]) / 4);
    expect(Number(gone[2])).toBeLessThan(Number(slide[2]) + Number(slide[3]));
  });

  it("tints the last move, marks a check, and points at things for one step", () => {
    const script = 'chess\nmoves "e4 f6"\nstep "Check" moves="Qh5+" arrow="h5>e8" mark="e8 h5" color=blue\nstep "The only answer" moves=g6\nstep "Look" arrow="g6>h5"';
    const seen = (step: number): string[] => [...drawn(script, { step }).svg.matchAll(/<g data-k="([tcma][0-9x]+)"(?![^>]*display="none")/g)].map(([, key]) => key!).sort();
    expect([0, 1, 2, 3, 4, 5].map(seen)).toEqual([[], ["t0"], ["t1"], ["a2x0", "c2", "m2", "t2"], ["t3"], ["a4x0", "t3"]]);
    expect(drawn(script).timeline!.steps.map(({ c }) => c)).toEqual(["1. e4", "1… f6", "Check", "The only answer", "Look"]);
  });

  it("is written back as it was read, whatever way the moves were written", () => {
    const script = 'chess\nstep "Castles" moves="8. O-O" color=red mark="g1"\nmoves "1. e2e4 {best by test} e7e5 2.Ng1-f3 (2. f4 exf4) Nc6!? 3. Bb5 a6 4. Ba4 Nf6 5. d3 d6 6.c3 g6 7. h3 Bg7 *"';
    const read = figures.normalise(script);
    if (!read.ok) throw new Error(read.errors.join());
    expect(read.warnings).toEqual([]);
    expect(read.spec["moves"]).toBe("e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 d3 d6 c3 g6 h3 Bg7");
    expect(read.spec["steps"]).toEqual([{ caption: "Castles", moves: "O-O", mark: "g1", color: "red" }]);
    expect(figures.checkSpec(read.spec)).toEqual([]);
    const written = figures.formatSpec(script);
    expect(written.ok && figures.normalise(written.text)).toEqual(read);
    expect(drawn(read.spec, { id: "a" }).svg).toBe(drawn(script, { id: "a" }).svg);
  });

  it("stops at a move that can't be played, says why, and draws the board up to it", () => {
    for (const [rows, message, moves] of [
      ['moves "e4 e5 Nf6 Nc6"', /^moves: "Nf6" can't be played by White here: their knight moves are .*\(at move 2\.\); the board is drawn up to there/, 2],
      ['moves "e4 e5 Bb5 O-O"', /"O-O" can't be played by Black/, 3],
      ['moves "Zf3"', /"Zf3" is not a move/, 0],
      ['position "4k3/8/8/8/8/8/8/K1N3N1 w - - 0 1"\nmoves "Ne2"', /could be more than one move: Nce2, Nge2/, 0],
      ['position "8/8/8/3N4/8/8/8/8"\nmoves "Nf6"', /no move can be played from here: White has no king/, 0],
      ['step "A" moves="e4 e4" arrow="e2>e4"\nstep "B" moves=d4', /^steps\[0\]\.moves: "e4" can't be played by Black/, 1],
    ] as const) {
      const result = drawn(`chess\n${rows}`);
      expect(result.mustFix, rows).toHaveLength(1);
      expect(result.mustFix[0], rows).toMatch(message);
      const played = result.timeline?.steps.flatMap(({ a }) => a.filter(([kind]) => kind === 1)).length ?? 0;
      expect(played, rows).toBe(moves);
    }
  });

  it("never plays a piece of a move, nor skips over what it can't read", () => {
    const both = "r3k2r/pppq1ppp/8/8/8/8/PPPQ1PPP/R3K2R w KQkq - 0 10";
    expect(figures.normalise({ type: "chess", position: both, moves: ["10. Qe2+ Qe7 11. O-O-O"] })).toMatchObject({ ok: true, spec: { moves: "Qe2+ Qe7 O-O-O" }, warnings: [] });
    // The limit falls inside the castling, whose first half is another move.
    const comment = `{${"x".repeat(2000 - 'Qe2+ Qe7 O-O'.length - 3)}} `;
    const cut = drawn({ type: "chess", position: both, moves: `${comment}Qe2+ Qe7 O-O-O` });
    expect(cut.timeline!.steps.map(({ c }) => c)).toEqual(["10. Qe2+", "10… Qe7"]);
    expect(cut.mustFix.join()).toMatch(/longer than 2000 characters/);
    for (const [spec, steps] of [
      [{ moves: ["e4", "e5", { san: "Nf3" }, "Nc6"] }, 2],
      [{ moves: 5 }, 0],
      [{ moves: "e4 {good e5 Nf3" }, 1],
      [{ moves: "e4 (d4 e5 Nf3" }, 1],
      [{ moves: [`e4${" ".repeat(1998)}`, "e5", "Nf3"] }, 1],
      [{ moves: { a: 1 } }, 0],
      [{ steps: "e4 e5" }, 0],
      [{ steps: [{ caption: "A", moves: 5 }] }, 1],
    ] as const) {
      const result = drawn({ type: "chess", ...spec });
      expect(result.mustFix, JSON.stringify(spec)).toHaveLength(1);
      expect(result.mustFix[0]).not.toMatch(/can't be played/);
      expect(result.timeline?.steps.length ?? 0).toBe(steps);
    }
    expect(drawn({ type: "chess", steps: { moves: "e4" } }).timeline!.steps).toHaveLength(1);
  });

  it("needs no quotes round one move or one arrow", () => {
    const read = figures.normalise('chess\nposition "6k1/P4ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"\narrow d1>d8\nmoves a8=Q#\nmark d8');
    expect(read).toMatchObject({ ok: true, spec: { moves: "a8=Q#", arrows: [{ squares: "d1>d8" }] }, warnings: [] });
    expect(figures.normalise('chess\nposition "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"\nstep Mate moves=Rd8# arrow=d8>g8')).toMatchObject({ ok: true, spec: { steps: [{ caption: "Mate", moves: "Rd8#", arrow: "d8>g8" }] } });
  });

  it("reads past what a written game has beside its moves", () => {
    for (const [moves, sans] of [
      ["1. e4 (1. d4 (1. c4 e5) d5 {x (y}) e5 2. Nf3 1–0", "e4 e5 Nf3"],
      ["e4 (see game 3) e5 Nf3", "e4 e5 Nf3"],
      ["1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4 (see 12)) 2. Nf3", "e4 e5 Nf3"],
      ["1) e4 e5 2) Nf3 ± Nc6 3) Bb5= a6∞ $14", "e4 e5 Nf3 Nc6 Bb5 a6"],
      ["1.e4 e5 2.Nf3 Nf6 3.Bc4 Bc5 4.O–O", "e4 e5 Nf3 Nf6 Bc4 Bc5 O-O"],
    ]) expect(figures.normalise({ type: "chess", moves }), moves).toMatchObject({ ok: true, spec: { moves: sans }, warnings: [] });
    expect(drawn('chess\nposition "4k3/8/8/8/8/8/8/4K2R w K - 0 1000"\nmoves "1000. O-O"').notes).toEqual([]);
  });

  it("groups a long game by itself, a whole move or more to a step", () => {
    const shuffle = (count: number): string => Array.from({ length: count }, (_, k) => ["Nf3", "Nf6", "Ng1", "Ng8"][k % 4]).join(" ");
    const captions = (script: string): string[] => {
      const result = drawn(script);
      expect(result.notes).toEqual([]);
      return result.timeline!.steps.map(({ c }) => c);
    };
    expect(captions(`chess\nmoves "${shuffle(40)}"`)).toHaveLength(40);
    const long = captions(`chess\nmoves "${shuffle(74)}"`);
    expect(long).toHaveLength(37);
    expect(long.slice(0, 2)).toEqual(["1. Nf3 Nf6", "2. Ng1 Ng8"]);
    expect(captions(`chess\nmoves "${shuffle(200)}"`)).toHaveLength(34);
    // Room is left for the steps beside it, and the moves are all played.
    const beside = drawn(`chess\nmoves "${shuffle(60)}"\n${'step "Look" mark=e4\n'.repeat(15)}`);
    expect(beside.timeline!.steps).toHaveLength(15 + 15);
    expect(beside.svg).toContain("After 30… Ng8");
    // No room is kept for steps that are empty or never reached, and one step alone, without a list, has its own.
    expect(drawn({ type: "chess", moves: shuffle(38), steps: [{ caption: "A" }, {}, {}, {}] }).timeline!.steps).toHaveLength(39);
    const wrong = drawn({ type: "chess", moves: `${shuffle(38)} Ke5`, steps: Array.from({ length: 20 }, () => ({ caption: "A" })) });
    expect(wrong.timeline!.steps).toHaveLength(38);
    const alone = drawn({ type: "chess", moves: shuffle(80), steps: { caption: "Look" } });
    expect(alone.notes).toEqual([]);
    expect(alone.timeline!.steps.at(-1)!.c).toBe("Look");
    const black = captions(`chess\nposition "rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1"\nmoves "Nf6 ${"Ng1 Ng8 Nf3 Nf6 ".repeat(11)}"`);
    expect(black.slice(0, 2)).toEqual(["1… Nf6", "2. Ng1 Ng8"]);
    expect(black).toHaveLength(23);
  });

  it("keeps a caption whole up to its limit, in the player and in panels, and says when one is cut", () => {
    const words = (count: number): string => `${"word ".repeat(count)}end`;
    const kept = drawn({ type: "chess", steps: [{ caption: words(60), moves: "e4" }] }, { stepsAsPanels: true });
    expect(kept.notes).toEqual([]);
    expect(kept.svg).toContain("end</text>");
    expect(drawn({ type: "chess", steps: [{ caption: words(60), moves: "e4" }] }).timeline!.steps[0]!.c).toBe(words(60));
    expect(drawn({ type: "chess", steps: [{ caption: "And then…", moves: "e4" }] }).notes).toEqual([]);
    expect(drawn({ type: "chess", steps: [{ caption: `a${" ".repeat(330)}b…`, moves: "e4" }] }).notes).toEqual([]);
    // Panels say so where one doesn't fit: a word longer than a line, or text without spaces.
    expect(drawn({ type: "chess", steps: [{ caption: "国".repeat(100), moves: "e4" }] }, { stepsAsPanels: true }).advice.join()).toMatch(/captions of \(a\) are cut/);
    const cut = drawn({ type: "chess", steps: [{ caption: words(70), moves: "e4" }] });
    expect(cut.mustFix).toEqual([]);
    expect(cut.advice.join()).toMatch(/steps\[0\]\.caption: is longer than the 320 characters/);
  });

  it("draws forty moves in one step, castling among them", () => {
    const shuffle = "Rab1 Rab8 Ra1 Ra8 ".repeat(9);
    const result = drawn(`chess\nposition "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"\nstep "All" moves="O-O Ke7 ${shuffle}Rab1 Rab8"`);
    expect(result.notes).toEqual([]);
    expect(boardIn(result)).toBe("1r5r/4k3/8/8/8/8/8/1R3RK1");
  });

  it("draws steps that change nothing in what is shown", () => {
    for (const rows of ['squares "a5 c6"\nmoves "e4 e5"', 'squares "a3 h6"\nstep "The middle is empty"', 'position "8/8/8/8/8/8/8/8"\nstep "An empty board"']) {
      const result = drawn(`chess\n${rows}`);
      expect(result.notes, rows).toEqual([]);
      expect(result.timeline!.steps.length).toBeGreaterThan(0);
    }
    // A piece that only passes through the part is seen passing.
    expect(drawn('chess\nposition "7k/8/8/8/8/8/K7/R7 w - - 0 1"\nsquares "c1 f3"\nmoves "Rh1+"').svg).toContain('data-k="p0"');
  });

  it("says in words how the board is after the step drawn", () => {
    const label = (step?: number): string => /aria-label="([^"]*)"/.exec(drawn('chess\nmoves "e4 e5"\nstep "Look" arrow="g1>f3"', step === undefined ? {} : { step }).svg)![1]!;
    expect(label(0)).toMatch(/^Chessboard\. White to move\./);
    expect(label(1)).toMatch(/After 1\. e4: Black to move\..*pawns a2 b2 c2 d2 f2 g2 h2 e4/);
    expect(label(1)).not.toContain("Arrows");
    expect(label()).toMatch(/After 1… e5: White to move\..*Arrows: g1 to f3\.$/);
  });

  it("shows a part of the board, with pieces coming into it and leaving it", () => {
    const script = 'chess\nposition "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"\nsquares "e4 h8"\nmoves "Ra8 Kf7 Rh8 Kg6 Rh1"';
    const { svg, notes } = drawn(script);
    expect(notes).toEqual([]);
    expect(svg).toContain("<clipPath");
    // The rook, which starts outside, is drawn; the white king, which never comes, is not.
    expect(svg).toContain('data-k="p0"');
    expect(svg).not.toContain('data-k="p4"');
  });

  it("is drawn as panels, a board a step", () => {
    const { svg, notes } = drawn('chess "T"\nmoves "e4 e5 Nf3"\nstep "Out" moves=Nc6 arrow="c6>e5"', { stepsAsPanels: true });
    expect(notes).toEqual([]);
    expect(svg).toContain("(d)");
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("hostile and very long games", () => {
  it("are held to the limits, quickly", () => {
    const shuffle = "Nf3 Nf6 Ng1 Ng8 ".repeat(200);
    for (const [spec, message] of [
      [`chess\nmoves "${shuffle.slice(0, 1990)}"`, /more moves than a figure has room for/],
      [{ type: "chess", steps: Array.from({ length: 100 }, () => ({ moves: "Nf3 Nf6 Ng1 Ng8" })) }, /more than the 40 a figure plays/],
      [{ type: "chess", steps: Array.from({ length: 40 }, () => ({ moves: "Nf3 Nf6 Ng1 Ng8 ".repeat(9) })) }, /200 in all/],
    ] as const) {
      const started = performance.now();
      const result = drawn(spec);
      expect(performance.now() - started).toBeLessThan(600);
      expect(result.mustFix.join()).toMatch(message);
      expect(result.timeline!.steps.length).toBeLessThanOrEqual(40);
      expect(result.svg.length).toBeLessThan(250_000);
    }
    const words: unknown[] = ["{".repeat(200_000), "(".repeat(200_000), "1.".repeat(90_000), "1. ".repeat(60_000), "e4\u0000", '"><script>alert(1)</script>', { toString: 1 }, ["e4", ["e5"]], ["e".repeat(100_000)], -0, "__proto__ constructor"];
    for (const value of words) {
      for (const spec of [{ type: "chess", moves: value }, { type: "chess", steps: value }, { type: "chess", steps: [value, { caption: value, moves: value, arrow: value, mark: value, color: value }] }]) {
        const started = performance.now();
        const result = figures.renderFigure(spec);
        expect(performance.now() - started).toBeLessThan(250);
        if (!result.ok) continue;
        for (const [, name] of result.svg.matchAll(/<([a-z]+)/gi)) expect(Object.hasOwn(WRITTEN_SVG, name!)).toBe(true);
        const read = figures.normalise(spec);
        expect(read.ok && figures.checkSpec(read.spec)).toEqual([]);
      }
    }
  });

  it("names every square of the way it can be asked for", () => {
    // Forty steps, each with every arrow it may have: the most a chess figure can be.
    const arrows = Array.from({ length: 24 }, (_, k) => `a1>${nameOf(k + 1)}`).join(" ");
    const result = drawn({ type: "chess", steps: Array.from({ length: 40 }, (_, k) => ({ moves: ["Nf3", "Nf6", "Ng1", "Ng8"][k % 4], arrow: arrows, mark: "a1 b2 c3" })) });
    expect(result.svg.length).toBeLessThan(1_500_000);
    expect(result.notes).toEqual([]);
  });
});

describe("the examples", () => {
  it("ask what has an answer: the queen's check wins the bishop, and nothing else does", () => {
    const { spec } = figures.normalise(readFileSync(new URL("../examples/09-find-the-move.figurescript", import.meta.url), "utf8")) as unknown as { spec: { position: string } };
    const read = readFen(spec.position);
    if (!read.ok) throw new Error(read.error);
    /** Whether White can take the bishop for nothing next, whatever Black plays now. */
    const wins = (move: string): boolean => {
      const played = play(read.position, move);
      if (!played.ok) throw new Error(played.error);
      return legalMoves(played.position).every((reply) => {
        const then = after(played.position, reply);
        return legalMoves(then).some((take) => take.captured === "b" && !legalMoves(after(then, take)).some((back) => back.to === take.to && back.captured !== undefined));
      });
    };
    expect(legalMoves(read.position).map(uciOf).filter(wins)).toEqual(["d1a4"]);
  });

  const folder = new URL("../examples/", import.meta.url);
  for (const name of readdirSync(folder)) {
    it(`draws ${name} without a note, and reads it back as it was`, () => {
      const script = readFileSync(new URL(name, folder), "utf8");
      const result = drawn(script);
      expect(result.notes).toEqual([]);
      const read = figures.normalise(script);
      const written = figures.formatSpec(script);
      expect(read.ok && written.ok && figures.normalise(written.text)).toEqual(read);
    });
  }
});
