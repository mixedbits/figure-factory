import { add, cross, dot, norm, scale, sub, unit, type Vec3, X_AXIS, Y_AXIS, Z_AXIS } from "../solid/vec.ts";
import { type Molecule, ringsOf } from "./graph.ts";
import { layOut } from "./layout.ts";
import type { Interaction } from "./types.ts";

/**
 * A molecule in space, for its ball-and-stick view: every atom with a position in ångströms, its hydrogens added as
 * atoms of their own. Worked out from the graph alone, written for this engine:
 *
 * - each atom's steric number (its neighbours and lone pairs) gives the angles round it, as VSEPR has them: 180°,
 *   120° or 109.5°, closed up by lone pairs (water 104.5°, ammonia 107°), and the shapes of five and six;
 * - bond lengths come from a table by element pair and bond order, and the atoms' radii where the table has none;
 * - rings take the angles of their polygon when flat (aromatic) and puckers of their own when not;
 * - the atoms start from the flat layout and are moved until every bond, angle and flat group is right, single
 *   bonds between two tetrahedral atoms are staggered, and no two atoms sit on each other;
 * - separate molecules joined by an interaction are set so a hydrogen bond is straight and 1.9 Å long.
 *
 * Its work is bounded: a fixed number of rounds, fewer the more pairs of atoms there are.
 */

export interface Atom3 {
  element: string;
  charge: number;
  at: Vec3;
  /** The SMILES atom it is; for a hydrogen that was added, the atom it is on. */
  of: number;
  added: boolean;
}

export interface Bond3 {
  a: number;
  b: number;
  order: number;
  aromatic: boolean;
}

export interface Join3 {
  from: number;
  to: number;
  label: string;
}

