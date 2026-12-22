import { caption, heading, openFigure, textAt } from "../paint.js";
import { n } from "../svg.js";
import { measure, wrap } from "../text.js";
import { LEADING, SPACE, TYPE } from "../theme.js";
const GAP = 22;
const ROW_GAP = 22;
const HEAD_GAP = 8;
const CAPTION_GAP = 16;
/** Panels are for print, where type a little under what a screen needs still reads. */
const READABLE = 9.5;
/** The most panels in a row that are each at least `least` wide. */
function columnsFor(count, inner, least) {
    let columns = count <= 4 ? 2 : 3;
    if (count === 1)
        columns = 1;
    while (columns > 1 && (inner - GAP * (columns - 1)) / columns < least)
        columns -= 1;
    return columns;
}
function tagOf(index) {
    return `(${String.fromCharCode(97 + (index % 26))})`;
}
/** The picture's own `svg` element opened again as one nested at `(x, y)`, `width` wide. */
function nested(picture, x, y, width) {
    const height = (picture.height * width) / picture.width;
    const body = picture.svg.slice(picture.svg.indexOf(">") + 1);
    return `<svg x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(picture.width)} ${n(picture.height)}">${body}`;
}
/** The panels set `columns` to a row, from `top` down. */
function layPanels(theme, inner, columns, top0, count, pictureAt, captionLines, cut) {
    const cell = (inner - GAP * (columns - 1)) / columns;
    let body = "";
    let y = top0;
    let smallest = 1;
    for (let first = 0; first < count; first += columns) {
        const row = [];
        for (let column = 0; column < columns && first + column < count; column++) {
            const picture = pictureAt(first + column, Math.floor(cell));
            const tag = tagOf(first + column);
            const tagWidth = measure(`${tag} `, TYPE.subtitle, 600);
            const lines = picture.caption === "" ? [""] : wrap(picture.caption, cell - tagWidth, TYPE.subtitle, 400, captionLines);
            if (lines.at(-1).endsWith("…") && !picture.caption.endsWith("…"))
                cut.add(tag);
            row.push({ picture, lines, x: SPACE.margin + column * (cell + GAP) });
        }
        const headLines = Math.max(...row.map((entry) => entry.lines.length));
        const top = y + headLines * LEADING.subtitle + HEAD_GAP;
        let rowHeight = 0;
        row.forEach((entry, column) => {
            const tag = tagOf(first + column);
            const tagWidth = measure(`${tag} `, TYPE.subtitle, 600);
            body += textAt(entry.x, y + LEADING.subtitle / 2, tag, { size: TYPE.subtitle, weight: 600, fill: theme.text });
            entry.lines.forEach((line, k) => {
                body += textAt(entry.x + tagWidth, y + LEADING.subtitle / 2 + k * LEADING.subtitle, line, { size: TYPE.subtitle, fill: theme.textMuted });
            });
            const shown = Math.min(cell, entry.picture.width);
            smallest = Math.min(smallest, shown / entry.picture.width);
            body += nested(entry.picture, entry.x + (cell - shown) / 2, top, shown);
            rowHeight = Math.max(rowHeight, (entry.picture.height * shown) / entry.picture.width);
        });
        y = top + rowHeight + ROW_GAP;
    }
    return { body, bottom: y - ROW_GAP, smallest, cell };
}
export function renderStepPanels(theme, id, maxWidth, titles, count, pictureAt, options, report) {
    const width = Math.max(280, Math.round(maxWidth));
    const inner = width - 2 * SPACE.margin;
    const head = heading(theme, titles.title, titles.subtitle, SPACE.margin, SPACE.margin, inner);
    const top = SPACE.margin + head.height;
    // Fewer panels to a row until their text can be read; one to a row is as large as they get.
    let columns = columnsFor(count, inner, options.leastPanel);
    const captionLines = options.captionLines ?? 3;
    let cut = new Set();
    let laid = layPanels(theme, inner, columns, top, count, pictureAt, captionLines, cut);
    while (columns > 1 && TYPE.node * laid.smallest < READABLE) {
        columns -= 1;
        cut = new Set();
        laid = layPanels(theme, inner, columns, top, count, pictureAt, captionLines, cut);
    }
    if (TYPE.node * laid.smallest < READABLE) {
        const size = Math.round(TYPE.node * laid.smallest * 10) / 10;
        report.must("steps as panels", `each panel is ${Math.round(laid.cell)} px wide and its text ${size} px (under ${READABLE} px): use fewer nodes or shorter labels`);
    }
    // Said only where a caption may be as long as a lesson: elsewhere three lines hold all but the widest.
    if (options.captionLines !== undefined && cut.size > 0)
        report.note("steps as panels", `the captions of ${[...cut].join(", ")} are cut to fit: say less, use shorter words, or draw it wider`);
    let body = head.svg + laid.body;
    let y = laid.bottom;
    const foot = caption(theme, titles.caption, SPACE.margin, y + CAPTION_GAP, inner);
    body += foot.svg;
    if (foot.height > 0)
        y += CAPTION_GAP + foot.height;
    const height = Math.ceil(y + SPACE.margin);
    const opening = openFigure(theme, { id, width, height, dots: false, cards: false, label: titles.title || "figure in steps" });
    return { svg: `${opening}${body}</svg>`, width, height };
}
