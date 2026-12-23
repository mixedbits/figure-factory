import { Entry, figureFormat, titlesOf } from "figurefactory/kind";
const FORMAT = figureFormat(["player", "dealer", "bet", "moves"]);
export const MAX_BET = 1000000;
export const MAX_MOVES = 40;
export const MAX_TEXT = 240;
export function total(cards) {
    let value = 0;
    let ace = false;
    for (const card of cards) {
        const rank = card[0];
        if (rank === "A")
            ace = true;
        value += rank === "A" ? 1 : "TJQK".includes(rank) ? 10 : Number(rank);
    }
    const soft = ace && value <= 11;
    return { value: soft ? value + 10 : value, soft };
}
export function score(cards, split = false) {
    const { value, soft } = total(cards);
    if (value === 21 && cards.length === 2 && !split)
        return "Blackjack";
    if (value > 21)
        return `Bust ${value}`;
    return soft ? `Soft ${value}` : String(value);
}
export function outcome(frame, hand) {
    if (hand.surrendered)
        return "Surrender";
    const player = total(hand.cards).value;
    if (player > 21)
        return "Loss";
    if (frame.dealer.length < 2)
        return "";
    const dealer = total(frame.dealer).value;
    const natural = frame.hands.length === 1 && hand.cards.length === 2 && player === 21;
    if (dealer === 21 && frame.dealer.length === 2)
        return natural ? "Push" : "Loss";
    if (natural)
        return "Win";
    if (dealer < 17)
        return "";
    if (dealer > 21 || player > dealer)
        return "Win";
    return player === dealer ? "Push" : "Loss";
}
function cards(raw, count) {
    if (typeof raw !== "string" || raw.length > 16)
        return undefined;
    const packed = raw.replace(/\s/g, "").toUpperCase().replaceAll("10", "T");
    if (packed.length !== 2 * count || !/^(?:[2-9TJQKA][CDHS])+$/.test(packed))
        return undefined;
    return packed.match(/../g).map(pair => pair[0] + pair[1].toLowerCase());
}
function newHand(pair, bet) {
    return { cards: pair, bet, done: total(pair).value === 21, surrendered: false };
}
function play(frame, move) {
    const hand = frame.hands.find(h => !h.done);
    if (move === "/") {
        if (hand || frame.dealer.length !== 1)
            return "finish the player hands before revealing the dealer";
        frame.action = "Dealer reveals";
        return;
    }
    if (!hand)
        return "no active player hand";
    const first = hand.cards.length === 2;
    const action = move[0].toLowerCase();
    if (action === "p") {
        const pair = cards(move.slice(1), 2);
        if (!first || !pair || frame.hands.length !== 1 || hand.cards[0][0] !== hand.cards[1][0]) {
            return "split a matching pair once with two replacement cards, for example p3sKh";
        }
        frame.hands = hand.cards.map((card, i) => {
            const split = newHand([card, pair[i]], hand.bet);
            if (card[0] === "A")
                split.done = true;
            return split;
        });
        frame.action = "Split";
        return;
    }
    if (move.toLowerCase() === "s") {
        hand.done = true;
        frame.action = "Stand";
    }
    else if (move.toLowerCase() === "r" && first && frame.hands.length === 1) {
        hand.surrendered = hand.done = true;
        frame.action = "Surrender";
    }
    else {
        const card = cards(move.slice(1), 1)?.[0];
        if (!card || (action !== "h" && !(action === "d" && first)))
            return "expected hit, stand, double, split or surrender";
        hand.cards.push(card);
        if (action === "d")
            hand.bet *= 2;
        hand.done = action === "d" || total(hand.cards).value >= 21;
        frame.action = action === "d" ? "Double" : "Hit";
    }
    if (frame.hands.length > 1)
        frame.action = `Hand ${frame.hands.indexOf(hand) + 1} · ${frame.action}`;
}
export function readBlackjack(bag, out) {
    const entry = new Entry({ ...bag }, FORMAT, "spec", out);
    const titles = titlesOf(entry);
    const player = cards(entry.raw("player"), 2);
    const dealer = cards(entry.raw("dealer"), 1);
    const bet = entry.raw("bet") ?? 10;
    const raw = entry.raw("moves") ?? "";
    if (!player || !dealer) {
        out.error("deal", "give two player cards and one dealer upcard, e.g. player As6c and dealer 6d");
        return undefined;
    }
    if (typeof bet !== "number" || !Number.isInteger(bet) || bet < 1 || bet > MAX_BET) {
        out.error("bet", `use a whole number of chips from 1 to ${MAX_BET}`);
        return undefined;
    }
    if (typeof raw !== "string" || raw.length > MAX_TEXT) {
        out.error("moves", `use up to ${MAX_TEXT} characters`);
        return undefined;
    }
    entry.put("player", player.join(""));
    entry.put("dealer", dealer.join(""));
    if (bet !== 10)
        entry.put("bet", bet);
    const words = raw.trim().split(/\s+/).filter(Boolean);
    const frame = { dealer, hands: [newHand(player, bet)], action: "Initial deal" };
    const frames = [structuredClone(frame)];
    let dealing = false;
    for (const [index, word] of words.entries()) {
        const where = `moves[${index}]`;
        if (!dealing) {
            const error = play(frame, word);
            if (error) {
                out.error(where, error);
                return undefined;
            }
            if (word === "/") {
                dealing = true;
                if (!words[index + 1]) {
                    out.error(where, "supply the dealer hole card after /");
                    return undefined;
                }
                continue;
            }
        }
        else {
            const card = cards(word, 1)?.[0];
            if (!card || (dealer.length > 1 && total(dealer).value >= 17)) {
                out.error(where, "expected a dealer card while below 17");
                return undefined;
            }
            dealer.push(card);
            frame.action = dealer.length === 2 ? "Dealer reveals" : "Dealer hits";
        }
        if (out.tooMany("steps", frames.length, MAX_MOVES))
            return undefined;
        frames.push(structuredClone(frame));
    }
    if (words.length)
        entry.put("moves", words.join(" "));
    out.spec = entry.canon;
    return { ...titles, frames };
}