export interface Model3 {
  /** The SMILES atoms first, by their numbers; then the hydrogens added. */
  atoms: Atom3[];
  bonds: Bond3[];
  neighbours: number[][];
  /** The interactions, between model atoms: a hydrogen bond goes from the hydrogen. */
  joins: Join3[];
  /** Pairs of atoms that still sit closer than they should. */
  crowded: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Data: bond lengths, radii, valence electrons.

/** Bond lengths in ångströms by element pair (in alphabetical order): single, double, triple, aromatic. */
const LENGTHS: Readonly<Record<string, readonly number[]>> = {
  "C-C": [1.54, 1.34, 1.2, 1.39],
  "C-N": [1.47, 1.28, 1.16, 1.34],
  "C-O": [1.43, 1.21, 1.13, 1.36],
  "C-S": [1.82, 1.6, 1.55, 1.71],
  "C-P": [1.84, 1.67, 1.54],
  "C-Si": [1.87],
  "B-C": [1.56],
  "N-N": [1.45, 1.25, 1.1, 1.35],
  "N-O": [1.4, 1.21, 1.06, 1.3],
  "N-S": [1.68, 1.54],
  "N-P": [1.7, 1.58],
  "O-O": [1.48, 1.21],
  "O-S": [1.57, 1.43],
  "O-P": [1.6, 1.48],
  "B-O": [1.36],
  "S-S": [2.05, 1.89],
  "C-H": [1.09],
  "H-N": [1.01],
  "H-O": [0.96],
  "H-S": [1.34],
  "H-P": [1.42],
  "H-H": [0.74],
  "B-H": [1.19],
  "H-Si": [1.48],
  "F-H": [0.92],
  "Cl-H": [1.27],
  "Br-H": [1.41],
  "H-I": [1.61],
  "C-F": [1.35],
  "C-Cl": [1.77],
  "Br-C": [1.94],
  "C-I": [2.14],
  "F-P": [1.56],
  "Cl-P": [2.04],
  "F-S": [1.56],
  "Cl-S": [2.07],
  "B-F": [1.31],
};

/** Single-bond covalent radii in ångströms, for pairs the table has not got. */
const COVALENT: Readonly<Record<string, number>> = {
  H: 0.31, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.57, Si: 1.11, P: 1.07, S: 1.05, Cl: 1.02, As: 1.19, Se: 1.2,
  Br: 1.2, Te: 1.38, I: 1.39, Xe: 1.4, Li: 1.28, Na: 1.66, K: 2.03, Mg: 1.41, Ca: 1.76, Al: 1.21, Fe: 1.32, Cu: 1.32,
  Zn: 1.22,
};
const DEFAULT_COVALENT = 1.4;
/** How much shorter a double, triple, quadruple and aromatic bond is than a single one, where the table has none. */
const ORDER_FACTOR = [1, 1, 0.87, 0.8, 0.75];
const AROMATIC_FACTOR = 0.92;

/** Van der Waals radii in ångströms: how close two atoms that are not bonded may come. */
const VDW: Readonly<Record<string, number>> = { H: 1.2, C: 1.7, N: 1.55, O: 1.52, F: 1.47, P: 1.8, S: 1.8, Cl: 1.75, Br: 1.85, I: 1.98, B: 1.92, Si: 2.1 };
const DEFAULT_VDW = 1.8;
/** Two atoms that are not bonded keep this part of their radii apart; under half of it is crowded. */
const APART = 0.75;
const CROWDED = 0.5;

/** Valence electrons, for counting lone pairs. */
const VALENCE_ELECTRONS: Readonly<Record<string, number>> = {
  H: 1, B: 3, C: 4, N: 5, O: 6, F: 7, Si: 4, P: 5, S: 6, Cl: 7, As: 5, Se: 6, Br: 7, Te: 6, I: 7, Xe: 8,
};

/** Elements whose hydrogen is given to a hydrogen bond. */
const DONORS = new Set(["N", "O", "F", "S"]);
const HYDROGEN_BOND = 1.9;
const HEAVY_CONTACT = 2.9;

export function bondLength(first: string, second: string, order: number, aromatic: boolean): number {
  const key = [first, second].sort().join("-");
  const known = LENGTHS[key];
  if (known !== undefined) {
    if (aromatic) {
      if (known[3] !== undefined) return known[3];
      if (known[1] !== undefined) return (known[0]! + known[1]) / 2;
    }
    const exact = known[Math.max(0, Math.min(order, 4) - 1)];
    if (exact !== undefined) return exact;
  }
  const sum = (COVALENT[first] ?? DEFAULT_COVALENT) + (COVALENT[second] ?? DEFAULT_COVALENT);
  if (aromatic) return sum * AROMATIC_FACTOR;
  return sum * (ORDER_FACTOR[Math.max(1, Math.min(order, 4))] ?? 1);
}

function vdwOf(element: string): number {
  return VDW[element] ?? DEFAULT_VDW;
}

// ---------------------------------------------------------------------------------------------------------------
// The atoms with their hydrogens, and what each centre's shape is.

interface Centre {
  /** Bonds and lone pairs round the atom, as VSEPR counts them. */
  steric: number;
  lonePairs: number;
  /** Flat: three bonds in a plane (an aromatic atom, a carbonyl carbon, an amide nitrogen). */
  planar: boolean;
}

function withHydrogens(molecule: Molecule): { atoms: Atom3[]; bonds: Bond3[]; neighbours: number[][] } {
  const atoms: Atom3[] = molecule.atoms.map((atom, k) => ({ element: atom.element, charge: atom.charge, at: { x: 0, y: 0, z: 0 }, of: k, added: false }));
  const bonds: Bond3[] = molecule.bonds.map((bond) => ({ a: bond.a, b: bond.b, order: bond.order, aromatic: bond.aromatic }));
  molecule.atoms.forEach((atom, k) => {
    for (let h = 0; h < atom.hydrogens; h++) {
      atoms.push({ element: "H", charge: 0, at: { x: 0, y: 0, z: 0 }, of: k, added: true });
      bonds.push({ a: k, b: atoms.length - 1, order: 1, aromatic: false });
    }
  });
  const neighbours: number[][] = atoms.map(() => []);
  for (const bond of bonds) {
    neighbours[bond.a]!.push(bond.b);
    neighbours[bond.b]!.push(bond.a);
  }
  return { atoms, bonds, neighbours };
}

function centresOf(atoms: readonly Atom3[], bonds: readonly Bond3[], neighbours: readonly number[][]): Centre[] {
  const orderSum = atoms.map(() => 0);
  const inPi = atoms.map(() => false);
  const aromatic = atoms.map(() => false);
  for (const bond of bonds) {
    orderSum[bond.a]! += bond.order;
    orderSum[bond.b]! += bond.order;
    if (bond.order >= 2 || bond.aromatic) {
      inPi[bond.a] = true;
      inPi[bond.b] = true;
    }
    if (bond.aromatic) {
      aromatic[bond.a] = true;
      aromatic[bond.b] = true;
    }
  }
  return atoms.map((atom, k) => {
    const degree = neighbours[k]!.length;
    const electrons = VALENCE_ELECTRONS[atom.element];
    let lonePairs = electrons === undefined ? 0 : Math.max(0, Math.floor((electrons - atom.charge - orderSum[k]!) / 2));
    let steric = degree + lonePairs;
    if (steric > 6) {
      lonePairs = Math.max(0, 6 - degree);
      steric = degree + lonePairs;
    }
    // An aromatic atom is flat, and so is a nitrogen next to a double bond: its lone pair is part of the π system.
    const conjugated = atom.element === "N" && degree === 3 && lonePairs === 1 && !inPi[k] && neighbours[k]!.some((other) => inPi[other]);
    if ((aromatic[k] && degree <= 3) || conjugated) {
      if (degree === 3) lonePairs = 0;
      steric = 3;
    }
    return { steric, lonePairs, planar: steric === 3 };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The angles round each atom.

const TETRAHEDRAL = 109.47;

/** The angle between two bonds of an atom with no ring to bend it. */
function plainAngle(centre: Centre): number {
  if (centre.steric <= 2) return 180;
  if (centre.steric === 3) return centre.lonePairs === 1 ? 118 : 120;
  if (centre.lonePairs === 1) return 107;
  if (centre.lonePairs >= 2) return 104.5;
  return TETRAHEDRAL;
}

/** The places round an atom with five or six bonds and lone pairs: lone pairs take the first places. */
const FIVE: readonly Vec3[] = [X_AXIS, { x: -0.5, y: Math.sqrt(3) / 2, z: 0 }, { x: -0.5, y: -Math.sqrt(3) / 2, z: 0 }, Z_AXIS, { x: 0, y: 0, z: -1 }];
const SIX: readonly Vec3[] = [Z_AXIS, { x: 0, y: 0, z: -1 }, X_AXIS, { x: -1, y: 0, z: 0 }, Y_AXIS, { x: 0, y: -1, z: 0 }];

interface Angle {
  i: number;
  j: number;
  k: number;
  degrees: number;
}

/** The smallest ring in which `i`, `centre` and `k` follow one another, and whether it is flat. */
function sharedRing(rings: readonly number[][], flat: readonly boolean[], centre: number, i: number, k: number): number {
  let best = 0;
  rings.forEach((ring, r) => {
    const at = ring.indexOf(centre);
    if (at === -1) return;
    const before = ring[(at + ring.length - 1) % ring.length];
    const after = ring[(at + 1) % ring.length];
    const follows = (before === i && after === k) || (before === k && after === i);
    if (!follows) return;
    if (best !== 0 && Math.abs(best) <= ring.length) return;
    best = flat[r] ? ring.length : -ring.length;
  });
  return best;
}

/** The angle a ring of `size` atoms gives the atoms in it: its polygon's when flat; puckered when not. */
function ringAngle(size: number, flat: boolean, centre: Centre): number {
  if (flat) return (180 * (size - 2)) / size;
  if (size === 3) return 60;
  if (size === 4) return 88;
  if (size === 5) return 105;
  // A lone pair does not close a ring's angle: the ring holds it open (tetrahydropyran's C-O-C is near 111°).
  return Math.max(plainAngle(centre), TETRAHEDRAL);
}

function anglesOf(neighbours: readonly number[][], centres: readonly Centre[], rings: readonly number[][], flat: readonly boolean[]): { angles: Angle[]; loose: number[] } {
  const angles: Angle[] = [];
  const loose: number[] = [];
  centres.forEach((centre, j) => {
    const round = neighbours[j]!;
    if (round.length < 2) return;
    if (centre.steric > 6 || round.length > 6) {
      loose.push(j);
      return;
    }
    if (centre.steric >= 5) {
      const places = (centre.steric === 5 ? FIVE : SIX).slice(centre.lonePairs);
      for (let a = 0; a < round.length; a++) {
        for (let b = a + 1; b < round.length; b++) {
          const cos = Math.max(-1, Math.min(1, dot(places[a]!, places[b]!)));
          angles.push({ i: round[a]!, j, k: round[b]!, degrees: (Math.acos(cos) * 180) / Math.PI });
        }
      }
      return;
    }
    const pairs: { i: number; k: number; ring: number }[] = [];
    for (let a = 0; a < round.length; a++) {
      for (let b = a + 1; b < round.length; b++) pairs.push({ i: round[a]!, k: round[b]!, ring: sharedRing(rings, flat, j, round[a]!, round[b]!) });
    }
    const inRing = pairs.filter((pair) => pair.ring !== 0);
    const ringDegrees = inRing.map((pair) => ringAngle(Math.abs(pair.ring), pair.ring > 0, centre));
    let rest = plainAngle(centre);
    if (inRing.length > 0 && centre.steric === 3) {
      const used = ringDegrees.reduce((sum, d) => sum + d, 0);
      const left = pairs.length - inRing.length;
      if (left > 0) rest = (360 - used) / left;
    } else if (inRing.length > 0) {
      // A small ring opens the angles outside it a little.
      rest = plainAngle(centre) + Math.max(0, plainAngle(centre) - Math.min(...ringDegrees)) * 0.15;
    }
    for (const pair of pairs) {
      const at = inRing.indexOf(pair);
      angles.push({ i: pair.i, j, k: pair.k, degrees: at === -1 ? rest : ringDegrees[at]! });
    }
  });
  return { angles, loose };
}

// ---------------------------------------------------------------------------------------------------------------
// The constraints atoms are moved to meet.

interface Distance {
  i: number;
  j: number;
  d: number;
  stiffness: number;
}

/** A straight angle i-j-k: `j` on the line from `i` to `k`, `d` from `i`. */
interface Line {
  i: number;
  j: number;
  k: number;
  d: number;
}

interface Plane {
  p: number;
  a: number;
  b: number;
  c: number;
}

/** The distance between the ends of an angle `degrees` wide with arms `a` and `b` long. */
function across(a: number, b: number, degrees: number): number {
  const angle = (degrees * Math.PI) / 180;
  return Math.sqrt(Math.max(0, a * a + b * b - 2 * a * b * Math.cos(angle)));
}

/** The distance between the end atoms of a-b-c-d at a torsion of `torsion` degrees. */
function torsionDistance(ab: number, bc: number, cd: number, abc: number, bcd: number, torsion: number): number {
  const t1 = (abc * Math.PI) / 180;
  const t2 = (bcd * Math.PI) / 180;
  const phi = (torsion * Math.PI) / 180;
  const a = { x: ab * Math.cos(t1), y: ab * Math.sin(t1), z: 0 };
  const d = { x: bc - cd * Math.cos(t2), y: cd * Math.sin(t2) * Math.cos(phi), z: cd * Math.sin(t2) * Math.sin(phi) };
  return norm(sub(d, a));
}

/** A number from 0 to 1 that is always the same for the same `k`: a nudge that is the same on every machine. */
function hash(k: number): number {
  const s = Math.sin(k * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** How freely an atom moves: a hydrogen moves more than what it is on. */
function freedom(element: string): number {
  return element === "H" ? 3 : 1;
}

/** The atoms' positions as one flat array (x, y, z of each in turn), moved in place: no allocation per move. */
class Solver {
  private readonly xyz: Float64Array;
  private readonly weight: number[];

  constructor(at: readonly Vec3[], weight: number[]) {
    this.xyz = new Float64Array(at.length * 3);
    at.forEach((p, k) => this.put(k, p));
    this.weight = weight;
  }

  get(k: number): Vec3 {
    return { x: this.xyz[3 * k]!, y: this.xyz[3 * k + 1]!, z: this.xyz[3 * k + 2]! };
  }

  private put(k: number, p: Vec3): void {
    this.xyz[3 * k] = p.x;
    this.xyz[3 * k + 1] = p.y;
    this.xyz[3 * k + 2] = p.z;
  }

  private shift(k: number, by: Vec3, amount: number): void {
    this.xyz[3 * k]! += by.x * amount;
    this.xyz[3 * k + 1]! += by.y * amount;
    this.xyz[3 * k + 2]! += by.z * amount;
  }

  /** Moves `i` and `j` toward `d` apart (or only apart, with `least`), by `stiffness` of what is wrong. */
  distance(i: number, j: number, d: number, stiffness: number, least: boolean): void {
    const xyz = this.xyz;
    let dx = xyz[3 * j]! - xyz[3 * i]!;
    let dy = xyz[3 * j + 1]! - xyz[3 * i + 1]!;
    let dz = xyz[3 * j + 2]! - xyz[3 * i + 2]!;
    const squared = dx * dx + dy * dy + dz * dz;
    if (least && squared >= d * d) return;
    let length = Math.sqrt(squared);
    if (length < 1e-6) {
      // Two atoms on one spot are parted along a direction that is the same on every machine.
      const way = unit({ x: hash(i * 31 + j) - 0.5, y: hash(i * 17 + j * 3) - 0.5, z: hash(i + j * 29) - 0.5 }, X_AXIS);
      dx = way.x * 1e-6;
      dy = way.y * 1e-6;
      dz = way.z * 1e-6;
      length = 1e-6;
    }
    const wi = this.weight[i]!;
    const wj = this.weight[j]!;
    const amount = ((length - d) / length) * stiffness;
    const toI = (amount * wi) / (wi + wj);
    const toJ = (amount * wj) / (wi + wj);
    xyz[3 * i]! += dx * toI;
    xyz[3 * i + 1]! += dy * toI;
    xyz[3 * i + 2]! += dz * toI;
    xyz[3 * j]! -= dx * toJ;
    xyz[3 * j + 1]! -= dy * toJ;
    xyz[3 * j + 2]! -= dz * toJ;
  }

  /** Moves `p` toward the plane through `a`, `b` and `c`, and the plane a little toward it. */
  plane(plane: Plane, stiffness: number): void {
    const a = this.get(plane.a);
    const normal = cross(sub(this.get(plane.b), a), sub(this.get(plane.c), a));
    const size = norm(normal);
    if (size < 1e-6) return;
    const n = scale(normal, 1 / size);
    const off = dot(sub(this.get(plane.p), a), n) * stiffness;
    this.shift(plane.p, n, -off * 0.6);
    for (const k of [plane.a, plane.b, plane.c]) this.shift(k, n, off * 0.2);
  }

  /** Moves the middle atom of a straight angle onto the line between its neighbours. */
  line(line: Line, stiffness: number): void {
    const p = this.get(line.i);
    const target = add(p, scale(unit(sub(this.get(line.k), p), X_AXIS), line.d));
    const off = scale(sub(target, this.get(line.j)), stiffness);
    this.shift(line.j, off, 0.6);
    this.shift(line.i, off, -0.2);
    this.shift(line.k, off, -0.2);
  }
}

/** Pairs of atoms times rounds: what one molecule's relaxation may cost, so the largest stays quick. */
const PAIR_ROUNDS = 20_000_000;
const MOST_ROUNDS = 600;
const LEAST_ROUNDS = 60;
/**
 * Rounds at the end with only bonds, angles, planes and lines, so every bond comes out at its length: as many as
 * this much work allows, within bounds.
 */
const SETTLING_WORK = 3_000_000;
const MOST_SETTLING = 1500;
const LEAST_SETTLING = 100;

/** Where to start: the flat layout, in ångströms, nudged off its plane; hydrogens set round what they are on. */
function startingPoints(molecule: Molecule, atoms: readonly Atom3[], neighbours: readonly number[][]): Vec3[] {
  const flat = layOut(molecule).at;
  const at: Vec3[] = atoms.map((atom, k) => {
    if (atom.added) return { x: 0, y: 0, z: 0 };
    const p = flat[k]!;
    return { x: p.x * 1.45, y: -p.y * 1.45, z: (hash(k) - 0.5) * 0.4 };
  });
  const placed = new Array<number>(atoms.length).fill(0);
  atoms.forEach((atom, k) => {
    if (!atom.added) return;
    const on = atom.of;
    const heavy = neighbours[on]!.filter((other) => !atoms[other]!.added);
    let out = { x: 0, y: 0, z: 0 };
    for (const other of heavy) out = sub(out, unit(sub(at[other]!, at[on]!)));
    if (norm(out) < 1e-6) out = X_AXIS;
    out = unit(out);
    const side = unit(cross(out, Z_AXIS), Y_AXIS);
    const count = placed[on]!++;
    const lift = [0.2, 0.9, -0.9, 0][count % 4]!;
    const turn = [0, 0, 0, 1][count % 4]!;
    let direction = add(out, { x: 0, y: 0, z: lift });
    if (turn !== 0) direction = scale(out, -1);
    direction = add(direction, scale(side, (hash(k * 7) - 0.5) * 0.6));
    at[k] = add(at[on]!, scale(unit(direction), 1.05));
  });
  return at;
}

/** The atoms of one molecule moved until its bonds, angles, flat groups and distances are right. */
function relax(molecule: Molecule, atoms: readonly Atom3[], bonds: readonly Bond3[], neighbours: readonly number[][], start: Vec3[]): Vec3[] {
  const centres = centresOf(atoms, bonds, neighbours);
  const rings = ringsOf(molecule);
  const flat = rings.map((ring) => ring.every((k) => centres[k]!.planar));
  const { angles, loose } = anglesOf(neighbours, centres, rings, flat);
  const lengthOf = new Map<number, number>();
  const pairKey = (i: number, j: number): number => (i < j ? i * 4096 + j : j * 4096 + i);
  const fixed: Distance[] = [];
  for (const bond of bonds) {
    const d = bondLength(atoms[bond.a]!.element, atoms[bond.b]!.element, bond.order, bond.aromatic);
    lengthOf.set(pairKey(bond.a, bond.b), d);
    fixed.push({ i: bond.a, j: bond.b, d, stiffness: 1 });
  }
  const near = new Set<number>(lengthOf.keys());
  const angleAt = new Map<string, number>();
  const lines: Line[] = [];
  for (const angle of angles) {
    if (angle.degrees > 179) lines.push({ i: angle.i, j: angle.j, k: angle.k, d: lengthOf.get(pairKey(angle.i, angle.j))! });
    const d = across(lengthOf.get(pairKey(angle.i, angle.j))!, lengthOf.get(pairKey(angle.j, angle.k))!, angle.degrees);
    fixed.push({ i: angle.i, j: angle.k, d, stiffness: 0.6 });
    near.add(pairKey(angle.i, angle.k));
    angleAt.set(`${angle.j},${Math.min(angle.i, angle.k)},${Math.max(angle.i, angle.k)}`, angle.degrees);
  }
  const looseApart: Distance[] = [];
  for (const j of loose) {
    const round = neighbours[j]!;
    for (let a = 0; a < round.length; a++) {
      for (let b = a + 1; b < round.length; b++) {
        near.add(pairKey(round[a]!, round[b]!));
        looseApart.push({ i: round[a]!, j: round[b]!, d: 1.2 * lengthOf.get(pairKey(j, round[a]!))!, stiffness: 0.5 });
      }
    }
  }
  const angleOf = (j: number, i: number, k: number): number => angleAt.get(`${j},${Math.min(i, k)},${Math.max(i, k)}`) ?? TETRAHEDRAL;

  // Flat groups: a flat atom in the plane of its three neighbours, and the atoms round a double bond in one plane.
  const planes: Plane[] = [];
  centres.forEach((centre, j) => {
    const round = neighbours[j]!;
    if (centre.planar && round.length === 3) planes.push({ p: j, a: round[0]!, b: round[1]!, c: round[2]! });
  });
  const staggered: Distance[] = [];
  for (const bond of bonds) {
    const { a: b, b: c } = bond;
    const outerB = neighbours[b]!.filter((k) => k !== c);
    const outerC = neighbours[c]!.filter((k) => k !== b);
    if (outerB.length === 0 || outerC.length === 0) continue;
    if (centres[b]!.planar && centres[c]!.planar) {
      for (const a of outerB) for (const d of outerC) planes.push({ p: d, a, b, c });
      continue;
    }
    const tetrahedral = centres[b]!.steric === 4 && centres[c]!.steric === 4 && bond.order === 1;
    const smallRing = rings.some((ring) => ring.length <= 5 && ring.includes(b) && ring.includes(c));
    if (!tetrahedral || smallRing) continue;
    // Staggered: every pair across the bond at least as far apart as at 60°, which an eclipsed bond is not.
    for (const a of outerB) {
      for (const d of outerC) {
        const gauche = torsionDistance(lengthOf.get(pairKey(a, b))!, lengthOf.get(pairKey(b, c))!, lengthOf.get(pairKey(c, d))!, angleOf(b, a, c), angleOf(c, b, d), 60);
        staggered.push({ i: a, j: d, d: gauche * 0.995, stiffness: 0.5 });
      }
    }
  }
  const apart: Distance[] = [];
  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      if (near.has(pairKey(i, j))) continue;
      apart.push({ i, j, d: APART * (vdwOf(atoms[i]!.element) + vdwOf(atoms[j]!.element)), stiffness: 0.5 });
    }
  }

  const solver = new Solver(start, atoms.map((atom) => freedom(atom.element)));
  const rounds = Math.max(LEAST_ROUNDS, Math.min(MOST_ROUNDS, Math.floor(PAIR_ROUNDS / Math.max(1, apart.length + fixed.length))));
  for (let round = 0; round < rounds; round++) {
    for (const one of fixed) solver.distance(one.i, one.j, one.d, one.stiffness, false);
    for (const one of looseApart) solver.distance(one.i, one.j, one.d, one.stiffness, true);
    for (const plane of planes) solver.plane(plane, 0.5);
    for (const line of lines) solver.line(line, 0.5);
    for (const one of staggered) solver.distance(one.i, one.j, one.d, one.stiffness, true);
    for (const one of apart) solver.distance(one.i, one.j, one.d, one.stiffness, true);
  }
  const settling = Math.max(LEAST_SETTLING, Math.min(MOST_SETTLING, Math.floor(SETTLING_WORK / Math.max(1, fixed.length + planes.length))));
  for (let round = 0; round < settling; round++) {
    for (const one of fixed) solver.distance(one.i, one.j, one.d, one.stiffness, false);
    for (const plane of planes) solver.plane(plane, 0.8);
    for (const line of lines) solver.line(line, 0.8);
  }
  return start.map((_, k) => solver.get(k));
}

// ---------------------------------------------------------------------------------------------------------------
// Turning, placing pieces against each other, and facing the camera.

/** `p` turned by `angle` radians about the unit direction `axis` through the origin. */
function rotate(p: Vec3, axis: Vec3, angle: number): Vec3 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return add(add(scale(p, cos), scale(cross(axis, p), sin)), scale(axis, dot(axis, p) * (1 - cos)));
}

/** The turn that takes direction `from` to direction `to`, as an axis and an angle. */
function turnBetween(from: Vec3, to: Vec3): { axis: Vec3; angle: number } {
  const c = Math.max(-1, Math.min(1, dot(from, to)));
  let axis = cross(from, to);
  if (norm(axis) < 1e-6) {
    axis = Math.abs(from.x) < 0.9 ? cross(from, X_AXIS) : cross(from, Y_AXIS);
  }
  return { axis: unit(axis), angle: Math.acos(c) };
}

function centroid(points: readonly Vec3[]): Vec3 {
  let sum = { x: 0, y: 0, z: 0 };
  for (const p of points) sum = add(sum, p);
  return scale(sum, 1 / Math.max(1, points.length));
}

/** Which way an atom's free side faces: away from its neighbours. */
function openSide(at: readonly Vec3[], neighbours: readonly number[][], k: number): Vec3 {
  const round = neighbours[k]!;
  if (round.length === 0) return X_AXIS;
  return unit(sub(at[k]!, centroid(round.map((other) => at[other]!))), X_AXIS);
}

/** The hydrogen an interaction between two atoms is drawn from: one on a donor end, the nearest the other end. */
function hydrogenOf(model: { atoms: Atom3[]; neighbours: number[][] }, at: readonly Vec3[], donor: number, other: number): number | undefined {
  if (model.atoms[donor]!.element === "H") return donor;
  if (!DONORS.has(model.atoms[donor]!.element)) return undefined;
  const hydrogens = model.neighbours[donor]!.filter((k) => model.atoms[k]!.element === "H");
  let best: number | undefined;
  let nearest = Infinity;
  for (const h of hydrogens) {
    const d = norm(sub(at[h]!, at[other]!));
    if (d < nearest) {
      nearest = d;
      best = h;
    }
  }
  return best;
}

/** The way a hydrogen points: from what it is on, through it. */
function hydrogenDirection(at: readonly Vec3[], neighbours: readonly number[][], h: number): Vec3 {
  const on = neighbours[h]![0];
  if (on === undefined) return X_AXIS;
  return unit(sub(at[h]!, at[on]!), X_AXIS);
}

/** Spins the atoms of `moving` about `axis` through `pivot` to the turn that keeps them furthest from `still`. */
function bestSpin(at: Vec3[], moving: readonly number[], still: readonly number[], pivot: Vec3, axis: Vec3): void {
  const base = moving.map((k) => sub(at[k]!, pivot));
  let bestAngle = 0;
  let bestGap = -Infinity;
  for (let step = 0; step < 12; step++) {
    const angle = (step * Math.PI) / 6;
    let gap = Infinity;
    base.forEach((p) => {
      const q = add(pivot, rotate(p, axis, angle));
      for (const k of still) gap = Math.min(gap, norm(sub(q, at[k]!)));
    });
    if (gap > bestGap + 1e-6) {
      bestGap = gap;
      bestAngle = angle;
    }
  }
  moving.forEach((k, i) => {
    at[k] = add(pivot, rotate(base[i]!, axis, bestAngle));
  });
}

/** Moves a piece so that its atom `end` sits `length` from `target`, its free side toward it, along `direction`. */
function dock(at: Vec3[], moving: readonly number[], still: readonly number[], end: number, target: Vec3, direction: Vec3, length: number, endFaces: Vec3): void {
  const turn = turnBetween(endFaces, scale(direction, -1));
  const origin = at[end]!;
  for (const k of moving) at[k] = rotate(sub(at[k]!, origin), turn.axis, turn.angle);
  const place = add(target, scale(direction, length));
  for (const k of moving) at[k] = add(at[k]!, place);
  bestSpin(at, moving, still, place, direction);
}

/** Eigenvectors of a symmetric 3×3 matrix, largest eigenvalue first (Jacobi's method). */
function principalAxes(m: number[][]): Vec3[] {
  const a = m.map((row) => [...row]);
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p]![q]! ** 2;
    if (off < 1e-14) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p]![q]!) < 1e-14) continue;
        const theta = (a[q]![q]! - a[p]![p]!) / (2 * a[p]![q]!);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k]![p]!;
          const akq = a[k]![q]!;
          a[k]![p] = c * akp - s * akq;
          a[k]![q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p]![k]!;
          const aqk = a[q]![k]!;
          a[p]![k] = c * apk - s * aqk;
          a[q]![k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k]![p]!;
          const vkq = v[k]![q]!;
          v[k]![p] = c * vkp - s * vkq;
          v[k]![q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = [0, 1, 2].sort((x, y) => a[y]![y]! - a[x]![x]!);
  return order.map((k) => unit({ x: v[0]![k]!, y: v[1]![k]!, z: v[2]![k]! }));
}

