/**
 * A molecule as a graph: its atoms, its bonds, and what is worked out from them (which bonds are in rings, where the
 * double bonds of an aromatic ring go, how many hydrogens each atom carries). Made from a SMILES string by
 * `smiles.ts`; drawn flat by `layout.ts` and `render.ts`. Nothing here knows about drawing, so a 3D view can be built
 * on the same graph.
 */

export interface Atom {
  /** The element's symbol ("C", "Cl"), or "*" for any atom. */
  element: string;
  /** Written in lower case in the SMILES: part of an aromatic ring. */
  aromatic: boolean;
  charge: number;
  /** The mass number written before the symbol, or 0. */
  isotope: number;
  /** Hydrogens on the atom that are not atoms of their own: implicit, or counted in a bracket. */
  hydrogens: number;
  /** Written in brackets: its hydrogens and charge are as written, never worked out. */
  bracket: boolean;
  /** The connected piece of the molecule it belongs to, from 0. */
  part: number;
  /** In a reaction: 0 for the reactants, 1 for what is written over the arrow, 2 for the products. 0 otherwise. */
  side: number;
}

export interface Bond {
  a: number;
  b: number;
  /** 1, 2, 3 or 4. An aromatic bond is given 1 or 2, so the ring is drawn with alternating double bonds. */
  order: number;
  aromatic: boolean;
  /** In a ring. */
  ring: boolean;
}

export interface Molecule {
  atoms: Atom[];
  bonds: Bond[];
  /** For each atom, the indices of its bonds. */
  bondsOf: number[][];
  /** How many connected pieces it has. */
  parts: number;
  /** Whether it is a reaction (`A>>B`). */
  reaction: boolean;
  /** What is wrong with it as chemistry, for whoever wrote it: an atom with too many bonds, a ring with no Kekulé form. */
  problems: string[];
}

/** Every element's symbol, by atomic number from 1. */
export const ELEMENTS: readonly string[] = (
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc " +
  "Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po " +
  "At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og"
).split(" ");

/** The usual valences of the elements whose hydrogens are worked out, lowest first. */
const VALENCES: Readonly<Record<string, readonly number[]>> = {
  B: [3],
  C: [4],
  N: [3, 5],
  O: [2],
  P: [3, 5],
  S: [2, 4, 6],
  F: [1],
  Cl: [1],
  Br: [1],
  I: [1],
  Si: [4],
  As: [3, 5],
  Se: [2, 4, 6],
  Te: [2, 4, 6],
};

/** The elements a charge takes a bond from (carbon's group), or gives one to (boron); the rest take `valence + charge`. */
const LOSES_EITHER_WAY = new Set(["C", "Si"]);
const BORON = "B";

/** The valences an element has with a charge: a nitrogen with + makes four bonds, an oxygen with − one. */
export function valencesOf(element: string, charge: number): number[] {
  const base = VALENCES[element];
  if (base === undefined) return [];
  let shifted: number[];
  if (charge === 0) shifted = [...base];
  else if (LOSES_EITHER_WAY.has(element)) shifted = base.map((v) => v - Math.abs(charge));
  else if (element === BORON) shifted = base.map((v) => v - charge);
  else shifted = base.map((v) => v + charge);
  return shifted.filter((v) => v >= 0);
}

/** The smallest valence of `valences` that is at least `used`, or nothing. */
function fitting(valences: readonly number[], used: number): number | undefined {
  return valences.find((v) => v >= used);
}

/** The total order of an atom's bonds, an aromatic bond counted as 1. */
function bondSum(molecule: Molecule, atom: number, aromaticAsOne: boolean): number {
  let sum = 0;
  for (const k of molecule.bondsOf[atom]!) {
    const bond = molecule.bonds[k]!;
    sum += aromaticAsOne && bond.aromatic ? 1 : bond.order;
  }
  return sum;
}

