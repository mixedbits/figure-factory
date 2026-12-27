import { type Bag, Entry, figureFormat, isBag, type KindData, objectFormat, type Report, titlesOf } from "figurefactory/kind";

export const GAMES = {
  holdem: "Texas Hold’em",
  omaha: "Omaha",
  omaha8: "Omaha Hi/Lo",
  stud: "Seven-Card Stud",
  stud8: "Seven-Card Stud Hi/Lo",
  "27": "2–7 Triple Draw",
} as const;
type Game = keyof typeof GAMES;
const COMMUNITY = ["pre", "flop", "turn", "river"];
const STUD = ["third", "fourth", "fifth", "sixth", "seventh"];
const DRAW = ["deal", "draw1", "draw2", "draw3"];
const TOP = figureFormat(["game", "pot", "burn", "seats", "streets", "mark"]);
const SEAT = objectFormat(["id", "stack", "cards"]);
const STREET = objectFormat(["name", "actions", "cards", "deal"]);
export const MAX = { seats: 8, streets: 6, steps: 40, chips: 100_000_000, actions: 600, deal: 240 } as const;
const NAMES: Readonly<Record<string, string>> = {
  pre: "Preflop", flop: "Flop", turn: "Turn", river: "River", third: "Third street", fourth: "Fourth street",
  fifth: "Fifth street", sixth: "Sixth street", seventh: "Seventh street", deal: "Initial deal",
  draw1: "First draw", draw2: "Second draw", draw3: "Third draw", show: "Showdown",
};
const ACTIONS: Readonly<Record<string, string>> = {
  a: "Antes", p: "Posts", b: "Bets", r: "Raises to", i: "Goes all-in for", c: "Calls", k: "Checks", f: "Folds",
  u: "Takes back", w: "Wins", h: "Wins high", l: "Wins low",
};

export interface Seat {
  id: string;
  stack: number;
  cards: string[];
  paid: number;
  folded: boolean;
}
export interface Frame {
  street: string;
  board: string[];
  seats: Seat[];
  pot: number;
  action: string;
  actor?: string;
  /** Cards burned so far, where the hand shows them. */
  burned?: number;
}
export interface Poker extends KindData {
  game: Game;
  frames: Frame[];
  /** Seats, visible cards or "pot" to circle for teaching. */
  mark: string[];
}

function text(entry: Entry, key: string, limit: number, where: string, out: Report): string {
  const value = entry.raw(key);
  if (value === undefined) return "";
  if (typeof value === "string" && value.length <= limit) return value.trim();
  out.error(where, `must be text of at most ${limit} characters`);
  return "";
}

function cardsOf(source: string, count: number, used: Set<string>, where: string, out: Report): string[] {
  const words = source.replace(/\s/g, "");
  if (!words) return Array<string>(count).fill("??");
  if (words.length !== 2 * count || !/^(?:[2-9TJQKA][cdhs]|\?\?)+$/i.test(words)) {
    out.error(where, `expected ${count} cards such as AsKd or ?? for unknown`);
    return [];
  }
  const cards = words.toUpperCase().match(/../g)!.map(card => card[0]! + card[1]!.toLowerCase());
  for (const card of cards) {
    if (card === "??") continue;
    if (used.has(card)) out.error(where, `card ${card} appears twice`);
    used.add(card);
  }
  return cards;
}