/**
 * Centred, and turned so the molecule's longest extent runs across the picture, its next up it, and its thinnest
 * toward the eye: in the world of the 3D scenes, across is y, up is z and toward the eye is x.
 */
function faceCamera(at: Vec3[]): void {
  const middle = centroid(at);
  const centred = at.map((p) => sub(p, middle));
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of centred) {
    const c = [p.x, p.y, p.z];
    for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) m[r]![s]! += c[r]! * c[s]!;
  }
  const [first, second] = principalAxes(m);
  const third = cross(first!, second!);
  centred.forEach((p, k) => {
    at[k] = { x: dot(p, third), y: dot(p, first!), z: dot(p, second!) };
  });
}

/**
 * The molecule in space. Interactions between separate molecules set them against each other; a molecule written
 * apart from the rest is set beside it.
 */
export function buildModel(molecule: Molecule, interactions: readonly Interaction[]): Model3 {
  const { atoms, bonds, neighbours } = withHydrogens(molecule);
  const start = startingPoints(molecule, atoms, neighbours);
  const parts: number[][] = Array.from({ length: molecule.parts }, () => []);
  atoms.forEach((atom, k) => parts[molecule.atoms[atom.of]!.part]!.push(k));
  const at: Vec3[] = start.map((p) => ({ ...p }));
  for (const part of parts) {
    // Each piece is relaxed by itself, in its own numbering.
    const local = new Map<number, number>(part.map((k, i) => [k, i]));
    const partAtoms = part.map((k) => atoms[k]!);
    const partBonds = bonds.filter((bond) => local.has(bond.a)).map((bond) => ({ ...bond, a: local.get(bond.a)!, b: local.get(bond.b)! }));
    const partNeighbours = part.map((k) => neighbours[k]!.map((other) => local.get(other)!));
    const piece = subMolecule(molecule, part.filter((k) => !atoms[k]!.added));
    const relaxed = relax(piece, partAtoms, partBonds, partNeighbours, part.map((k) => start[k]!));
    const middle = centroid(relaxed);
    part.forEach((k, i) => {
      at[k] = sub(relaxed[i]!, middle);
    });
  }

  // Pieces joined by interactions are docked one to the next; the rest are set in a row.
  const placed = new Array<boolean>(parts.length).fill(false);
  const placedAtoms = (): number[] => parts.flatMap((part, p) => (placed[p] ? part : []));
  const model = { atoms, neighbours };
  const joinPieces = (): boolean => {
    for (const join of interactions) {
      const pa = molecule.atoms[join.from]!.part;
      const pb = molecule.atoms[join.to]!.part;
      if (pa === pb || placed[pa] === placed[pb]) continue;
      const [stillEnd, movingEnd, movingPart] = placed[pa] ? [join.from, join.to, pb] : [join.to, join.from, pa];
      const still = placedAtoms();
      const moving = parts[movingPart]!;
      const stillH = hydrogenOf(model, at, stillEnd, movingEnd);
      const movingH = stillH === undefined ? hydrogenOf(model, at, movingEnd, stillEnd) : undefined;
      if (stillH !== undefined) {
        // The hydrogen points at the acceptor, which turns its free side to it.
        const direction = hydrogenDirection(at, neighbours, stillH);
        dock(at, moving, still, movingEnd, at[stillH]!, direction, HYDROGEN_BOND, openSide(at, neighbours, movingEnd));
      } else if (movingH !== undefined) {
        const direction = openSide(at, neighbours, stillEnd);
        dock(at, moving, still, movingH, at[stillEnd]!, direction, HYDROGEN_BOND, hydrogenDirection(at, neighbours, movingH));
      } else {
        const direction = openSide(at, neighbours, stillEnd);
        dock(at, moving, still, movingEnd, at[stillEnd]!, direction, HEAVY_CONTACT, openSide(at, neighbours, movingEnd));
      }
      placed[movingPart] = true;
      return true;
    }
    return false;
  };
  for (let p = 0; p < parts.length; p++) {
    if (placed[p]) continue;
    if (p > 0) {
      // Beside what is placed, with a gap.
      const done = placedAtoms();
      const right = Math.max(...done.map((k) => at[k]!.x + vdwOf(atoms[k]!.element)));
      const left = Math.min(...parts[p]!.map((k) => at[k]!.x - vdwOf(atoms[k]!.element)));
      for (const k of parts[p]!) at[k] = add(at[k]!, { x: right - left + 0.6, y: 0, z: 0 });
    }
    placed[p] = true;
    while (joinPieces());
  }
  faceCamera(at);
  atoms.forEach((atom, k) => {
    atom.at = at[k]!;
  });

  const joins: Join3[] = interactions.map((join) => {
    const fromH = hydrogenOf(model, at, join.from, join.to);
    if (fromH !== undefined) return { from: fromH, to: join.to, label: join.label };
    const toH = hydrogenOf(model, at, join.to, join.from);
    if (toH !== undefined) return { from: join.from, to: toH, label: join.label };
    return { from: join.from, to: join.to, label: join.label };
  });
  return { atoms, bonds, neighbours, joins, crowded: crowdedPairs(atoms, neighbours, joins) };
}