/** Marks every bond that lies on a cycle: a bond is in a ring when it is not a bridge. */
function markRings(molecule: Molecule): void {
  const n = molecule.atoms.length;
  const order = new Array<number>(n).fill(-1);
  const low = new Array<number>(n).fill(0);
  let time = 0;
  // A bond that closes a cycle is in a ring; one the walk goes along is in a ring unless it is a bridge.
  for (const bond of molecule.bonds) bond.ring = true;
  // Walked with a stack of its own: no recursion, however long a chain.
  for (let root = 0; root < n; root++) {
    if (order[root] !== -1) continue;
    const stack: { atom: number; via: number; next: number }[] = [{ atom: root, via: -1, next: 0 }];
    order[root] = low[root] = time++;
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const bonds = molecule.bondsOf[top.atom]!;
      if (top.next < bonds.length) {
        const k = bonds[top.next++]!;
        if (k === top.via) continue;
        const bond = molecule.bonds[k]!;
        const other = bond.a === top.atom ? bond.b : bond.a;
        if (order[other] === -1) {
          order[other] = low[other] = time++;
          stack.push({ atom: other, via: k, next: 0 });
        } else low[top.atom] = Math.min(low[top.atom]!, order[other]!);
        continue;
      }
      stack.pop();
      const parent = stack[stack.length - 1];
      if (parent === undefined) continue;
      low[parent.atom] = Math.min(low[parent.atom]!, low[top.atom]!);
      const bond = molecule.bonds[top.via]!;
      bond.ring = low[top.atom]! <= order[parent.atom]!;
    }
  }
}

/** Numbers the connected pieces, and gives each atom its piece. */
function markParts(molecule: Molecule): void {
  let parts = 0;
  const seen = new Array<boolean>(molecule.atoms.length).fill(false);
  for (let start = 0; start < molecule.atoms.length; start++) {
    if (seen[start]) continue;
    const waiting = [start];
    seen[start] = true;
    while (waiting.length > 0) {
      const atom = waiting.pop()!;
      molecule.atoms[atom]!.part = parts;
      for (const k of molecule.bondsOf[atom]!) {
        const bond = molecule.bonds[k]!;
        const other = bond.a === atom ? bond.b : bond.a;
        if (!seen[other]) {
          seen[other] = true;
          waiting.push(other);
        }
      }
    }
    parts += 1;
  }
  molecule.parts = parts;
}

/** How many tries the search for a Kekulé form may make: far more than any real ring system needs. */
const KEKULE_BUDGET = 20_000;

/**
 * Gives the bonds of every aromatic ring a Kekulé form: each atom that needs a double bond gets exactly one. An
 * aromatic nitrogen written without its hydrogen (`c1ccnc1` for pyrrole) may be left without one, and then carries
 * the hydrogen instead. Returns the atoms that needed a double bond and got none.
 */
