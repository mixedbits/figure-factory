import { createFigures, DARK, LIGHT, renderFigure, WRITTEN_SVG } from "figurefactory";
import { describe, expect, it } from "vitest";
import { toPng } from "../../png/src/index.ts";
import { SQUARES } from "./draw.ts";
import { chess } from "./index.ts";
import { DARK_INK, LIGHT_EDGE, WHITE_FACE } from "./pieces.ts";

const figures = createFigures({ kinds: [chess] });
const KNIGHTS = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

function drawn(spec: unknown, options?: Parameters<typeof renderFigure>[1]) {
  const result = figures.renderFigure(spec, options);
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

describe("a chessboard", () => {
  it("is set up for the start of a game when nothing is said", () => {
    const { svg, notes } = drawn("chess");
    expect(notes).toEqual([]);
    expect(svg.match(/<use /g)).toHaveLength(32);
    expect(svg).toContain('aria-label="Chessboard. White to move. White: king e1, queen d1, rooks a1 h1, bishops c1 f1, knights b1 g1, pawns a2 b2 c2 d2 e2 f2 g2 h2. Black: king e8');
  });

  it("puts each piece on the square the result says, from both sides and for a part of the board", () => {
    const pieces: Record<string, string> = { a8: "bR", c6: "bN", e8: "bK", e4: "wP", f3: "wN", h1: "wR", d1: "wQ" };
    for (const [rows, options] of [["", {}], ["\nview black", {}], ["", { maxWidth: 300 }], ['\nsquares "h8 d3"', {}], ['\nsquares "d3 h8"\nview black', { theme: "dark" as const }]] as const) {
      const { svg, places, width, height } = drawn(`chess "A title"\nposition "${KNIGHTS}"${rows}`, options);
      for (const [square, piece] of Object.entries(pieces)) {
        const box = places![square];
        if (box === undefined) {
          expect(rows).toContain("squares");
          continue;
        }
        expect(svg, square).toMatch(new RegExp(`href="#[a-z0-9]+-${piece}" transform="translate\\(${box.x} ${box.y}\\) scale\\(${box.w / 100}\\)"`));
        expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= width && box.y + box.h <= height).toBe(true);
      }
      expect(Object.keys(places!)).toHaveLength(rows.includes("squares") ? 30 : 64);
    }
    const [white, black] = [drawn("chess").places!, drawn("chess\nview black").places!];
    expect(white["a1"]).toEqual(black["h8"]);
    expect(white["a1"]!.y).toBeGreaterThan(white["a8"]!.y);
    expect(white["h1"]!.x).toBeGreaterThan(white["a1"]!.x);
  });

  it("draws arrows and marks by the names of squares, in a few words", () => {
    const script = `chess\nposition "${KNIGHTS}"\narrow "f3>e5"\nmark "e5 f7" color=red`;
    expect(script.length).toBeLessThan(150);
    const { svg, notes } = drawn(script);
    expect(notes).toEqual([]);
    expect(svg.match(new RegExp(`<path [^>]*fill="${LIGHT.hues.rose.solid}"`, "g"))).toHaveLength(2);
    expect(svg).toContain(LIGHT.hues.orange.solid);
    const same = [`chess\nposition "${KNIGHTS}"\nmark "E5, f7" color=red\narrow "f3 -> e5"`, { type: "Chess", fen: KNIGHTS, marks: [{ squares: ["e5", "f7"], colour: "red" }], arrows: "f3e5" }];
    for (const spec of same) expect(figures.normalise(spec)).toMatchObject({ ok: true, spec: { marks: [{ squares: "e5 f7", color: "red" }], arrows: [{ squares: "f3>e5" }] } });
  });

  it("is written back as it was read, and fits its schema", () => {
    for (const script of ["chess", `chess "T"\nposition "${KNIGHTS}"\nview b\nsquares "h8 e4"\narrow "h8>e8 g8>g4"\narrow "h7>h5" color=blue\nmark e5\ncaption "A caption"`]) {
      const read = figures.normalise(script);
      if (!read.ok) throw new Error(read.errors.join());
      expect(figures.checkSpec(read.spec)).toEqual([]);
      const written = figures.formatSpec(script);
      expect(written.ok && figures.normalise(written.text)).toEqual({ ...read, warnings: [] });
      expect(drawn(read.spec, { id: "a" }).svg).toBe(drawn(script, { id: "a" }).svg);
    }
  });

  it("says what is wrong, and never puts a piece where it wasn't said", () => {
    for (const [rows, message] of [
      ['position "rnbqkbnr/ppppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"', /^position: has 9 squares in rank 7/],
      ['position "hello"', /^position: has 1 ranks/],
      ["position 5", /^position: must be/],
    ] as const) {
      const result = figures.renderFigure(`chess\n${rows}`);
      expect(result.ok ? "" : result.errors[0]).toMatch(message);
    }
    for (const [rows, message] of [
      ['mark "e9"', /"e9" is not a square/],
      ['arrow "f3>f3"', /not an arrow/],
      ['arrow "Nf3"', /not an arrow/],
      ['squares "e4"', /two opposite corners/],
      ['squares "e4 e8"', /two opposite corners/],
      ['squares "e4 h8"\nmark a1', /a1 is outside/],
      ['squares "e4 h8"\narrow "a1>e4"', /goes outside/],
    ] as const) expect(drawn(`chess\n${rows}`).mustFix.join(), rows).toMatch(message);
    for (const spec of [{ marks: 5 }, { marks: [{ squares: 5 }] }, { marks: [{ color: "red" }] }, { squares: ["e4", 5, null] }, { marks: [{ squares: [...Array(64).fill("e4"), "d5"] }] }]) {
      expect(drawn({ type: "chess", ...spec }).mustFix, JSON.stringify(spec).slice(0, 60)).not.toEqual([]);
    }
    expect(drawn({ type: "chess", arrows: { squares: "f3>e5" } }).svg).toContain("Arrows: f3 to e5.");
    // A list too long is cut between two names, so what is left out is never called a mistake of the spec's.
    expect(drawn({ type: "chess", arrows: [{ squares: `${"a1>b2 ".repeat(66)}a1>c2 a1>c3` }] }).mustFix.join()).not.toMatch(/is not an arrow/);
    // Without a king it is still a board to look at.
    expect(drawn('chess\nposition "8/8/8/3N4/8/8/8/8"').notes).toEqual([]);
    expect(drawn('chess\nposition "8/8/8/8/8/8/8/8"').svg).not.toContain("<use");
  });

  it("tells every piece from its square, in both themes and on paper", () => {
    for (const theme of ["light", "dark"] as const) {
      for (const square of Object.values(SQUARES[theme])) {
        // A piece is seen by its face or by the edge round it.
        expect(Math.max(contrast(WHITE_FACE, square), contrast(DARK_INK, square)), `white on ${square}`).toBeGreaterThanOrEqual(3);
        expect(Math.max(contrast(DARK_INK, square), contrast(LIGHT_EDGE, square)), `black on ${square}`).toBeGreaterThanOrEqual(3);
      }
    }
    expect(contrast(WHITE_FACE, DARK_INK)).toBeGreaterThan(7);
    // Names of files and ranks, on the page.
    for (const theme of [LIGHT, DARK]) expect(contrast(theme.textMuted, theme.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(drawn("chess", { print: true, theme: "dark" }).svg).toContain(SQUARES.light.dark);
  });

  it("has no text under 11 px at 680 px", () => {
    const { svg, width } = drawn('chess "T"\ncaption "C"', { maxWidth: 680 });
    expect(width).toBeLessThanOrEqual(680);
    for (const [, size] of svg.matchAll(/font-size="([\d.]+)"/g)) expect(Number(size)).toBeGreaterThanOrEqual(11);
  });

  it("is made a PNG like any figure", async () => {
    for (const options of [{}, { theme: "dark" as const }]) {
      const result = await toPng(drawn(`chess "Board"\nposition "${KNIGHTS}"\narrow "f3>e5"\nmark f7`, options));
      if (!result.ok) throw new Error(result.errors.join(" | "));
      expect(result.png!.length).toBeGreaterThan(5000);
    }
  });

  it("says in words what is shown, marked and pointed at", () => {
    const { svg } = drawn('chess\nposition "6k1/8/8/8/8/8/8/R5K1 w - - 0 1"\nsquares "a1 c3"\narrow "a1>a3"\nmark b2');
    expect(svg).toContain('aria-label="Chessboard. White to move. Only a1 to c3 is shown. White: rook a1. Black: none. Marked: b2. Arrows: a1 to a3."');
  });

  it("writes the same thing once, and nothing for the usual start", () => {
    for (const spec of [{ type: "chess", arrows: [{ squares: "e2e4 ".repeat(80) }] }, { type: "chess", marks: "e4 e4 E4" }, { type: "chess", position: " rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1 " }]) {
      const read = figures.normalise(spec);
      if (!read.ok) throw new Error(read.errors.join());
      expect(figures.checkSpec(read.spec)).toEqual([]);
      expect(figures.normalise(read.spec)).toEqual(read);
      expect(JSON.stringify(read.spec).length).toBeLessThan(80);
    }
  });

  it("has a short help that draws", () => {
    const help = figures.helpFor("chess");
    expect(help).toContain("arrow");
    expect(chess.help.length).toBeLessThan(1500);
    const example = /```figurescript\n([\s\S]*?)\n```/.exec(chess.help)![1]!;
    expect(drawn(example).notes).toEqual([]);
  });
});

describe("a hostile chess spec", () => {
  it("never becomes markup, and is held to its limits", () => {
    const payloads: unknown[] = ['"><script>alert(1)</script>', "</text><image href=x>", "a1' onload='x", "\u0000\ud800", "e4 ".repeat(100_000), ">".repeat(100_000), "-> ".repeat(50_000), " ".repeat(150_000), { constructor: 1 }, [["e4"]], Array(5000).fill("e4"), null, 1e999, "__proto__", "constructor"];
    for (const text of payloads) {
      for (const key of ["title", "position", "view", "squares", "marks", "arrows"]) {
        for (const value of [text, [text], [{ squares: text, color: text }]]) {
          const started = performance.now();
          const result = figures.renderFigure({ type: "chess", [key]: value });
          expect(performance.now() - started, key).toBeLessThan(250);
          if (!result.ok) continue;
          for (const [, name] of result.svg.matchAll(/<([a-z]+)/gi)) expect(Object.hasOwn(WRITTEN_SVG, name!)).toBe(true);
          expect(result.svg.length).toBeLessThan(60_000);
        }
      }
    }
  });

  it("draws at most so many arrows and marked squares, and says what it left out", () => {
    const names = Array.from({ length: 64 }, (_, k) => `${"abcdefgh"[k % 8]}${Math.floor(k / 8) + 1}`);
    const arrows = names.slice(1).map((name) => `a1>${name}`);
    const many = drawn({ type: "chess", arrows: [arrows.slice(0, 30).join(" ")], marks: names.map((squares) => ({ squares })) });
    expect(many.svg.match(/opacity="0.88"/g)).toHaveLength(24);
    expect(many.mustFix.join()).toMatch(/past the 24 arrows/);
    expect(many.mustFix.join()).toMatch(/only the first 24 are drawn/);
    expect(drawn({ type: "chess", marks: [names.join(" ")] }).svg.match(/fill-opacity="0.65"/g)).toHaveLength(64);
  });
});
