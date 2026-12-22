import { inCheck, play } from "./rules.js";
/** The moves in a line of a game: numbers, comments, other lines, marks of worth and a result are read past. */
export function wordsOfMoves(value, most) {
    const entries = Array.isArray(value) ? value : [value];
    let wrong;
    let text = "";
    for (const entry of entries) {
        // What comes after was meant for the board after this one: nothing is skipped over.
        if (typeof entry !== "string")
            wrong = "has something that is no text of moves";
        else if (text.length > most)
            wrong = `is longer than ${most} characters`;
        if (typeof entry !== "string" || wrong !== undefined)
            break;
        text += `${entry.slice(0, most + 1)} `;
    }
    if (text.trimEnd().length > most) {
        wrong = `is longer than ${most} characters`;
        // Cut between two moves: a piece of one can be another.
        text = text.slice(0, most + 1).replace(/[^\s,;]*$/, "");
    }
    const line = mainLine(text);
    if (line.open)
        wrong ??= "has a bracket or a brace that is not closed, and what follows it can't be told from a comment";
    const words = line.text
        .replace(/[\u2010-\u2015\u2212]/g, "-")
        .split(/[\s,;]+/)
        .map((word) => word.replace(/^\d{1,4}(?:\.+|…|\))/, ""))
        .filter((word) => word !== "" && !/^(?:\d{1,4}|\.+|…|\$\d+|e\.?p\.?|[!?=\u00b1\u2213\u2a72\u2a71\u25a1\u221e]+|[+-][+-]|1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(word));
    return { words, wrong };
}
/** `text` without its comments, in braces, and its other lines, in brackets that may hold more; and whether one is left open. */
function mainLine(text) {
    let out = "";
    let deep = 0;
    let comment = false;
    for (const character of text) {
        if (comment)
            comment = character !== "}";
        else if (character === "{")
            comment = true;
        else if (character === "(")
            deep += 1;
        else if (character === ")" && deep > 0)
            deep -= 1;
        else if (deep === 0) {
            // A bracket that closes nothing is a number's: `3) Bb5`.
            out += character === ")" ? "." : character;
            continue;
        }
        if (!out.endsWith(" "))
            out += " ";
    }
    return { text: out, open: comment || deep > 0 };
}
/** Plays `words` on from the game's last position. Stops at a move that can't be played, and says why. */
export function playOut(game, words) {
    for (const word of words) {
        const position = game.positions.at(-1);
        const played = play(position, word);
        const number = `${position.fullmove}${position.turn === "w" ? "." : "…"}`;
        if (!played.ok)
            return `${played.error} (at move ${number})`;
        game.moves.push({ move: played.move, san: played.san, side: position.turn, caption: `${number} ${played.san}` });
        game.positions.push(played.position);
    }
    return undefined;
}
export function actorsOf(game) {
    const actors = [];
    const at = new Map();
    const enter = (key, piece, square, there) => {
        const actor = { key, piece, square, there, stands: [square], passes: [] };
        actors.push(actor);
        at.set(square, actor);
        return actor;
    };
    game.positions[0].board.forEach((piece, square) => {
        if (piece !== undefined)
            enter(`p${square}`, piece, square, true);
    });
    const deeds = game.moves.map(({ move }, k) => {
        const taken = move.captured === undefined ? undefined : at.get(move.capturedAt ?? move.to);
        if (taken !== undefined)
            at.delete(move.capturedAt ?? move.to);
        const go = (from, to) => {
            const actor = at.get(from);
            at.delete(from);
            at.set(to, actor);
            actor.stands.push(to);
            actor.passes.push(...passed(from, to));
            return [{ key: actor.key, from, to }];
        };
        const first = { moves: go(move.from, move.to), hide: taken === undefined ? [] : [taken.key], show: [] };
        if (move.promotion !== undefined) {
            first.hide.push(at.get(move.to).key);
            first.show.push(enter(`q${k}`, game.positions[k + 1].board[move.to], move.to, false).key);
        }
        return move.rook === undefined ? [first] : [first, { moves: go(move.rook.from, move.rook.to), hide: [], show: [] }];
    });
    return { actors, deeds };
}
/** The squares between two on a line, or the corner of a knight's L. */
function passed(from, to) {
    const way = wayOf(from, to);
    if (way.length > 1)
        return way.slice(0, -1).map(({ files, ranks }) => from + files + 8 * ranks);
    const { files, ranks } = way[0];
    const far = Math.max(Math.abs(files), Math.abs(ranks));
    return Array.from({ length: far - 1 }, (_, k) => from + ((k + 1) * (files + 8 * ranks)) / far);
}
/** The squares a piece passes on its way, a rank or a file or a diagonal at a time; a knight's L, two and then one. */
function wayOf(from, to) {
    const files = (to & 7) - (from & 7);
    const ranks = (to >> 3) - (from >> 3);
    if (files === 0 || ranks === 0 || Math.abs(files) === Math.abs(ranks))
        return [{ files, ranks }];
    // In steps of one square, so that it goes as fast on both legs.
    return Math.abs(files) > Math.abs(ranks)
        ? [{ files: files / 2, ranks: 0 }, { files, ranks: 0 }, { files, ranks }]
        : [{ files: 0, ranks: ranks / 2 }, { files: 0, ranks }, { files, ranks }];
}
/** The square of a king in check after move `k`, if one is. */
export function checkedAfter(game, k) {
    const position = game.positions[k + 1];
    return inCheck(position) ? position.board.indexOf(position.turn === "w" ? "K" : "k") : undefined;
}
/** What the figure's steps do, by the keys `drawChess` marks: `p…` and `q…` pieces, `t…` the last move, `c…` a check. */
export function stepsOf(data) {
    if (data.steps.length === 0)
        return undefined;
    const { actors, deeds } = actorsOf(data.game);
    const home = new Map(actors.map(({ key, square }) => [key, square]));
    const sign = data.view === "w" ? 1 : -1;
    const offset = (files, ranks) => ({ x: sign * files + 0, y: -sign * ranks + 0 });
    const hidden = actors.filter(({ there }) => !there).map(({ key }) => key);
    const draw = [];
    /** What the last step pointed at, and what says which move was last: each goes when the next comes. */
    let pointed = [];
    let last = [];
    const steps = data.steps.map((step, k) => {
        const hide = [...pointed];
        const [from, to] = step.moves;
        const beats = deeds.slice(from, to).flat().map(({ moves, hide: gone, show }) => {
            const move = {};
            for (const each of moves) {
                // From where it is drawn: where it stood at the start, plus the way it goes now.
                const start = home.get(each.key);
                const [files, ranks] = [(each.from & 7) - (start & 7), (each.from >> 3) - (start >> 3)];
                move[each.key] = wayOf(each.from, each.to).map((way) => offset(files + way.files, ranks + way.ranks));
            }
            return { move, hide: gone, show };
        });
        if (to > from) {
            hide.push(...last);
            last = [`t${k}`, ...(checkedAfter(data.game, to - 1) === undefined ? [] : [`c${k}`])];
            const end = beats.at(-1);
            beats[beats.length - 1] = { ...end, show: [...(end.show ?? []), ...last] };
            hidden.push(...last);
        }
        const arrows = step.arrows.map((_, at) => `a${k}x${at}`);
        pointed = [...(step.marks.length > 0 ? [`m${k}`] : []), ...arrows];
        hidden.push(...pointed);
        draw.push(...arrows);
        return { caption: step.caption, hide, beats, show: pointed };
    });
    return { hidden, draw, steps };
}