/** A molecule of only some of another's atoms (one piece), for the flat layout and the rings of that piece. */
function subMolecule(molecule: Molecule, keep: readonly number[]): Molecule {
  if (keep.length === molecule.atoms.length) return molecule;
  const local = new Map<number, number>(keep.map((k, i) => [k, i]));
  const atoms = keep.map((k) => ({ ...molecule.atoms[k]!, part: 0 }));
  const bonds = molecule.bonds.filter((bond) => local.has(bond.a) && local.has(bond.b)).map((bond) => ({ ...bond, a: local.get(bond.a)!, b: local.get(bond.b)! }));
  const bondsOf: number[][] = atoms.map(() => []);
  bonds.forEach((bond, k) => {
    bondsOf[bond.a]!.push(k);
    bondsOf[bond.b]!.push(k);
  });
  return { atoms, bonds, bondsOf, parts: 1, reaction: false, problems: [] };
}

/** Pairs of atoms neither bonded nor sharing a neighbour nor joined, that sit under half their radii apart. */
function crowdedPairs(atoms: readonly Atom3[], neighbours: readonly number[][], joins: readonly Join3[]): number {
  const joined = new Set(joins.map((join) => `${Math.min(join.from, join.to)},${Math.max(join.from, join.to)}`));
  let count = 0;
  for (let i = 0; i < atoms.length; i++) {
    const near = new Set<number>([i, ...neighbours[i]!]);
    for (const k of neighbours[i]!) for (const m of neighbours[k]!) near.add(m);
    for (let j = i + 1; j < atoms.length; j++) {
      if (near.has(j) || joined.has(`${i},${j}`)) continue;
      const d = norm(sub(atoms[i]!.at, atoms[j]!.at));
      if (d < CROWDED * (vdwOf(atoms[i]!.element) + vdwOf(atoms[j]!.element))) count += 1;
    }
  }
  return count;
}