function readSeats(rows: unknown, count: number, used: Set<string>, out: Report): [Seat[], Bag[]] {
  const seats: Seat[] = [];
  const specs: Bag[] = [];
  if (!Array.isArray(rows) || rows.length < 2 || out.tooMany("seats", rows.length, MAX.seats)) {
    out.error("seats", "requires two to eight seats");
    return [seats, specs];
  }
  for (const [index, row] of rows.entries()) {
    const where = `seats[${index}]`;
    if (!isBag(row)) { out.error(where, "expected a seat"); continue; }
    const entry = new Entry({ ...row }, SEAT, where, out);
    const id = entry.raw("id");
    const stack = entry.raw("stack");
    if (typeof id !== "string" || !/^[a-z][a-z0-9]{0,7}$/i.test(id) || seats.some(seat => seat.id === id)) {
      out.error(where, "seat ids must be unique and contain one to eight letters or digits, starting with a letter");
      continue;
    }
    if (typeof stack !== "number" || !Number.isInteger(stack) || stack < 1 || stack > MAX.chips) {
      out.error(where, `stack must be an integer from 1 to ${MAX.chips}`);
      continue;
    }
    const given = text(entry, "cards", 32, where, out);
    const cards = cardsOf(given, count, used, where, out);
    seats.push({ id, stack, cards, paid: 0, folded: false });
    entry.put("id", id);
    entry.put("stack", stack);
    if (given) entry.put("cards", cards.join(""));
    if (entry.canon) specs.push(entry.canon);
  }
  return [seats, specs];
}

function dealTo(seats: Seat[], deals: string, mode: "stud" | "draw" | "show", used: Set<string>, where: string, out: Report): void {
  const given = new Map<string, string>();
  const discarded: string[] = [];
  for (const word of deals.split(/\s+/).filter(Boolean)) {
    const colon = word.indexOf(":");
    const id = word.slice(0, colon);
    if (colon < 1 || !seats.some(seat => seat.id === id && !seat.folded) || given.has(id)) {
      out.error(where, "each deal must name a different active seat");
      return;
    }
    given.set(id, word.slice(colon + 1));
  }
  for (const seat of seats) {
    if (seat.folded) continue;
    const dealt = given.get(seat.id);
    if (mode === "stud") seat.cards.push(...cardsOf(dealt ?? "", 1, used, where, out));
    else if (mode === "draw" && dealt !== undefined && dealt !== "0") {
      const match = /^([1-5]{1,5}):(.+)$/.exec(dealt);
      if (!match || new Set(match[1]).size !== match[1]!.length) {
        out.error(where, "draws name unique slots and their replacements, such as A:24:3h7d, or A:0");
        return;
      }
      const slots = [...match[1]!].map(slot => Number(slot) - 1);
      const replacements = cardsOf(match[2]!, slots.length, used, where, out);
      slots.forEach((slot, index) => {
        discarded.push(seat.cards[slot]!);
        if (replacements[index]) seat.cards[slot] = replacements[index]!;
      });
    } else if (mode === "show" && dealt !== undefined) {
      const reveal = cardsOf(dealt, seat.cards.length, new Set(), where, out);
      reveal.forEach((card, index) => {
        if (card === "??" || card === seat.cards[index]) return;
        if (seat.cards[index] !== "??" || used.has(card)) out.error(where, `cannot reveal ${card} in that slot`);
        else { used.add(card); seat.cards[index] = card; }
      });
    }
  }
  for (const card of discarded) used.delete(card);
}

