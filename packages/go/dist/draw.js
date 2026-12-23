import { caption, heading, mark, n, openFigure, roundedRect, SPACE, textAt } from "figurefactory/kind";
import { coordinate, FILES } from "./game.js";
function stoneShading(id) {
    const gradient = (color, highlight, face, edge, rim) => `<radialGradient id="${id}-${color}" cx="0.5" cy="0.5" r="0.5" fx="0.32" fy="0.25">`
        + `<stop offset="0" stop-color="${highlight}"/><stop offset="0.34" stop-color="${face}"/>`
        + `<stop offset="0.91" stop-color="${edge}"/><stop offset="1" stop-color="${rim}"/></radialGradient>`;
    return "<defs>" + gradient("black", "#707780", "#30343b", "#090b10", "#181c22")
        + gradient("white", "#ffffff", "#fffef9", "#d0ccc3", "#b1ada6") + "</defs>";
}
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
function woodBoard(id, left, top, edge, print) {
    const outline = roundedRect(left, top, edge, edge, 6);
    if (print)
        return `<path d="${outline}" fill="#ffffff" stroke="#90602b"/>`;
    // Adjacent fibres follow the same gentle bend, with irregular spacing and widths.
    const grain = [];
    for (let i = 1, x = 5; x < edge - 5; i++, x += 3.6 + 1.7 * Math.sin(i * 2.7)) {
        const bend = 3.5 * Math.sin(x / 31) + 1.4 * Math.cos(x / 11);
        const start = n(left + x);
        const path = `M${start} ${top}c${n(bend)} ${n(edge * 0.38)} ${n(-bend)} ${n(edge * 0.54)} 0 ${edge}`;
        const tone = i % 3 === 0 ? "#fff4c5" : "#a95b1f";
        grain.push(`<path d="${path}" fill="none" stroke="${tone}" stroke-width="${n(1.1 + 0.65 * Math.cos(i * 1.8))}" stroke-opacity="0.14"/>`);
    }
    const gradient = `<linearGradient id="${id}-wood">`
        + '<stop offset="0" stop-color="#dfa45f"/><stop offset="0.24" stop-color="#f1c484"/>'
        + '<stop offset="0.52" stop-color="#e9b36e"/><stop offset="0.79" stop-color="#f2c885"/>'
        + '<stop offset="1" stop-color="#e1a45a"/></linearGradient>';
    return `<defs>${gradient}</defs><path d="${outline}" fill="url(#${id}-wood)" stroke="#90602b"/>` + grain.join("");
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
    const ink = "#432a14";
    let board = woodBoard(id, left, top, edge, theme.print === true);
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
    if (!theme.print && stones.length)
        board += stoneShading(id);
    for (const [index, stone] of stones.entries()) {
        const black = stone.color === "black";
        const flat = black ? "#191e27" : "#fffdf5";
        const fill = theme.print ? flat : `url(#${id}-${stone.color})`;
        const shadow = theme.print ? "" : `<ellipse cx="${n(x(stone.point) + radius * 0.08)}" cy="${n(y(stone.point) + radius * 0.14)}" rx="${n(radius)}" ry="${n(radius * 0.96)}" fill="#331b0c" opacity="0.32"/>`;
        board += mark(`s${index}`, shadow + circle(stone.point, radius, fill, black ? "#080c11" : "#756957", 0.8));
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
