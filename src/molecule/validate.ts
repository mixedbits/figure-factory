import { COLOR_ALIASES, COLORS, MOLECULE_VIEW_ALIASES, MOLECULE_VIEWS, OBJECTS } from "../format.ts";
import { LIMITS } from "../limits.ts";
import { type Bag, isBag, listOf, numberOf, textOf } from "../read.ts";
import { Entry, readName, titlesOf } from "../reading.ts";
import { quoted, type Report } from "../report.ts";
import { HUE_OF } from "../theme.ts";
import type { Molecule } from "./graph.ts";
import { buildModel } from "./geometry.ts";
import { readSmiles } from "./smiles.ts";
import type { Interaction, MarkedAtom, MoleculeSpec, MoleculeView } from "./types.ts";

/**
 * Reading a `molecule` spec: its SMILES, the atoms it marks by number, the interactions between atoms, and what is
 * written over a reaction's arrow. A SMILES that cannot be read refuses the spec, saying where it stopped; an atom
 * number that is not one of the molecule's leaves out what names it.
 */

/** The most problems with a molecule's chemistry said: the first few say enough to fix. */
const MOST_PROBLEMS = 4;

/** Where an atom number is wrong: what it should be. */
function numbering(count: number): string {
  return `atoms are numbered from 0 in the order the SMILES writes them (hydrogens are atoms only when written as [H]), 0 to ${count - 1}`;
}

/** An atom number from a spec: a whole number of one of the molecule's atoms, or nothing. */
function atomNumber(value: unknown, count: number): number | undefined {
  const number = numberOf(value);
  if (number === undefined || !Number.isInteger(number) || number < 0 || number >= count) return undefined;
  return number;
}

function readAtoms(top: Entry, count: number, out: Report): MarkedAtom[] | undefined {
  const raw = listOf(top.raw("atoms"));
  if (out.tooMany("atoms", raw.length, LIMITS.marks)) return undefined;
  const marked: MarkedAtom[] = [];
  const written: Bag[] = [];
  for (let k = 0; k < raw.length; k++) {
    const where = `atoms[${k}]`;
    const one = raw[k];
    if (!isBag(one)) {
      out.leftOut(where, "is not an object; left out");
      continue;
    }
    const entry = new Entry(one, OBJECTS.atom, where, out);
    const at = atomNumber(entry.raw("at"), count);
    if (at === undefined) {
      out.leftOut(`${where}.at`, `is not the number of an atom: ${numbering(count)}; left out`);
      continue;
    }
    if (marked.some((mark) => mark.at === at)) {
      out.leftOut(where, `marks atom ${at} again; left out`);
      continue;
    }
    entry.put("at", at);
    const label = entry.text("label", LIMITS.label);
    const color = readName(entry, "color", COLORS, COLOR_ALIASES, "the atom is not coloured", out);
    if (label === "" && color === undefined) {
      out.leftOut(where, 'has neither a "label" nor a "color"; left out');
      continue;
    }
    marked.push({ at, label, color: color === undefined ? undefined : HUE_OF[color] });
    if (entry.canon !== undefined) written.push(entry.canon);
  }
  if (written.length > 0) top.put("atoms", written);
  return marked;
}

function readInteractions(top: Entry, count: number, out: Report): Interaction[] | undefined {
  const raw = listOf(top.raw("interactions"));
  if (out.tooMany("interactions", raw.length, LIMITS.marks)) return undefined;
  const joins: Interaction[] = [];
  const written: Bag[] = [];
  for (let k = 0; k < raw.length; k++) {
    const where = `interactions[${k}]`;
    const one = raw[k];
    if (!isBag(one)) {
      out.leftOut(where, "is not an object; left out");
      continue;
    }
    const entry = new Entry(one, OBJECTS.interaction, where, out);
    const from = atomNumber(entry.raw("from"), count);
    const to = atomNumber(entry.raw("to"), count);
    if (from === undefined || to === undefined) {
      out.leftOut(where, `needs "from" and "to", each the number of an atom: ${numbering(count)}; left out`);
      continue;
    }
    if (from === to) {
      out.leftOut(where, "joins an atom to itself; left out");
      continue;
    }
    entry.put("from", from);
    entry.put("to", to);
    joins.push({ from, to, label: entry.text("label", LIMITS.label) });
    if (entry.canon !== undefined) written.push(entry.canon);
  }
  if (written.length > 0) top.put("interactions", written);
  return joins;
}

