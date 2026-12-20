import { LIMITS } from "../limits.js";
import { ELEMENTS, perceive } from "./graph.js";
/**
 * Reading SMILES, the line notation a molecule is written in (`CCO` is ethanol, `c1ccccc1` benzene). Written for
 * this engine from the notation's published description. It reads the organic subset (B, C, N, O, P, S, F, Cl, Br,
 * I and their aromatic forms), atoms in brackets with an isotope, hydrogens and a charge, single, double, triple,
 * quadruple and aromatic bonds, branches, ring closures (`1` to `9`, `%10` to `%99`), separate pieces (`.`) and
 * reactions (`A.B>>C`). Chirality (`@`), atom classes (`:1`) and the directions of double bonds (`/`, `\`) are
 * read and not drawn.
 *
 * Bounded before it is read: at most `SMILES_LIMITS.chars` characters, `heavyAtoms` atoms other than hydrogen,
 * branches `depth` deep. It never throws: what it cannot read is said, with the place in the text where it stopped.
 */
export const SMILES_LIMITS = {
    chars: LIMITS.smiles,
    heavyAtoms: LIMITS.heavyAtoms,
    /** Every atom, hydrogens written as atoms ([H]) among them. */
    atoms: LIMITS.atoms,
    depth: LIMITS.branchDepth,
};
const ORGANIC = new Set(["B", "C", "N", "O", "P", "S", "F", "Cl", "Br", "I"]);
const AROMATIC_ORGANIC = new Set(["b", "c", "n", "o", "p", "s"]);
/** The elements that may be written aromatic in brackets, in lower case. */
const AROMATIC_BRACKET = new Set(["b", "c", "n", "o", "p", "s", "se", "as", "te", "si"]);
const ELEMENT_SET = new Set(ELEMENTS);
const BOND_ORDER = { "-": 1, "=": 2, "#": 3, $: 4, ":": 1, "/": 1, "\\": 1 };
class Stop extends Error {
}
/** Reads a SMILES string into a molecule, or says where and why it could not. */
export function readSmiles(text) {
    try {
        return { ok: true, molecule: new Reader(text).read() };
    }
    catch (error) {
        if (error instanceof Stop)
            return { ok: false, error: error.message };
        return { ok: false, error: "could not be read" };
    }
}
/** One character of the SMILES as a message shows it. */
function shownChar(ch) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x21 && code < 0x7f && ch !== '"')
        return `"${ch}"`;
    return `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
}
class Reader {
    text;
    at = 0;
    atoms = [];
    bonds = [];
    bonded = new Set();
    heavy = 0;
    side = 0;
    reaction = false;
    constructor(text) {
        this.text = text;
    }
    stop(message) {
        throw new Stop(message);
    }
    /** Where the reader is, as a message says it: counted from 1. */
    get place() {
        return `character ${this.at + 1}`;
    }
    read() {
        const text = this.text;
        if (text.length === 0)
            this.stop("is empty: write the molecule as SMILES, such as CCO for ethanol");
        if (text.length > SMILES_LIMITS.chars)
            this.stop(`is ${text.length} characters; the most is ${SMILES_LIMITS.chars}`);
        let previous = -1;
        let bond;
        const branches = [];
        const rings = new Map();
        while (this.at < text.length) {
            const ch = text[this.at];
            if (ch === "(") {
                if (previous < 0)
                    this.stop(`"(" at ${this.place} has no atom before it to branch from`);
                if (bond !== undefined)
                    this.stop(`a bond before "(" at ${this.place}: put the bond inside the branch`);
                if (branches.length >= SMILES_LIMITS.depth)
                    this.stop(`branches are nested more than ${SMILES_LIMITS.depth} deep at ${this.place}`);
                branches.push(previous);
                this.at += 1;
                continue;
            }
            if (ch === ")") {
                if (branches.length === 0)
                    this.stop(`")" at ${this.place} closes no branch`);
                if (bond !== undefined)
                    this.stop(`a bond before ")" at ${this.place} leads to no atom`);
                if (text[this.at - 1] === "(")
                    this.stop(`the branch closed at ${this.place} is empty`);
                previous = branches.pop();
                this.at += 1;
                continue;
            }
            if (ch in BOND_ORDER) {
                if (previous < 0)
                    this.stop(`the bond ${shownChar(ch)} at ${this.place} has no atom before it`);
                if (bond !== undefined)
                    this.stop(`two bonds in a row at ${this.place}`);
                bond = { order: BOND_ORDER[ch], aromatic: ch === ":", said: true };
                this.at += 1;
                continue;
            }
            if (ch === ".") {
                if (bond !== undefined)
                    this.stop(`a bond before "." at ${this.place} leads to no atom`);
                if (branches.length > 0)
                    this.stop(`"." at ${this.place} is inside a branch`);
                previous = -1;
                this.at += 1;
                continue;
            }
            if (ch === ">") {
                if (bond !== undefined || branches.length > 0 || rings.size > 0)
                    this.stop(`">" at ${this.place} comes before a bond, a branch or a ring is closed`);
                if (this.side >= 2)
                    this.stop(`a reaction has three parts at most (reactants>agents>products); another ">" at ${this.place}`);
                this.side += 1;
                this.reaction = true;
                previous = -1;
                this.at += 1;
                continue;
            }
            if ((ch >= "0" && ch <= "9") || ch === "%") {
                if (previous < 0)
                    this.stop(`the ring number at ${this.place} has no atom before it`);
                const start = this.at;
                const number = this.ringNumber();
                const open = rings.get(number);
                if (open === undefined) {
                    rings.set(number, { atom: previous, bond, at: start });
                }
                else {
                    rings.delete(number);
                    if (open.bond !== undefined && bond !== undefined && open.bond.order !== bond.order)
                        this.stop(`ring ${number} is closed at character ${start + 1} with another bond than it was opened with`);
                    if (open.atom === previous)
                        this.stop(`ring ${number} at character ${start + 1} closes on the atom that opened it`);
                    this.addBond(open.atom, previous, bond ?? open.bond, `ring ${number} at character ${start + 1}`);
                }
                bond = undefined;
                continue;
            }
            if (ch === "[" || /[A-Za-z*]/.test(ch)) {
                const atom = ch === "[" ? this.bracketAtom() : this.organicAtom();
                if (previous >= 0)
                    this.addBond(previous, atom, bond, `the atom at ${this.place}`);
                bond = undefined;
                previous = atom;
                continue;
            }
            if (/\s/.test(ch))
                this.stop(`has a space at ${this.place}: a SMILES is one word`);
            this.stop(`${shownChar(ch)} at ${this.place} is not part of SMILES`);
        }
        if (bond !== undefined)
            this.stop("ends with a bond that leads to no atom");
        if (branches.length > 0)
            this.stop(`a branch "(" is never closed with ")"`);
        for (const [number, open] of rings)
            this.stop(`ring ${number}, opened at character ${open.at + 1}, is never closed`);
        if (this.atoms.length === 0)
            this.stop("has no atoms");
        return perceive(this.atoms, this.bonds, this.reaction);
    }
    ringNumber() {
        const text = this.text;
        if (text[this.at] !== "%") {
            this.at += 1;
            return Number(text[this.at - 1]);
        }
        const digits = text.slice(this.at + 1, this.at + 3);
        if (!/^\d\d$/.test(digits))
            this.stop(`"%" at ${this.place} is not followed by a two-digit ring number`);
        this.at += 3;
        return Number(digits);
    }
    addAtom(atom) {
        if (atom.element !== "H")
            this.heavy += 1;
        if (this.heavy > SMILES_LIMITS.heavyAtoms)
            this.stop(`has more than ${SMILES_LIMITS.heavyAtoms} atoms other than hydrogen; draw a smaller molecule, or a part of it`);
        if (this.atoms.length >= SMILES_LIMITS.atoms)
            this.stop(`has more than ${SMILES_LIMITS.atoms} atoms`);
        this.atoms.push({ ...atom, part: 0, side: this.side });
        return this.atoms.length - 1;
    }
    addBond(a, b, written, where) {
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        if (this.bonded.has(key))
            this.stop(`${where} bonds two atoms that are already bonded`);
        this.bonded.add(key);
        const bothAromatic = this.atoms[a].aromatic && this.atoms[b].aromatic;
        const aromatic = written === undefined ? bothAromatic : written.aromatic;
        const order = written === undefined ? 1 : written.order;
        this.bonds.push({ a, b, order, aromatic, ring: false });
    }
    organicAtom() {
        const text = this.text;
        const two = text.slice(this.at, this.at + 2);
        if (two === "Cl" || two === "Br") {
            this.at += 2;
            return this.addAtom({ element: two, aromatic: false, charge: 0, isotope: 0, hydrogens: 0, bracket: false });
        }
        const ch = text[this.at];
        if (ch === "*") {
            this.at += 1;
            return this.addAtom({ element: "*", aromatic: false, charge: 0, isotope: 0, hydrogens: 0, bracket: false });
        }
        if (ORGANIC.has(ch)) {
            this.at += 1;
            return this.addAtom({ element: ch, aromatic: false, charge: 0, isotope: 0, hydrogens: 0, bracket: false });
        }
        if (AROMATIC_ORGANIC.has(ch)) {
            this.at += 1;
            return this.addAtom({ element: ch.toUpperCase(), aromatic: true, charge: 0, isotope: 0, hydrogens: 0, bracket: false });
        }
        const word = /^[A-Za-z][a-z]?/.exec(text.slice(this.at))?.[0] ?? ch;
        if (ELEMENT_SET.has(word) || ELEMENT_SET.has(ch))
            this.stop(`${shownChar(ch)} at ${this.place}: an element outside B, C, N, O, P, S, F, Cl, Br, I goes in brackets, as [${ELEMENT_SET.has(word) ? word : ch}]`);
        this.stop(`${shownChar(ch)} at ${this.place} is not an element`);
    }
    /** An atom in brackets: `[` isotope? symbol chirality? hydrogens? charge? class? `]`. */
    bracketAtom() {
        const text = this.text;
        const open = this.at;
        const close = text.indexOf("]", open);
        if (close === -1 || close - open > 20)
            this.stop(`"[" at ${this.place} is never closed with "]"`);
        const inside = text.slice(open + 1, close);
        const where = `the bracket atom at character ${open + 1}`;
        const match = /^(\d{0,3})(\*|[A-Z][a-z]?|[a-z][a-z]?)(@{0,2}(?:TH[12]|AL[12]|SP[123]|TB\d{1,2}|OH\d{1,2})?)(H\d?)?((?:\+{1,3}|-{1,3})|[+-]\d{1,2})?(:\d{1,4})?$/.exec(inside);
        if (match === null)
            this.stop(`${where} cannot be read: write it as [isotope? symbol H-count? charge?], such as [NH4+] or [13CH3]`);
        const isotope = match[1] === "" ? 0 : Number(match[1]);
        let symbol = match[2];
        let aromatic = false;
        if (symbol !== "*" && symbol[0] === symbol[0].toLowerCase()) {
            if (!AROMATIC_BRACKET.has(symbol)) {
                // "[cH]" reads as c and H; "[sc]" is no element.
                this.stop(`${where}: "${symbol}" is not an aromatic element (b, c, n, o, p, s, se, as, te)`);
            }
            aromatic = true;
            symbol = symbol[0].toUpperCase() + symbol.slice(1);
        }
        if (symbol !== "*" && !ELEMENT_SET.has(symbol))
            this.stop(`${where}: "${symbol}" is not an element`);
        const hydrogens = match[4] === undefined ? 0 : match[4].length === 1 ? 1 : Number(match[4].slice(1));
        let charge = 0;
        const written = match[5];
        if (written !== undefined) {
            const sign = written[0] === "+" ? 1 : -1;
            charge = /\d/.test(written) ? sign * Number(written.slice(1)) : sign * written.length;
        }
        if (Math.abs(charge) > 8)
            this.stop(`${where}: a charge of ${charge} is not one an atom has`);
        this.at = close + 1;
        return this.addAtom({ element: symbol, aromatic, charge, isotope, hydrogens, bracket: true });
    }
}