function kekulise(molecule: Molecule): number[] {
  const { atoms, bonds, bondsOf } = molecule;
  const needs = new Array<boolean>(atoms.length).fill(false);
  for (let i = 0; i < atoms.length; i++) {
    const atom = atoms[i]!;
    if (!bondsOf[i]!.some((k) => bonds[k]!.aromatic)) continue;
    const used = bondSum(molecule, i, true) + (atom.bracket ? atom.hydrogens : 0);
    const valence = fitting(valencesOf(atom.element, atom.charge), used);
    needs[i] = valence !== undefined && valence - used >= 1;
  }
  const mayGoWithout = (i: number): boolean => atoms[i]!.element === "N" && !atoms[i]!.bracket;
  const partner = new Array<number>(atoms.length).fill(-1);
  const choices = (i: number): number[] =>
    bondsOf[i]!.filter((k) => {
      const bond = bonds[k]!;
      const other = bond.a === i ? bond.b : bond.a;
      return bond.aromatic && needs[other]! && partner[other] === -1;
    });
  let budget = KEKULE_BUDGET;
  const skipped = new Set<number>();
  const search = (): boolean => {
    if (--budget < 0) return false;
    // The atom with the fewest ways left goes first: a real ring system is then settled with no going back.
    let pick = -1;
    let fewest = Infinity;
    for (let i = 0; i < atoms.length; i++) {
      if (!needs[i] || partner[i] !== -1 || skipped.has(i)) continue;
      const count = choices(i).length;
      if (count < fewest) {
        fewest = count;
        pick = i;
      }
    }
    if (pick === -1) return true;
    for (const k of choices(pick)) {
      const bond = bonds[k]!;
      const other = bond.a === pick ? bond.b : bond.a;
      partner[pick] = other;
      partner[other] = pick;
      if (search()) return true;
      partner[pick] = -1;
      partner[other] = -1;
      if (budget < 0) return false;
    }
    if (!mayGoWithout(pick)) return false;
    skipped.add(pick);
    if (search()) return true;
    skipped.delete(pick);
    return false;
  };
  const found = search();
  if (!found) {
    // No full Kekulé form: as many double bonds as a single pass finds, and the rest said.
    partner.fill(-1);
    for (let i = 0; i < atoms.length; i++) {
      if (!needs[i] || partner[i] !== -1) continue;
      const k = choices(i)[0];
      if (k === undefined) continue;
      const bond = bonds[k]!;
      const other = bond.a === i ? bond.b : bond.a;
      partner[i] = other;
      partner[other] = i;
    }
  }
  for (const bond of bonds) {
    if (!bond.aromatic) continue;
    bond.order = partner[bond.a] === bond.b ? 2 : 1;
  }
  const left: number[] = [];
  for (let i = 0; i < atoms.length; i++) if (needs[i] && partner[i] === -1 && !mayGoWithout(i)) left.push(i);
  return left;
}

/** Works out the hydrogens of every atom not written in brackets, and says of any atom with more bonds than it can have. */
function fillHydrogens(molecule: Molecule): void {
  for (let i = 0; i < molecule.atoms.length; i++) {
    const atom = molecule.atoms[i]!;
    const used = bondSum(molecule, i, false);
    const valences = valencesOf(atom.element, atom.charge);
    if (atom.bracket) {
      const most = valences[valences.length - 1];
      if (most !== undefined && used + atom.hydrogens > most) molecule.problems.push(`atom ${i} (${atom.element}) has ${used + atom.hydrogens} bonds; ${atom.element} has at most ${most}`);
      continue;
    }
    if (valences.length === 0) continue;
    const valence = fitting(valences, used);
    if (valence === undefined) {
      atom.hydrogens = 0;
      molecule.problems.push(`atom ${i} (${atom.element}) has ${used} bonds; ${atom.element} has at most ${valences[valences.length - 1]}`);
      continue;
    }
    atom.hydrogens = valence - used;
  }
}

/**
 * Works out everything about a molecule that the SMILES leaves unsaid, given its atoms and bonds as written: the
 * pieces, the ring bonds, a Kekulé form for aromatic rings, and every implicit hydrogen.
 */
export function perceive(atoms: Atom[], bonds: Bond[], reaction: boolean): Molecule {
  const bondsOf: number[][] = atoms.map(() => []);
  bonds.forEach((bond, k) => {
    bondsOf[bond.a]!.push(k);
    bondsOf[bond.b]!.push(k);
  });
  const molecule: Molecule = { atoms, bonds, bondsOf, parts: 0, reaction, problems: [] };
  markParts(molecule);
  markRings(molecule);
  // Two aromatic atoms joined outside a ring (the bond between two benzene rings of biphenyl) are joined by a single bond.
  for (const bond of bonds) if (bond.aromatic && !bond.ring) bond.aromatic = false;
  const outside = atoms.flatMap((atom, k) => (atom.aromatic && !bondsOf[k]!.some((b) => bonds[b]!.ring) ? [k] : []));
  if (outside.length > 0) molecule.problems.push(`atoms ${outside.slice(0, 6).join(", ")}: written aromatic (in lower case) but in no ring; write them in capitals`);
  const left = kekulise(molecule);
  if (left.length > 0) {
    molecule.problems.push(`atoms ${left.slice(0, 6).join(", ")}: an aromatic ring has no Kekulé form as written; give a pyrrole-type nitrogen its hydrogen ([nH]) or write the ring with = bonds`);
  }
  fillHydrogens(molecule);
  return molecule;
}