/** The SMILES of a spec as one word: text after a space (a name, a comment) is not part of it. */
function smilesOf(top: Entry, out: Report): string | undefined {
  const raw = top.raw("smiles");
  if (typeof raw !== "string" || raw.trim() === "") {
    out.error("smiles", 'is needed: the molecule as SMILES text, such as "CCO" for ethanol or "c1ccccc1" for benzene');
    return undefined;
  }
  if (raw.length > LIMITS.smiles + 200) {
    out.error("smiles", `is ${raw.length} characters; the most is ${LIMITS.smiles}`);
    return undefined;
  }
  const text = raw.trim();
  const space = text.search(/\s/);
  if (space === -1) return text;
  out.warn("smiles", `"${quoted(text.slice(space).trim())}" after the first space is not SMILES; ignored`);
  return text.slice(0, space);
}

/** How the molecule is drawn: skeletal unless the spec asks for 3D, and a reaction always skeletal. */
/** The most atoms a 3D view draws, hydrogens included: more is unreadable as balls and slow to work out. */
export const MOST_3D_ATOMS = 120;

/** The atoms a 3D view would draw: every atom written, and every hydrogen on them. */
function atomsIn3d(molecule: Molecule): number {
  return molecule.atoms.reduce((sum, atom) => sum + 1 + atom.hydrogens, 0);
}

function viewOf(top: Entry, molecule: Molecule, out: Report): MoleculeView {
  const reaction = molecule.reaction;
  const view = readName(top, "view", MOLECULE_VIEWS, MOLECULE_VIEW_ALIASES, "drawn skeletal", out) ?? "skeletal";
  if (view === "3d" && reaction) {
    out.warn("view", "a reaction is drawn skeletal, its arrow between the two sides; draw a molecule of it in 3D on its own");
    top.put("view", "skeletal");
    return "skeletal";
  }
  if (view === "3d" && atomsIn3d(molecule) > MOST_3D_ATOMS) {
    out.warn("view", `a 3D view draws at most ${MOST_3D_ATOMS} atoms, hydrogens included, and this molecule has ${atomsIn3d(molecule)}; drawn skeletal`);
    top.put("view", "skeletal");
    return "skeletal";
  }
  return view;
}

export function readMolecule(bag: Bag, out: Report): MoleculeSpec | undefined {
  const top = new Entry(bag, OBJECTS.molecule, "spec", out);
  const smiles = smilesOf(top, out);
  if (smiles === undefined) return undefined;
  const read = readSmiles(smiles);
  if (!read.ok) {
    out.error("smiles", `${read.error}`);
    return undefined;
  }
  const molecule = read.molecule;
  top.put("smiles", smiles);
  for (const problem of molecule.problems.slice(0, MOST_PROBLEMS)) out.must("smiles", problem);
  const count = molecule.atoms.length;
  const atoms = readAtoms(top, count, out);
  const interactions = readInteractions(top, count, out);
  if (atoms === undefined || interactions === undefined) return undefined;
  let conditions = "";
  const written = textOf(top.raw("conditions"), LIMITS.label);
  if (written !== "" && !molecule.reaction) out.warn("conditions", 'go over a reaction\'s arrow, and the SMILES is no reaction (write one as "A.B>>C"); ignored');
  else if (written !== "") {
    conditions = written;
    top.put("conditions", written);
  }
  const view = viewOf(top, molecule, out);
  const titles = titlesOf(top);
  out.spec = top.canon;
  const spec: MoleculeSpec = { type: "molecule", ...titles, smiles, molecule, view, atoms, interactions, conditions };
  if (view === "3d") spec.model = buildModel(molecule, interactions);
  return spec;
}
