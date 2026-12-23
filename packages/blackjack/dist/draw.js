import { caption, heading, mark, n, openFigure, roundedRect, SPACE, textAt } from "figurefactory/kind";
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
        parts.set(`${row}bet`, String(hand.bet));
        hand.cards.forEach((value, j) => parts.set(`${row}card${j}`, value));
    });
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
function label(x, y, value, size, fill = "#fffaf1") {
    return textAt(x, y, value, { anchor: "middle", weight: 600, size, fill });
}
function card(x, y, value, weave) {
    const back = value === "??";
    const suit = "♣♦♥♠"["cdhs".indexOf(value[1])];
    const color = suit === "♥" || suit === "♦" ? "#bd2340" : "#122035";
    const face = back
        ? `<path d="${roundedRect(3, 3, 40, 60, 4)}" fill="url(#${weave})"/>`
        : label(10, 12, value[0], 16, color) + label(10, 28, suit, 14, color) + label(29, 46, suit, 26, color);
    return `<g transform="translate(${n(x)} ${n(y)})"><path d="${roundedRect(0, 2, 46, 66, 5)}" fill="#092f2b"/><path d="${roundedRect(0, 0, 46, 66, 5)}" fill="#fffdf6"/>${face}</g>`;
}
function chips(x, y, bet) {
    let pile = "";
    for (let i = 0; i < String(bet).length; i++) {
        pile += `<g transform="translate(${n(x - 31)} ${n(y + 4 - i * 2)}) scale(1 0.65)"><circle cx="0" cy="0" r="12" fill="#cd3844" stroke="#591b28"/><path d="M-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0" fill="none" stroke="#fffdf6" stroke-width="3" stroke-dasharray="4 4"/></g>`;
    }
    return pile + label(x + 14, y, String(bet), 14, "#ffe1a0");
}
export function drawBlackjack(data, { theme, id, maxWidth, played }) {
    const { frames } = data;
    const margin = 12;
    const width = Math.max(300, Math.min(680, maxWidth));
    const mid = width / 2;
    const inner = width - 2 * margin;
    const head = heading(theme, data.title || "Blackjack", data.subtitle, SPACE.margin, SPACE.margin, width - 2 * SPACE.margin);
    const top = SPACE.margin + head.height;
    const split = frames.some(frame => frame.hands.length === 2);
    const longest = Math.max(...frames.flatMap(frame => frame.hands.map(hand => hand.cards.length)));
    const stacked = split && (width < 520 || longest > 10);
    const heightOfTable = stacked ? 510 : 360;
    const foot = caption(theme, data.caption, SPACE.margin, top + heightOfTable + 14, width - 2 * SPACE.margin);
    const height = top + heightOfTable + foot.height + SPACE.margin;
    const weave = `${id}-weave`;
    const defs = `<defs><pattern id="${weave}" width="8" height="8" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="8" height="8" fill="#243777"/><path d="M0 0L8 8M0 8L8 0" fill="none" stroke="#91adf5"/></pattern></defs>`;
    const rail = `<path d="${roundedRect(margin, top, inner, heightOfTable, 52)}" fill="#19283e"/><path d="${roundedRect(margin + 9, top + 9, inner - 18, heightOfTable - 18, 44)}" fill="#09594a" stroke="#e5bc70"/>`;
    const seen = new Set();
    let content = "";
    const handWidth = split && !stacked ? inner / 2 - 24 : inner - 38;
    function spread(cx, y, index, count, value) {
        // Keep each rank visible in long hands without moving earlier cards on every hit.
        const scale = Math.min(1, handWidth / (46 + 18 * (count - 1)));
        const gap = Math.min(51, (handWidth / scale - 46) / Math.max(1, count - 1));
        const offset = (index - (count - 1) / 2) * gap;
        const face = card(offset - 23, -33, value, weave);
        return `<g transform="translate(${n(cx)} ${n(y + 33)}) scale(${n(scale)})">${face}</g>`;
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
                art = label(mid, top + 147, value, 15, "#ffe1a0");
            else if (slot === "dealer")
                art = label(mid, top + 37, value, 16);
            else if (slot.startsWith("d"))
                art = spread(mid, top + 55, Number(slot.slice(1)), dealerCount, value);
            else {
                const two = slot.startsWith("split");
                const second = slot.startsWith("split1");
                const cx = two && !stacked ? mid + (second ? 1 : -1) * inner / 4 : mid;
                const y = top + 185 + (stacked && second ? 150 : 0);
                const cardIndex = slot.indexOf("card");
                if (cardIndex >= 0) {
                    const count = Math.max(...frames.filter(f => f.hands.length === (two ? 2 : 1)).map(f => f.hands[second ? 1 : 0].cards.length));
                    art = spread(cx, y + 20, Number(slot.slice(cardIndex + 4)), count, value);
                }
                else if (slot.endsWith("bet"))
                    art = chips(cx, y + 116, Number(value));
                else
                    art = label(cx, y, value, 14);
            }
            content += mark(key, art);
        }
    }
    const frame = frames[played];
    const players = describe(frame).map((name, i) => `${name}, ${frame.hands[i].cards.join(" ")}, bet ${frame.hands[i].bet}`);
    const description = [data.title || "Blackjack", frame.action, `Dealer ${frame.dealer.join(" ")}`, ...players].join(". ");
    const open = openFigure(theme, { width, height, id, label: description, dots: false, cards: false });
    return { width, height, svg: open + defs + head.svg + rail + content + foot.svg + "</svg>" };
}