/** The atom at the other end of bond `k` from `atom`. */
export function across(molecule: Molecule, k: number, atom: number): number {
  const bond = molecule.bonds[k]!;
  return bond.a === atom ? bond.b : bond.a;
}

/** The atoms bonded to `atom`. */
export function neighboursOf(molecule: Molecule, atom: number): number[] {
  return molecule.bondsOf[atom]!.map((k) => across(molecule, k, atom));
}

/**
 * The smallest set of smallest rings, near enough: for every ring bond, the shortest cycle through it, kept when it
 * is not made of rings already kept. Each ring is its atoms in order round it. As many rings as the molecule has
 * independent cycles, at most.
 */
export function ringsOf(molecule: Molecule): number[][] {
  const { atoms, bonds } = molecule;
  const wanted = bonds.length - atoms.length + molecule.parts;
  if (wanted <= 0) return [];
  const candidates: { atoms: number[]; bonds: number[] }[] = [];
  const keys = new Set<string>();
  bonds.forEach((bond, k) => {
    if (!bond.ring) return;
    const path = shortestPath(molecule, bond.b, bond.a, k);
    if (path === undefined) return;
    const cycleBonds = [...path.bonds, k].sort((x, y) => x - y);
    const key = cycleBonds.join(",");
    if (keys.has(key)) return;
    keys.add(key);
    candidates.push({ atoms: path.atoms, bonds: cycleBonds });
  });
  candidates.sort((x, y) => x.atoms.length - y.atoms.length);
  const words = Math.ceil(bonds.length / 32);
  const basis: Uint32Array[] = [];
  const pivots: number[] = [];
  const rings: number[][] = [];
  for (const candidate of candidates) {
    if (rings.length >= wanted) break;
    const row = new Uint32Array(words);
    for (const k of candidate.bonds) row[k >> 5]! |= 1 << (k & 31);
    // Reduced by the rings kept: what is left over is new.
    basis.forEach((kept, j) => {
      const p = pivots[j]!;
      if ((row[p >> 5]! >>> (p & 31)) & 1) for (let w = 0; w < words; w++) row[w]! ^= kept[w]!;
    });
    let pivot = -1;
    for (let k = 0; k < bonds.length && pivot === -1; k++) if ((row[k >> 5]! >>> (k & 31)) & 1) pivot = k;
    if (pivot === -1) continue;
    basis.push(row);
    pivots.push(pivot);
    rings.push(candidate.atoms);
  }
  return rings;
}

/** The shortest way from `from` to `to` along ring bonds, not using bond `without`: its atoms from `from`, and its bonds. */
function shortestPath(molecule: Molecule, from: number, to: number, without: number): { atoms: number[]; bonds: number[] } | undefined {
  const cameBy = new Map<number, number>([[from, -1]]);
  const waiting = [from];
  for (let head = 0; head < waiting.length; head++) {
    const atom = waiting[head]!;
    if (atom === to) break;
    for (const k of molecule.bondsOf[atom]!) {
      if (k === without || !molecule.bonds[k]!.ring) continue;
      const other = across(molecule, k, atom);
      if (cameBy.has(other)) continue;
      cameBy.set(other, k);
      waiting.push(other);
    }
  }
  if (!cameBy.has(to)) return undefined;
  const path: number[] = [];
  const pathBonds: number[] = [];
  for (let atom = to; atom !== from; ) {
    path.push(atom);
    const k = cameBy.get(atom)!;
    pathBonds.push(k);
    atom = across(molecule, k, atom);
  }
  path.push(from);
  path.reverse();
  return { atoms: path, bonds: pathBonds };
}