function applyAction(frame: Frame, word: string, game: Game, where: string, out: Report): string | undefined {
  const match = /^([a-z][a-z0-9]{0,7}):([apbrickfuwhl])(\d{1,9})?$/i.exec(word);
  const seat = frame.seats.find(seat => seat.id === match?.[1]);
  const verb = match?.[2]?.toLowerCase() ?? "";
  const given = match?.[3] === undefined ? undefined : Number(match[3]);
  const optional = "ckf".includes(verb);
  if (!seat || seat.folded || !verb || (optional ? given !== undefined : given === undefined || given < 1 || given > MAX.chips)) {
    out.error(where, "expected an active seat and an action such as A:b20, B:c or B:f");
    return undefined;
  }
  const bet = Math.max(...frame.seats.map(seat => seat.paid));
  const award = "whl".includes(verb);
  if ((verb === "h" || verb === "l") && game !== "omaha8" && game !== "stud8") {
    out.error(where, "high and low awards require a Hi/Lo game");
    return undefined;
  }
  const amount = verb === "c" ? Math.min(seat.stack, bet - seat.paid) : verb === "r" ? given! - seat.paid : given ?? 0;
  if (award || verb === "u") {
    if (amount > frame.pot || (verb === "u" && amount > seat.paid)) {
      out.error(where, "cannot take more chips than are available");
      return undefined;
    }
    if (verb === "u") seat.paid -= amount;
    frame.pot -= amount;
    seat.stack += amount;
  } else {
    if (amount < 0 || amount > seat.stack || (verb === "r" && given! <= bet) ||
        (verb === "b" && bet > 0) || (verb === "i" && amount !== seat.stack) ||
        (verb === "k" && bet > seat.paid) || (verb === "c" && amount === 0)) {
      out.error(where, "action conflicts with the stack or the current bet");
      return undefined;
    }
    seat.stack -= amount;
    frame.pot += amount;
    if (verb !== "a") seat.paid += amount;
    if (verb === "f") seat.folded = true;
  }
  frame.actor = seat.id;
  const shown = verb === "r" ? given : amount;
  return `${seat.id} · ${ACTIONS[verb]}${shown ? ` ${shown}` : ""}`;
}

/** `burns`: whether a hand without a `burn` row shows its burned cards. */
function readMarks(top: Entry, seats: readonly Seat[], out: Report): string[] {
  const raw = top.raw("mark");
  if (raw === undefined) return [];
  if (typeof raw !== "string" || raw.length > 160 || !raw.trim()) {
    out.error("mark", "expected seat ids, cards or pot in at most 160 characters");
    return [];
  }
  const words = raw.trim().split(/\s+/);
  if (out.tooMany("mark", words.length, 12)) return [];
  const marks: string[] = [];
  for (const word of words) {
    const card = /^([2-9TJQKA])([cdhs])$/i.exec(word);
    const value = card ? card[1]!.toUpperCase() + card[2]!.toLowerCase() : word;
    const seat = seats.some(seat => seat.id === word) || seats.some(seat => seat.id === value);
    if (word === "pot" && seat) {
      out.error("mark", "a seat named pot cannot be told apart from the pot; rename the seat");
      return [];
    }
    if (card && seats.some(seat => seat.id === word || seat.id === value)) {
      out.error("mark", `${word} is both a seat and a card; rename the seat`);
      return [];
    }
    if (marks.includes(value)) {
      out.error("mark", `${value} is marked twice`);
      return [];
    }
    if (value !== "pot" && !seat && !value.match(/^[2-9TJQKA][cdhs]$/)) {
      out.error("mark", `${word} is not a seat, a card or pot`);
      return [];
    }
    marks.push(value);
  }
  top.put("mark", marks.join(" "));
  return marks;
}

