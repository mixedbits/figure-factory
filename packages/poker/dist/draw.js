import { caption, heading, mark, n, openFigure, roundedRect, SPACE, textAt } from "figurefactory/kind";
import { GAMES } from "./read.js";
// The player changes only the marks whose values changed. All other artwork stays in place.
function panels(data) {
    const seen = new Map();
    return data.frames.map(frame => {
        const values = [
            frame.street, frame.action, frame.pot, ...Array.from({ length: 5 }, (_, i) => frame.board[i]),
            ...frame.seats.flatMap(seat => [
                seat.id === frame.actor, seat.stack, seat.folded ? "folded" : seat.cards.join(""),
                frame.street === "Showdown" ? 0 : seat.paid,
            ]),
            ...(frame.burned === undefined ? [] : [frame.burned]),
        ];
        return values.map((value, slot) => {
            const key = `${slot}:${value}`;
            if (!seen.has(key))
                seen.set(key, `p${seen.size}`);
            return seen.get(key);
        });
    });
}
export function stepsOf(data) {
    if (data.frames.length < 2)
        return undefined;
    const keys = panels(data);
    const hidden = new Set(keys.slice(1).flat());
    keys[0].forEach(key => hidden.delete(key));
    return {
        hidden: [...hidden],
        steps: data.frames.slice(1).map((frame, index) => {
            const before = keys[index];
            const after = keys[index + 1];
            const hide = before.filter((key, i) => key !== after[i]);
            const show = after.filter((key, i) => key !== before[i]);
            return { caption: frame.action, beats: [{ hide, show }] };
        }),
    };
}
const white = "#fffdf6";
const ink = "#132336";
function box(x, y, w, h, radius, fill, stroke = "none", thickness = 1) {
    return `<path d="${roundedRect(x, y, w, h, radius)}" fill="${fill}" stroke="${stroke}" stroke-width="${thickness}"/>`;
}
function label(x, y, value, size = 14, fill = white) {
    return textAt(x, y, value, { size, fill, weight: 600, anchor: "middle" });
}
function place(x, y, art, scale = 1) {
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})">${art}</g>`;
}
function disc(x, y, radius, fill, stroke) {
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${radius}" fill="${fill}" stroke="${stroke}"/>`;
}
function chipArt(color) {
    return `<g transform="scale(1 0.62)">${disc(0, 0, 12, color, "#112735")}
    <path d="M-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0" fill="none" stroke="${white}" stroke-width="3" stroke-dasharray="4 4"/>
    ${disc(0, 0, 6, color, white)}</g>`.replace(/>\s+</g, "><");
}
function chips(id, x, y, amount) {
    if (!amount)
        return "";
    const stacks = Math.min(3, 1 + Math.floor(Math.log10(amount)));
    let art = "";
    for (let i = 0; i < stacks; i++) {
        const count = Math.min(7, Math.ceil(Math.log2(amount + 1)) - i);
        for (let j = 0; j < count; j++) {
            art += `<use href="#${id}-chip${i}" transform="translate(${(i - (stacks - 1) / 2) * 19} ${i * 2 - j * 3})"/>`;
        }
    }
    return place(x, y, art);
}
function card(id, value, exposed = false) {
    const face = box(0, 2, 42, 59, 5, "#07392e") + box(0, 0, 42, 59, 5, exposed ? "#d5f9ed" : white, "#bac9c9");
    if (value === "??") {
        return face + box(3, 3, 36, 53, 3, "#243977")
            + box(5, 5, 32, 49, 2, `url(#${id}-weave)`, "#c5d6fb")
            + `<path d="M21 16l10 13-10 13-10-13Z" fill="#243977" stroke="#f5d692"/>`
            + label(21, 29, "♦", 14, "#f5d692");
    }
    const suit = { c: "♣", d: "♦", h: "♥", s: "♠" }[value[1]];
    const color = value[1] === "h" || value[1] === "d" ? "#c22642" : ink;
    return face + label(10, 11, value[0], 16, color) + label(10, 26, suit, 13, color)
        + label(26, 41, suit, 25, color);
}
export function drawPoker(data, { theme, id, maxWidth, played }) {
    const marks = new Set(data.mark);
    const width = Math.max(280, Math.min(maxWidth, 800));
    const margin = Math.min(SPACE.margin, Math.floor(width / 22));
    const inner = width - 2 * margin;
    const head = heading(theme, data.title || GAMES[data.game], data.subtitle, margin, margin, inner);
    const top = margin + head.height;
    const active = data.frames[Math.min(played, data.frames.length - 1)];
    const stud = data.game === "stud" || data.game === "stud8";
    const community = !stud && data.game !== "27";
    const seats = active.seats.length;
    // Seat one sits nearest the viewer. Extra rows keep long stud hands legible on narrow screens.
    const columns = Math.min(Math.ceil(seats / 2), Math.max(1, Math.floor((inner - 32) / (stud ? 170 : 146))));
    const near = Math.ceil(seats / 2);
    const rows = Math.ceil(near / columns);
    const rowHeight = 156;
    const center = top + (rows - 1) * rowHeight + 228;
    const bottom = center + (rows - 1) * rowHeight + 228;
    const footer = caption(theme, data.caption, margin, bottom + 10, inner);
    const height = bottom + footer.height + margin + 10;
    const mid = width / 2;
    const description = [
        data.title || GAMES[data.game], active.street, active.action, `Pot ${active.pot}`,
        active.board.length ? `Board ${active.board.join(" ")}` : "",
        active.burned ? `${active.burned} burned` : "",
        marks.size ? `Marked: ${[...marks].join(" ")}` : "",
        ...active.seats.map((seat, index) => `${seat.id}${index === 0 && !stud ? " (dealer)" : ""}, ${seat.stack} chips${seat.folded ? ", folded" : `, ${seat.cards.join(" ")}`}`),
    ].filter(Boolean).join(". ");
    const defs = `<defs><pattern id="${id}-weave" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 0L8 8M0 8L8 0" stroke="#91aaf2" stroke-width="0.9"/></pattern>`
        + ["#dc4051", "#2474c3", "#e7a432"].map((color, i) => `<g id="${id}-chip${i}">${chipArt(color)}</g>`).join("") + "</defs>";
    const radius = columns === 1 && rows === 1 ? Math.min(inner * 0.42, 190) : 64;
    const rail = (inset, fill, stroke) => box(margin + inset, top + 24 + inset, inner - 2 * inset, bottom - top - 48 - 2 * inset, radius - inset, fill, stroke);
    const felt = rail(0, "#132336", "#091a27") + rail(5, "#344054", "#536073")
        + rail(13, "#074338", "#d8b779") + rail(18, "#0c614e", "#0a5645") + rail(29, "none", "#428574");
    const ring = (x, y, w, h, radius, thickness = 3) => box(x, y, w, h, radius, "none", "#73e6ff", thickness);
    const cardRing = (value) => (value && marks.has(value) ? ring(1, 1, 40, 57, 4, 2) : "");
    function table(frame) {
        const board = frame.board;
        const scale = Math.min(1, (inner - 52) / 234);
        const slots = community ? 5 : board.length;
        const street = label(mid, center - 62, frame.street.toUpperCase(), 12, "#a2e4ce");
        const pot = `Pot ${frame.pot}`;
        const amount = label(mid + (frame.pot ? 34 : 0), center - 34, pot, 18) + chips(id, mid - pot.length * 5, center - 32, frame.pot)
            + (marks.has("pot") ? ring(mid - Math.max(58, pot.length * 5 + 44), center - 53, Math.max(116, pot.length * 10 + 88), 34, 17) : "");
        const boardCards = Array(5).fill("");
        for (let i = 0; i < slots; i++) {
            const value = board[i];
            boardCards[i] = place(mid + (i * 48 - (slots * 48 - 6) / 2) * scale, center - 10, (value ? card(id, value) : box(0, 0, 42, 59, 5, "#0a5848", "#589583")) + cardRing(value), scale);
        }
        if (!slots)
            boardCards[0] = label(mid, center + 16, GAMES[data.game], 15, "#a2e4ce");
        return [street, label(mid, center + 67, frame.action, frame.action.length > 24 ? 11 : 13), amount, ...boardCards];
    }
    function seatPanel(frame, index) {
        const seat = frame.seats[index];
        const lower = index < near;
        const offset = lower ? index : index - near;
        const row = Math.floor(offset / columns);
        const count = Math.min(columns, (lower ? near : seats - near) - row * columns);
        const lane = (inner - 36) / count;
        const column = lower ? count - 1 - offset % columns : offset % columns;
        const x = mid + (column - (count - 1) / 2) * lane;
        const y = lower ? bottom - 22 - row * rowHeight : top + 22 + row * rowHeight;
        const direction = lower ? -1 : 1;
        const size = Math.min(1, (lane - 6) / 184);
        const hasButton = index === 0 && !stud;
        const name = `${seat.id}   ·   ${seat.stack}`;
        const accent = frame.actor === seat.id ? box(-71, -17, 142, 34, 17, "none", "#ffce72", 2) : "";
        let badge = box(-71, -17, 142, 34, 17, ink, "#587183", 2);
        if (hasButton)
            badge += disc(-80, 0, 13, white, "#0a1725") + disc(-80, 0, 10, white, "#c2bca9") + label(-80, 0, "D", 13, ink);
        if (frame === data.frames[0])
            fixed += place(x, y, badge, size);
        let art = "";
        const handY = direction * 53;
        if (seat.folded)
            art += label(0, handY, "Folded", 14, "#badace");
        else {
            const gap = Math.min(45, 107 / (seat.cards.length - 1));
            const span = gap * (seat.cards.length - 1) + 42;
            seat.cards.forEach((value, i) => {
                art += place(-span / 2 + gap * i, handY - 29, card(id, value, stud && i >= 2 && i <= 5) + cardRing(value));
            });
        }
        let bet = "";
        if (seat.paid && frame.street !== "Showdown") {
            bet = chips(id, -28, direction * 106 + 3, seat.paid) + label(33, direction * 106, String(seat.paid), 12);
        }
        const compact = inner < 330;
        const bank = columns === 1 && (data.game === "holdem" || inner >= 400)
            ? place(mid + (compact ? 70 : Math.min(120, inner / 2 - 78)), y + direction * 68, chips(id, 0, 0, seat.stack), compact ? 0.68 : 1)
            : "";
        const markedSeat = marks.has(seat.id) ? ring(-94, -24, 173, 48, 24) : "";
        return [
            place(x, y, accent + markedSeat, size),
            place(x, y, label(0, 0, name, name.length > 16 ? 11 : 14), size) + bank,
            place(x, y, art, size),
            place(x, y, bet, size),
        ];
    }
    /** The burned cards, face down and out of play, beside the board. */
    function burnPile(count) {
        if (!count)
            return "";
        // Inside the line on the felt, also where a round table curves in.
        const curve = radius - 29;
        const above = Math.max(0, 94 - (center - top - 24 - radius));
        const right = margin + inner - 36 - curve + Math.sqrt(curve * curve - above * above);
        let art = label(right - 9 - (count - 1) * 2.5, center - 88, "Burn", 11, "#a2e4ce");
        for (let i = 0; i < count; i++)
            art += place(right - 18 - (count - 1 - i) * 5, center - 78, card(id, "??"), 0.44);
        return art;
    }
    let fixed = "";
    // On its own a position names its parts, so that a page showing one after the other can move what changed.
    const alone = data.frames.length === 1;
    const names = ["street", "action", "pot", ...Array.from({ length: 5 }, (_, i) => `board${i}`),
        ...active.seats.flatMap((_, i) => ["turn", "name", "cards", "bet"].map(part => `seat${i}${part}`)), "burn"];
    const keys = panels(data);
    const seen = new Set();
    const content = data.frames.map((frame, index) => {
        const parts = [...table(frame), ...frame.seats.flatMap((_, i) => seatPanel(frame, i)),
            ...(frame.burned === undefined ? [] : [burnPile(frame.burned)])];
        return keys[index].map((key, slot) => {
            if (seen.has(key))
                return "";
            seen.add(key);
            return alone ? `<g data-k="${names[slot]}">${parts[slot]}</g>` : mark(key, parts[slot]);
        }).join("");
    }).join("");
    return { width, height, svg: openFigure(theme, { id, width, height, label: description, dots: false, cards: false })
            + defs + head.svg + felt + fixed + content + footer.svg + "</svg>" };
}
