import { caption, heading, type KindDrawing, type KindSetting, type KindSteps, mark, n, openFigure, roundedRect, SPACE, textAt } from "figurefactory/kind";
import { type Frame, GAMES, type Poker } from "./read.ts";

function panels(data: Poker): string[][] {
  const seen = new Map<string, string>();
  return data.frames.map(frame => [
    JSON.stringify([frame.street, frame.board, frame.pot, frame.action]),
    ...frame.seats.map(seat => JSON.stringify([seat, frame.actor === seat.id, frame.street === "Showdown"])),
  ].map((pane, slot) => {
    const key = `${slot}:${pane}`;
    if (!seen.has(key)) seen.set(key, `p${seen.size}`);
    return seen.get(key)!;
  }));
}

export function stepsOf(data: Poker): KindSteps | undefined {
  if (data.frames.length < 2) return undefined;
  const keys = panels(data);
  const hidden = new Set(keys.slice(1).flat());
  keys[0]!.forEach(key => hidden.delete(key));
  return {
    hidden: [...hidden],
    steps: data.frames.slice(1).map((frame, index) => {
      const before = keys[index]!;
      const after = keys[index + 1]!;
      return { caption: frame.action, hide: before.filter((key, i) => key !== after[i]), show: after.filter((key, i) => key !== before[i]) };
    }),
  };
}

export function drawPoker(data: Poker, { theme, id, maxWidth, played }: KindSetting): KindDrawing {
  const width = Math.max(280, Math.min(maxWidth, 740));
  const margin = SPACE.margin;
  const inner = width - 2 * margin;
  const head = heading(theme, data.title || GAMES[data.game], data.subtitle, margin, margin, inner);
  const top = margin + head.height;
  const columns = inner >= 470 && data.frames[0]!.seats.length >= 3 ? 2 : 1;
  const gap = 10;
  const seatWidth = (inner - gap * (columns - 1)) / columns;
  const seatHeight = 86;
  const seatTop = top + 122;
  const bottom = seatTop + Math.ceil(data.frames[0]!.seats.length / columns) * (seatHeight + gap);
  const footer = caption(theme, data.caption, margin, bottom, inner);
  const height = bottom + footer.height + margin;
  const stud = data.game === "stud" || data.game === "stud8";
  const active = data.frames[Math.min(played, data.frames.length - 1)]!;
  const label = [
    data.title || GAMES[data.game], active.street, active.action, `Pot ${active.pot}`,
    active.board.length ? `Board ${active.board.join(" ")}` : "",
    ...active.seats.map(seat => `${seat.id}, ${seat.stack} chips${seat.folded ? ", folded" : `, ${seat.cards.join(" ")}`}`),
  ].filter(Boolean).join(". ");
  const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = theme.groupBorder): string =>
    `<path d="${roundedRect(x, y, w, h, 8)}" fill="${fill}" stroke="${stroke}"/>`;
  const text = (x: number, y: number, value: string, size = 14, fill = theme.text, weight: 500 | 600 = 500): string =>
    textAt(x, y, value, { size, weight, fill });
  const chips = (x: number, y: number, amount: number): string => {
    const count = amount > 0 ? Math.min(5, 1 + Math.floor(Math.log10(amount))) : 0;
    return Array.from({ length: count }, (_, i) =>
      `<path d="M${n(x - 9)} ${n(y - i * 2.5)}a9 4 0 1 0 18 0a9 4 0 1 0 -18 0Z" fill="${theme.hues.amber.solid}" stroke="${theme.canvas}"/>`).join("");
  };
  const card = (x: number, y: number, value: string, exposed = false): string => {
    const suit = { c: "♣", d: "♦", h: "♥", s: "♠" }[value[1] as "c" | "d" | "h" | "s"];
    const fill = exposed ? "#dcfaf2" : "#ffffff";
    return value === "??" ? rect(x, y, 28, 34, theme.hues.slate.tint) + text(x + 9, y + 22, "?", 15)
      : rect(x, y, 28, 34, fill) + text(x + 4, y + 22, value[0]! + suit, 13,
        value[1] === "h" || value[1] === "d" ? "#a61b36" : "#1b263a", 600);
  };
  const table = (frame: Frame): string => {
    const x = margin + 12;
    const y = top;
    return rect(margin, y, inner, 111, theme.hues.teal.tint)
      + text(x, y + 21, frame.street, 15, theme.text, 600)
      + chips(x + 8, y + 42, frame.pot)
      + text(x + 24, y + 46, `Pot ${frame.pot}`, 17, theme.text, 600)
      + text(x, y + 66, frame.action, 13, theme.textMuted)
      + frame.board.map((value, index) => card(x + index * 32, y + 73, value, true)).join("");
  };
  const seatPanel = (frame: Frame, index: number): string => {
    const seat = frame.seats[index]!;
    const x = margin + (index % columns) * (seatWidth + gap);
    const y = seatTop + Math.floor(index / columns) * (seatHeight + gap);
    return rect(x, y, seatWidth, seatHeight, theme.canvas, seat.id === frame.actor ? theme.hues.teal.solid : theme.groupBorder)
      + text(x + 11, y + 20, `${seat.id}  ·  ${seat.stack} chips`, 14, theme.text, 600)
      + (seat.folded ? text(x + 11, y + 49, "Folded", 14, theme.textMuted)
        : seat.cards.map((value, i) => card(x + 11 + i * 30, y + 27, value, stud && i >= 2 && i <= 5)).join(""))
      + (seat.paid && frame.street !== "Showdown" ? chips(x + 18, y + 76, seat.paid) + text(x + 33, y + 79, `${seat.paid} in this street`, 12, theme.textMuted) : "");
  };
  const keys = panels(data);
  const seen = new Set<string>();
  const content = data.frames.flatMap((frame, index) => keys[index]!.map((key, slot) => {
    if (seen.has(key)) return "";
    seen.add(key);
    return mark(key, slot === 0 ? table(frame) : seatPanel(frame, slot - 1));
  })).join("");
  return { width, height, svg: openFigure(theme, { id, width, height, label, dots: false, cards: false }) + head.svg + content + footer.svg + "</svg>" };
}