/** burns: whether a hand without a burn row shows its burned cards. */
export function readPoker(bag: Bag, out: Report, burns = false): Poker | undefined {
  const top = new Entry({ ...bag }, TOP, "spec", out);
  const titles = titlesOf(top);
  const raw = top.raw("game");
  const game = raw === undefined ? "holdem" : raw === 27 ? "27" : raw;
  if (typeof game !== "string" || !Object.hasOwn(GAMES, game)) {
    out.error("game", "choose holdem, omaha, omaha8, stud, stud8 or 27");
    return undefined;
  }
  const kind = game as Game;
  const stud = kind === "stud" || kind === "stud8";
  const draw = kind === "27";
  const order = stud ? STUD : draw ? DRAW : COMMUNITY;
  const start = top.raw("pot");
  if (start !== undefined && (typeof start !== "number" || !Number.isInteger(start) || start < 1 || start > MAX.chips || stud || draw)) {
    out.error("pot", `must be an integer from 1 to ${MAX.chips}, in a game with a board`);
    return undefined;
  }
  const burn = top.raw("burn") ?? burns;
  if (typeof burn !== "boolean") { out.error("burn", "must be true or false"); return undefined; }
  const used = new Set<string>();
  const [seats, seatSpecs] = readSeats(top.raw("seats"), stud ? 3 : draw ? 5 : kind === "holdem" ? 2 : 4, used, out);
  const rows = top.raw("streets") ?? [];
  if (!Array.isArray(rows)) { out.error("streets", "expected street rows"); return undefined; }
  if (out.failed || out.tooMany("streets", rows.length, MAX.streets)) return undefined;
  const frame: Frame = { street: NAMES[order[0]!]!, board: [], seats, pot: typeof start === "number" ? start : 0, action: "Starting stacks", ...(burn ? { burned: 0 } : {}) };
  // With chips in the pot already, the hand may be picked up on a later street.
  const first = start !== undefined && isBag(rows[0]) && Object.hasOwn(rows[0], "name") ? Math.max(0, order.indexOf(rows[0].name as string)) : 0;
  const frames = first ? [] : [structuredClone(frame)];
  const specs: Bag[] = [];
  for (const [index, row] of rows.entries()) {
    const where = `streets[${index}]`;
    if (!isBag(row)) { out.error(where, "expected a street"); return undefined; }
    const entry = new Entry({ ...row }, STREET, where, out);
    const name = entry.raw("name");
    if (typeof name !== "string" || (name !== order[first + index] && !(name === "show" && index === rows.length - 1))) {
      out.error(where, `expected ${order[first + index] ?? "show"} or a final showdown${!index && start === undefined && !stud && !draw ? "; a later street first needs the pot, such as pot 12" : ""}`);
      return undefined;
    }
    const actions = text(entry, "actions", MAX.actions, where, out).split(/\s+/).filter(Boolean);
    const cards = text(entry, "cards", 16, where, out);
    const deal = text(entry, "deal", MAX.deal, where, out);
    const count = first && !index ? first + 2 : !stud && !draw ? name === "flop" ? 3 : name === "turn" || name === "river" ? 1 : 0
      : name === "seventh" && cards ? 1 : 0;
    if (cards && !count) out.error(where, "community cards are unavailable on this street");
    if (count) frame.board.push(...cardsOf(cards, count, used, where, out));
    if (name === "show") dealTo(seats, deal, "show", used, where, out);
    else if (stud && index > 0 && !count) dealTo(seats, deal, "stud", used, where, out);
    else if (draw && index > 0) dealTo(seats, deal, "draw", used, where, out);
    else if (deal) out.error(where, "individual cards belong on a stud street, draw or showdown");
    if (out.failed || out.tooMany("steps", frames.length + actions.length, MAX.steps)) return undefined;
    frame.street = NAMES[name]!;
    frame.action = frame.street;
    if (burn && name !== "show") frame.burned = first + index;
    delete frame.actor;
    if (name !== "show") for (const seat of seats) seat.paid = 0;
    frames.push(structuredClone(frame));
    for (const action of actions) {
      const label = applyAction(frame, action, kind, where, out);
      if (label === undefined) return undefined;
      frame.action = label;
      frames.push(structuredClone(frame));
    }
    entry.put("name", name);
    if (actions.length) entry.put("actions", actions.join(" "));
    if (cards) entry.put("cards", cards);
    if (deal) entry.put("deal", deal);
    if (entry.canon) specs.push(entry.canon);
  }
  const mark = readMarks(top, seats, out);
  if (out.failed) return undefined;
  for (const token of mark) {
    if (token === "pot" || seats.some(seat => seat.id === token)) continue;
    if (!frames.some(frame => frame.board.includes(token) || frame.seats.some(seat => seat.cards.includes(token)))) {
      out.error("mark", `${token} is not a visible card in this hand`);
      return undefined;
    }
  }
  if (kind !== "holdem") top.put("game", kind);
  if (start !== undefined) top.put("pot", start);
  if (burn || burns) top.put("burn", burn);
  top.put("seats", seatSpecs);
  if (specs.length) top.put("streets", specs);
  out.spec = top.canon;
  return { ...titles, game: kind, frames, mark };
}
