import { caption, heading, mark, n, openFigure, roundedRect, SPACE, textAt } from "figurefactory/kind";
import { coordinate, FILES } from "./game.js";
export function stepsOf(data) {
    if (!data.turns.length)
        return undefined;
    const hidden = [];
    const steps = data.turns.map((turn, i) => {
        const show = [`t${i}`];
        const hide = i ? [`t${i - 1}`] : [];
        data.stones.forEach((stone, index) => {
            if (stone.born === i + 1)
                show.push(`s${index}`);
            if (stone.taken === i + 1)
                hide.push(`s${index}`);
        });
        hidden.push(...show);
        return { caption: turn.caption, beats: [{ show, hide }] };
    });
    return { hidden, steps };
}
export function drawGo(data, { maxWidth, theme, id, played }) {
    const { size, stones, turns } = data;
    const margin = SPACE.margin;
    const cell = Math.max(15, Math.min(52, Math.floor((maxWidth - 2 * margin - 24) / size)));
    const edge = cell * size;
    const width = edge + 24 + 2 * margin;
    const title = data.title || `Go · ${size} × ${size}`;
    const head = heading(theme, title, data.subtitle, margin, margin, width - 2 * margin);
    const left = margin + 24;
    const top = margin + head.height;
    const bottom = top + edge;
    const footer = caption(theme, data.caption, margin, bottom + 56, width - 2 * margin);
    const height = bottom + 56 + footer.height + margin;
    const current = turns[played - 1];
    const visible = stones.filter(s => s.born <= played && (s.taken === undefined || s.taken > played));
    const label = [title, current?.caption, ...visible.map(s => `${s.color} ${coordinate(s.point, size)}`),
        ...data.marks.map(p => `marked ${coordinate(p, size)}`)].filter(Boolean).join(". ");
    const x = (p) => left + (p % size + 0.5) * cell;
    const y = (p) => bottom - (Math.floor(p / size) + 0.5) * cell;
    const circle = (p, radius, fill, stroke = "none", thickness = 1) => `<circle cx="${n(x(p))}" cy="${n(y(p))}" r="${n(radius)}" fill="${fill}" stroke="${stroke}" stroke-width="${thickness}"/>`;
    const text = (cx, cy, value, font = 12) => textAt(cx, cy, value, { size: font, weight: 600, fill: theme.text, anchor: "middle" });
    const wood = theme.print ? "#ffffff" : "#e9b968";
    const ink = "#432a14";
    let board = `<path d="${roundedRect(left, top, edge, edge, 6)}" fill="${wood}" stroke="#90602b"/>`;
    const span = edge - cell;
    let grid = "";
    for (let i = 0; i < size; i++) {
        grid += `M${x(i)} ${y(0)}v-${span}M${x(0)} ${y(i * size)}h${span}`;
        board += text(x(i), bottom + 14, FILES[i]) + text(left - 14, y(i * size), String(i + 1));
    }
    board += `<path d="${grid}" fill="none" stroke="${ink}" stroke-width="1"/>`;
    const middle = (size - 1) / 2;
    const inset = size === 9 ? 2 : 3;
    const stars = [inset, middle, size - 1 - inset];
    for (const row of stars)
        for (const col of stars) {
            if (size === 19 || (row === middle) === (col === middle))
                board += circle(row * size + col, cell * 0.095, ink);
        }
    const places = {};
    for (let p = 0; p < size * size; p++) {
        places[coordinate(p, size)] = { x: x(p) - cell / 2, y: y(p) - cell / 2, w: cell, h: cell };
    }
    const radius = cell * 0.455;
    for (const [index, stone] of stones.entries()) {
        const black = stone.color === "black";
        const art = circle(stone.point, radius, black ? "#191e27" : "#fffdf5", black ? "#080c11" : "#65503b");
        board += mark(`s${index}`, art);
    }
    for (const point of data.marks)
        board += circle(point, cell * 0.32, "none", "#d14624", 2);
    for (const [i, turn] of turns.entries()) {
        let note = text(left + edge / 2, bottom + 39, turn.caption, 14);
        if (turn.point !== undefined)
            note += circle(turn.point, cell * 0.15, turn.color === "black" ? "#ffffff" : "#192331");
        board += mark(`t${i}`, note);
    }
    const start = openFigure(theme, { id, width, height, label, dots: false, cards: false });
    return { width, height, places, svg: start + head.svg + board + footer.svg + "</svg>" };
}
