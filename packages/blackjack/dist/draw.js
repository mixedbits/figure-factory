import { caption, heading, mark, measure, n, openFigure, roundedRect, SPACE, textAt } from "figurefactory/kind";
import { outcome, score } from "./game.js";
function describe(frame) {
    return frame.hands.map((hand, i) => {
        const name = frame.hands.length > 1 ? `Hand ${i + 1}` : "Player";
        return [name, score(hand.cards, frame.hands.length > 1), outcome(frame, hand)].filter(Boolean).join(" · ");
    });
}
// Stable keys keep the dealer upcard and previously dealt cards visible through every step.
function layers(frame) {
    const parts = new Map();
    const dealer = frame.dealer;
    parts.set("dealer", dealer.length === 1 ? "Dealer" : `Dealer · ${score(dealer)}`);
    [...dealer, ...(dealer.length === 1 ? ["??"] : [])].forEach((value, i) => parts.set(`d${i}`, value));
    const labels = describe(frame);
    frame.hands.forEach((hand, i) => {
        const row = frame.hands.length === 1 ? "single" : `split${i}`;
        parts.set(row, labels[i]);
        if (frame.hands.length > 1 && frame.hands.findIndex(h => !h.done) === i)
            parts.set(`${row}turn`, "");
        parts.set(`${row}bet`, String(hand.bet));
        hand.cards.forEach((value, j) => parts.set(`${row}card${j}`, value));
    });
    if (frame.action !== "Initial deal")
        parts.set("action", frame.action);
    return parts;
}
function keys(frame) {
    return [...layers(frame)].map(([slot, value]) => slot + "x" + value.toLowerCase().replace(/[^a-z0-9]/g, ""));
}
export function stepsOf(data) {
    if (data.frames.length === 1)
        return undefined;
    const states = data.frames.map(keys);
    const hidden = new Set(states.flat());
    for (const key of states[0])
        hidden.delete(key);
    return {
        hidden: [...hidden],
        steps: data.frames.slice(1).map((frame, i) => {
            const before = states[i];
            const after = states[i + 1];
            const hide = before.filter(key => !after.includes(key));
            const show = after.filter(key => !before.includes(key));
            return { caption: frame.action, beats: [{ hide, show }] };
        }),
    };
}
const LIGHT = "#fffaf1";
const GOLD = "#f0c66f";
/** A card's size before it is scaled to the table, and how much of it shows at the least under the next one. */
const CARD = { width: 46, height: 64, shown: 18 };
function label(x, y, value, size, fill = LIGHT) {
    return textAt(x, y, value, { anchor: "middle", weight: 600, size, fill });
}
/** A hand's name, total and result: a plate marks a finished hand, gold for a win. Without its name where there is no room for it. */
function plate(x, y, value, room) {
    const text = measure(value, 14, 600) + 24 > room ? value.slice(value.indexOf(" · ") + 3) : value;
    const result = /(Win|Loss|Push|Surrender)$/.exec(value)?.[0];
    if (!result)
        return label(x, y, text, 14);
    const width = measure(text, 14, 600) + 24;
    return `<path d="${roundedRect(x - width / 2, y - 13, width, 26, 13)}" fill="${result === "Win" ? GOLD : "#f3eee1"}"/>` + label(x, y, text, 14, "#17312a");
}
function card(value, weave) {
    const { width, height } = CARD;
    let face = `<path d="${roundedRect(3, 3, width - 6, height - 6, 4)}" fill="url(#${weave})"/>`;
    if (value !== "??") {
        const suit = "♣♦♥♠"["cdhs".indexOf(value[1])];
        const color = suit === "♥" || suit === "♦" ? "#bd2340" : "#122035";
        const isTen = value[0] === "T";
        face = label(isTen ? 10.5 : 10, 12, isTen ? "10" : value[0], isTen ? 14 : 16, color) + label(10, 27, suit, 13, color) + label(30, 46, suit, 27, color);
    }
    return `<path d="${roundedRect(0, 2, width, height, 5)}" fill="#06382d"/><path d="${roundedRect(0, 0, width, height, 5)}" fill="#fffdf6"/>${face}`;
}
function chip(x, y, bet) {
    const text = String(bet);
    const width = Math.max(32, measure(text, 12, 600) + 18);
    return `<path d="${roundedRect(x - width / 2, y - 16, width, 32, 16)}" fill="#b92f3c"/><path d="${roundedRect(x - width / 2 + 2, y - 14, width - 4, 28, 14)}" fill="none" stroke="#fffdf6" stroke-width="2" stroke-dasharray="4 4"/>` + label(x, y, text, 12);
}
export function drawBlackjack(data, { theme, id, maxWidth, played }) {
    const { frames } = data;
    const margin = 8;
    const width = Math.max(300, Math.min(680, maxWidth));
    const mid = width / 2;
    const inner = width - 2 * margin;
    const head = heading(theme, data.title, data.subtitle, SPACE.margin, SPACE.margin, width - 2 * SPACE.margin);
    const top = head.height ? SPACE.margin + head.height : margin;
    const split = frames.some(frame => frame.hands.length === 2);
    const longest = Math.max(...frames.flatMap(frame => (frame.hands.length === 2 ? frame.hands.map(hand => hand.cards.length) : [])));
    const size = split ? Math.max(46, Math.min(66, width * 0.14)) : Math.max(52, Math.min(82, width * 0.17));
    const tall = (size / CARD.width) * CARD.height;
    // Two hands stand side by side until their cards would have to shrink.
    const half = inner / 2 - 28;
    const stacked = split && half < size * (1 + (CARD.shown / CARD.width) * (longest - 1));
    const full = inner - 40;
    const room = split && !stacked ? half : full;
    // Down the table: the dealer's name and cards, what was done, then for each hand its name, cards and bet.
    const handsAt = 78 + tall;
    const handHeight = 82 + tall;
    const heightOfTable = handsAt + handHeight * (stacked ? 2 : 1) + 6;
    const foot = caption(theme, data.caption, SPACE.margin, top + heightOfTable + 14, width - 2 * SPACE.margin);
    const height = top + heightOfTable + (foot.height ? foot.height + SPACE.margin : margin);
    const weave = `${id}-weave`;
    const felt = `${id}-felt`;
    const defs = `<defs><pattern id="${weave}" width="8" height="8" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="8" height="8" fill="#243777"/><path d="M0 0L8 8M0 8L8 0" fill="none" stroke="#91adf5"/></pattern><radialGradient id="${felt}" cx="0.5" cy="0" r="1"><stop offset="0" stop-color="#11745d"/><stop offset="1" stop-color="#084a3b"/></radialGradient></defs>`;
    const table = `<path d="${roundedRect(margin, top, inner, heightOfTable, 14)}" fill="url(#${felt})"/>`;
    const seen = new Set();
    let content = "";
    function spread(cx, y, index, count, value, space = room) {
        // Keep each rank visible in long hands without moving earlier cards on every hit.
        const scale = Math.min(size / CARD.width, space / (CARD.width + CARD.shown * (count - 1)));
        const gap = Math.min(CARD.width + 4, (space / scale - CARD.width) / Math.max(1, count - 1));
        const left = cx + ((index - (count - 1) / 2) * gap - CARD.width / 2) * scale;
        return `<g transform="translate(${n(left)} ${n(y + (tall - CARD.height * scale) / 2)}) scale(${n(scale)})">${card(value, weave)}</g>`;
    }
    const dealerCount = Math.max(2, frames.at(-1).dealer.length);
    for (const frame of frames) {
        const ids = keys(frame);
        let index = 0;
        for (const [slot, value] of layers(frame)) {
            const key = ids[index++];
            if (seen.has(key))
                continue;
            seen.add(key);
            let art;
            if (slot === "action")
                art = label(mid, top + 60 + tall, value, 13, "#ffe1a0");
            else if (slot === "dealer")
                art = label(mid, top + 20, value, 14);
            else if (slot.startsWith("d"))
                art = spread(mid, top + 38, Number(slot.slice(1)), dealerCount, value, full);
            else {
                const two = slot.startsWith("split");
                const second = slot.startsWith("split1");
                const cx = two && !stacked ? mid + (second ? 1 : -1) * inner / 4 : mid;
                const y = top + handsAt + (stacked && second ? handHeight : 0);
                const cardIndex = slot.indexOf("card");
                if (cardIndex >= 0) {
                    const count = Math.max(...frames.filter(f => f.hands.length === (two ? 2 : 1)).map(f => f.hands[second ? 1 : 0].cards.length));
                    art = spread(cx, y + 32, Number(slot.slice(cardIndex + 4)), count, value);
                }
                else if (slot.endsWith("bet"))
                    art = chip(cx, y + tall + 56, Number(value));
                else if (slot.endsWith("turn"))
                    art = `<path d="${roundedRect(cx - room / 2 - 8, y - 3, room + 16, handHeight - 2, 12)}" fill="none" stroke="${GOLD}" stroke-width="2"/>`;
                else
                    art = plate(cx, y + 14, value, room + 16);
            }
            content += mark(key, art);
        }
    }
    const frame = frames[played];
    const players = describe(frame).map((name, i) => `${name}, ${frame.hands[i].cards.join(" ")}, bet ${frame.hands[i].bet}`);
    const description = [data.title || "Blackjack", frame.action, `Dealer ${frame.dealer.join(" ")}`, ...players].join(". ");
    const open = openFigure(theme, { width, height, id, label: description, dots: false, cards: false });
    return { width, height, svg: open + defs + head.svg + table + content + foot.svg + "</svg>" };
}
