import { across, type Bond, type Molecule, neighboursOf, ringsOf } from "./graph.ts";

/**
 * A flat layout of a molecule, the way a textbook draws its skeletal formula: every bond one length (1 here), rings
 * as regular polygons with fused rings sharing an edge, chains in a zigzag at 120°, substituents pointing out of
 * their ring, and branches turned over where they would land on something else. Separate pieces are set in a row;
 * a reaction's reactants and products either side of an arrow.
 *
 * Written for this engine. Its work is bounded by the size of a molecule, which the SMILES reader holds to its
 * limits.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Layout {
  /** Where each atom is, in bond lengths, y down. */
  at: Point[];
  /** The rings found, each its atoms in order. */
  rings: number[][];
  /** Where a "+" goes between two pieces of a reaction's side. */
  plus: Point[];
  /** A reaction's arrow, from its tail to its head. */
  arrow: { from: Point; to: Point } | undefined;
}

/** Two atoms bonded to each other, to tell an interaction which pieces it joins. */
export interface Joined {
  from: number;
  to: number;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}
function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}
function scale(a: Point, k: number): Point {
  return { x: a.x * k, y: a.y * k };
}
function length(a: Point): number {
  return Math.hypot(a.x, a.y);
}
function unit(a: Point): Point {
  const l = length(a);
  return l < 1e-9 ? { x: 0, y: 0 } : scale(a, 1 / l);
}
function polar(angle: number): Point {
  return { x: Math.cos(angle), y: Math.sin(angle) };
}
function angleOf(a: Point): number {
  return Math.atan2(a.y, a.x);
}
/** An angle brought into (−π, π]. */
function wrapped(angle: number): number {
  let a = angle % TAU;
  if (a <= -Math.PI) a += TAU;
  if (a > Math.PI) a -= TAU;
  return a;
}
function rotate(a: Point, angle: number): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}
function mean(points: readonly Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return points.length === 0 ? { x: 0, y: 0 } : { x: x / points.length, y: y / points.length };
}

/** The radius of the circle round a regular polygon of `n` sides one long. */
function circumradius(n: number): number {
  return 1 / (2 * Math.sin(Math.PI / n));
}

// ---------------------------------------------------------------------------------------------------------------
// Ring systems: rings that share atoms, laid out together.

interface System {
  rings: number[][];
  atoms: number[];
}

function systemsOf(rings: number[][], atomCount: number): System[] {
  const owner = new Array<number>(rings.length);
  for (let k = 0; k < rings.length; k++) owner[k] = k;
  const find = (k: number): number => {
    while (owner[k] !== k) k = owner[k] = owner[owner[k]!]!;
    return k;
  };
  const ringOfAtom = new Array<number>(atomCount).fill(-1);
  rings.forEach((ring, k) => {
    for (const atom of ring) {
      const other = ringOfAtom[atom]!;
      if (other === -1) ringOfAtom[atom] = k;
      else owner[find(k)] = find(other);
    }
  });
  const byRoot = new Map<number, System>();
  rings.forEach((ring, k) => {
    const root = find(k);
    let system = byRoot.get(root);
    if (system === undefined) byRoot.set(root, (system = { rings: [], atoms: [] }));
    system.rings.push(ring);
    for (const atom of ring) if (!system.atoms.includes(atom)) system.atoms.push(atom);
  });
  return [...byRoot.values()];
}

/** The longest run of placed atoms round a ring, in the ring's order, as indices into it. */
function placedRun(ring: readonly number[], placed: (atom: number) => boolean): number[] {
  const n = ring.length;
  let best: number[] = [];
  for (let start = 0; start < n; start++) {
    // A run starts at a placed atom whose neighbour before it is not placed (or every atom is placed).
    if (!placed(ring[start]!)) continue;
    if (placed(ring[(start - 1 + n) % n]!) && best.length > 0) continue;
    const run: number[] = [];
    for (let k = 0; k < n && placed(ring[(start + k) % n]!); k++) run.push((start + k) % n);
    if (run.length > best.length) best = run;
  }
  return best;
}

/** A ring system in a frame of its own: the first ring a regular polygon with a corner at the top, the rest fused on. */
function layOutSystem(system: System): Map<number, Point> {
  const at = new Map<number, Point>();
  const shared = (ring: number[]): number => system.rings.reduce((count, other) => count + (other === ring ? 0 : ring.filter((atom) => other.includes(atom)).length), 0);
  // The ring most fused to the others goes first, so the rest grow round it.
  let first = system.rings[0]!;
  for (const ring of system.rings) if (shared(ring) > shared(first) || (shared(ring) === shared(first) && ring.length === 6 && first.length !== 6)) first = ring;
  const r0 = circumradius(first.length);
  first.forEach((atom, k) => at.set(atom, scale(polar(-Math.PI / 2 + (k * TAU) / first.length), r0)));
  const centres: { ring: number[]; centre: Point }[] = [{ ring: first, centre: { x: 0, y: 0 } }];
  const done = new Set<number[]>([first]);
  while (done.size < system.rings.length) {
    let next: number[] | undefined;
    let most = -1;
    for (const ring of system.rings) {
      if (done.has(ring)) continue;
      const count = ring.filter((atom) => at.has(atom)).length;
      if (count > most) {
        most = count;
        next = ring;
      }
    }
    if (next === undefined || most <= 0) break;
    done.add(next);
    const centre = fuse(next, at, centres);
    centres.push({ ring: next, centre });
  }
  return at;
}

/** Places the atoms of `ring` not yet placed, beside the rings already placed; gives the ring's centre. */
function fuse(ring: number[], at: Map<number, Point>, centres: { ring: number[]; centre: Point }[]): Point {
  const n = ring.length;
  const run = placedRun(ring, (atom) => at.has(atom));
  const placedPoints = [...at.values()];
  if (run.length >= n) return mean(ring.map((atom) => at.get(atom)!));
  const rest: number[] = [];
  for (let k = 1; k <= n - run.length; k++) rest.push(ring[(run[run.length - 1]! + k) % n]!);
  const radius = circumradius(n);
  if (run.length === 1) {
    // Spiro: the new ring hangs off one atom, pointing away from what is there.
    const p = at.get(ring[run[0]!]!)!;
    const out = unit(sub(p, mean(placedPoints)));
    const direction = length(out) < 1e-9 ? { x: 1, y: 0 } : out;
    const centre = add(p, scale(direction, radius));
    const start = angleOf(sub(p, centre));
    rest.forEach((atom, k) => at.set(atom, add(centre, scale(polar(start + ((k + 1) * TAU) / n), radius))));
    return centre;
  }
  const a = at.get(ring[run[0]!]!)!;
  const b = at.get(ring[run[run.length - 1]!]!)!;
  // Away from the centres of the rings that already hold both ends, or from everything placed.
  const holding = centres.filter((one) => one.ring.includes(ring[run[0]!]!) && one.ring.includes(ring[run[run.length - 1]!]!));
  const away = holding.length > 0 ? mean(holding.map((one) => one.centre)) : mean(placedPoints);
  const middle = scale(add(a, b), 0.5);
  const chord = sub(b, a);
  let normal = unit({ x: -chord.y, y: chord.x });
  if ((middle.x - away.x) * normal.x + (middle.y - away.y) * normal.y < 0) normal = scale(normal, -1);
  if (run.length === 2) {
    const centre = add(middle, scale(normal, radius * Math.cos(Math.PI / n)));
    const fromA = angleOf(sub(a, centre));
    const fromB = angleOf(sub(b, centre));
    const step = wrapped(fromB - fromA) > 0 ? 1 : -1;
    rest.forEach((atom, k) => at.set(atom, add(centre, scale(polar(fromB + (step * (k + 1) * TAU) / n), radius))));
    return centre;
  }
  // Bridged: the atoms left go on an arc from b back to a, bowed away from what is placed.
  const span = length(chord);
  const along = rest.length + 1;
  if (along <= span + 1e-6) {
    rest.forEach((atom, k) => at.set(atom, add(b, scale(sub(a, b), (k + 1) / along))));
    return middle;
  }
  // The half-angle φ of an arc of length `along` over a chord `span`: sin φ / φ = span / along.
  let low = 1e-6;
  let high = Math.PI - 1e-6;
  for (let k = 0; k < 40; k++) {
    const phi = (low + high) / 2;
    if (Math.sin(phi) / phi > span / along) low = phi;
    else high = phi;
  }
  const phi = (low + high) / 2;
  const arcRadius = span / (2 * Math.sin(phi));
  const centre = sub(middle, scale(normal, arcRadius * Math.cos(phi)));
  const fromB = angleOf(sub(b, centre));
  const fromA = angleOf(sub(a, centre));
  // Round the side the normal points to.
  const sweepPlus = wrapped(fromA - fromB);
  const probe = add(centre, scale(polar(fromB + sweepPlus / 2), arcRadius));
  const plusBows = (probe.x - middle.x) * normal.x + (probe.y - middle.y) * normal.y > 0;
  const sweep = plusBows ? sweepPlus : sweepPlus - Math.sign(sweepPlus) * TAU;
  rest.forEach((atom, k) => at.set(atom, add(centre, scale(polar(fromB + (sweep * (k + 1)) / along), arcRadius))));
  return centre;
}

// ---------------------------------------------------------------------------------------------------------------
// One piece of a molecule.

class Piece {
  readonly molecule: Molecule;
  readonly at: (Point | undefined)[];
  private readonly turn: number[];
  private readonly systemOf: (System | undefined)[];
  private readonly local = new Map<System, Map<number, Point>>();
  private readonly ringAtom: boolean[];

  private readonly rings: number[][];

  constructor(molecule: Molecule, systems: System[], at: (Point | undefined)[]) {
    this.molecule = molecule;
    this.rings = systems.flatMap((system) => system.rings);
    this.at = at;
    this.turn = new Array<number>(molecule.atoms.length).fill(1);
    this.systemOf = new Array<System | undefined>(molecule.atoms.length).fill(undefined);
    this.ringAtom = new Array<boolean>(molecule.atoms.length).fill(false);
    for (const system of systems) {
      for (const atom of system.atoms) {
        this.systemOf[atom] = system;
        this.ringAtom[atom] = true;
      }
    }
  }

  private localOf(system: System): Map<number, Point> {
    let local = this.local.get(system);
    if (local === undefined) this.local.set(system, (local = layOutSystem(system)));
    return local;
  }

  /** Lays out the piece that holds `atoms`, from its largest ring system or the end of its longest chain. */
  layOut(atoms: number[]): void {
    const queue: number[] = [];
    let biggest: System | undefined;
    for (const atom of atoms) {
      const system = this.systemOf[atom];
      if (system !== undefined && (biggest === undefined || system.atoms.length > biggest.atoms.length)) biggest = system;
    }
    if (biggest !== undefined) {
      for (const [atom, p] of this.localOf(biggest)) {
        this.at[atom] = p;
        queue.push(atom);
      }
    } else {
      const seed = this.chainEnd(atoms[0]!);
      this.at[seed] = { x: 0, y: 0 };
      queue.push(seed);
    }
    for (let head = 0; head < queue.length; head++) {
      const atom = queue[head]!;
      const children = neighboursOf(this.molecule, atom).filter((other) => this.at[other] === undefined);
      if (children.length === 0) continue;
      // The heaviest branch carries the chain on; of two the same, a double-bonded atom (C=O) branches off.
      const order = (child: number): number => this.molecule.bonds[this.molecule.bondsOf[atom]!.find((k) => across(this.molecule, k, atom) === child)!]!.order;
      children.sort((x, y) => this.weight(y, atom) - this.weight(x, atom) || order(x) - order(y));
      const parents = neighboursOf(this.molecule, atom).filter((other) => this.at[other] !== undefined);
      const incoming = parents.length === 1 ? angleOf(sub(this.at[atom]!, this.at[parents[0]!]!)) : undefined;
      const angles = this.directions(atom, children);
      children.forEach((child, k) => {
        if (this.at[child] !== undefined) return;
        const angle = angles[k]!;
        const system = this.systemOf[child];
        if (system !== undefined) {
          this.placeSystem(system, child, atom, angle);
          for (const member of system.atoms) queue.push(member);
          return;
        }
        this.at[child] = add(this.at[atom]!, polar(angle));
        this.turn[child] = this.nextTurn(atom, incoming, angle);
        queue.push(child);
      });
    }
  }

  /**
   * Where a chain is drawn from: an end of its longest path, the first atom the SMILES writes when that is one, so
   * a molecule is drawn from left to right in the order it was written.
   */
  private chainEnd(start: number): number {
    const farthest = (from: number): { atom: number; depth: number } => {
      const depth = new Map([[from, 0]]);
      let last = from;
      const waiting = [from];
      for (let head = 0; head < waiting.length; head++) {
        last = waiting[head]!;
        for (const other of neighboursOf(this.molecule, last)) {
          if (depth.has(other)) continue;
          depth.set(other, depth.get(last)! + 1);
          waiting.push(other);
        }
      }
      return { atom: last, depth: depth.get(last)! };
    };
    const one = farthest(start);
    const other = farthest(one.atom);
    if (this.molecule.bondsOf[start]!.length <= 1 && one.depth === other.depth) return start;
    return Math.min(one.atom, other.atom);
  }

  /** How many atoms hang from `atom` on the side away from `from`: the main chain is the heaviest branch. */
  private weight(atom: number, from: number): number {
    const seen = new Set([from, atom]);
    const waiting = [atom];
    for (let head = 0; head < waiting.length; head++) {
      for (const other of neighboursOf(this.molecule, waiting[head]!)) {
        if (seen.has(other)) continue;
        seen.add(other);
        waiting.push(other);
      }
    }
    return waiting.length;
  }

  /** Whether an atom's two bonds go straight through it: it has a triple bond, or two double bonds. */
  private linear(atom: number): boolean {
    const orders = this.molecule.bondsOf[atom]!.map((k) => this.molecule.bonds[k]!.order);
    return orders.length === 2 && (orders.includes(3) || (orders[0] === 2 && orders[1] === 2));
  }

  /** Which way the chain bends at a new atom: the other way from the bend that led to it. */
  private nextTurn(from: number, incoming: number | undefined, angle: number): number {
    if (incoming === undefined) return 1;
    const bend = wrapped(angle - incoming);
    if (Math.abs(bend) < 1e-3) return this.turn[from]!;
    return bend > 0 ? -1 : 1;
  }

  /** Directions for the bonds from a placed atom to its unplaced neighbours, the heaviest first. */
  private directions(atom: number, children: number[]): number[] {
    const p = this.at[atom]!;
    const placed = neighboursOf(this.molecule, atom).filter((other) => this.at[other] !== undefined);
    const k = children.length;
    if (placed.length === 0) {
      return children.map((_, j) => -30 * DEG + (j * TAU) / k);
    }
    if (this.ringAtom[atom] && placed.length >= 2) {
      const out = this.openDirection(atom, placed);
      if (k === 1) return [out];
      if (k === 2) return [out + 30 * DEG, out - 30 * DEG];
      return children.map((_, j) => out - 60 * DEG + (j * 120 * DEG) / (k - 1));
    }
    if (placed.length === 1) {
      const incoming = angleOf(sub(p, this.at[placed[0]!]!));
      const t = this.turn[atom]!;
      if (k === 1) {
        if (this.linear(atom)) return [incoming];
        const usual = incoming + t * 60 * DEG;
        const other = incoming - t * 60 * DEG;
        return [this.crowding(add(p, polar(other)), atom) + 0.05 < this.crowding(add(p, polar(usual)), atom) ? other : usual];
      }
      if (k === 2) return [incoming + t * 60 * DEG, incoming - t * 60 * DEG];
      if (k === 3) return [incoming, incoming + 90 * DEG, incoming - 90 * DEG];
      return children.map((_, j) => incoming + 180 * DEG + ((j + 1) * TAU) / (k + 1));
    }
    // Several neighbours placed: share out the widest gap between them.
    const taken = placed.map((other) => angleOf(sub(this.at[other]!, p))).sort((x, y) => x - y);
    let gapStart = taken[taken.length - 1]!;
    let gap = taken[0]! + TAU - gapStart;
    for (let j = 1; j < taken.length; j++) {
      if (taken[j]! - taken[j - 1]! > gap) {
        gap = taken[j]! - taken[j - 1]!;
        gapStart = taken[j - 1]!;
      }
    }
    return children.map((_, j) => gapStart + ((j + 1) * gap) / (k + 1));
  }

  /**
   * The middle of the widest gap between an atom's placed bonds that does not open into one of its rings: straight
   * out of a ring, and out of the corner where three rings meet.
   */
  private openDirection(atom: number, placed: readonly number[]): number {
    const p = this.at[atom]!;
    const centres = this.rings.filter((ring) => ring.includes(atom)).map((ring) => mean(ring.map((member) => this.at[member]!)));
    const taken = placed.map((other) => angleOf(sub(this.at[other]!, p))).sort((x, y) => x - y);
    let best = 0;
    let bestScore = -Infinity;
    taken.forEach((angle, j) => {
      const next = j + 1 < taken.length ? taken[j + 1]! : taken[0]! + TAU;
      const size = next - angle;
      const middle = angle + size / 2;
      const intoRing = centres.some((centre) => Math.cos(angleOf(sub(centre, p)) - middle) > 0.5);
      const score = size - (intoRing ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = middle;
      }
    });
    return best;
  }

  /** How close a point is to the atoms already placed: the sum of how far each within 1.5 is inside that. */
  private crowding(q: Point, except: number): number {
    let score = 0;
    this.at.forEach((p, atom) => {
      if (p === undefined || atom === except) return;
      const d = length(sub(q, p));
      if (d < 1.5) score += (1.5 - d) ** 2;
    });
    return score;
  }

  /** Places a whole ring system so that `entry` sits at the end of a bond from `from`, pointing out towards it. */
  private placeSystem(system: System, entry: number, from: number, angle: number): void {
    const local = this.localOf(system);
    const target = add(this.at[from]!, polar(angle));
    const entryLocal = local.get(entry)!;
    const ringNeighbours = neighboursOf(this.molecule, entry).filter((other) => local.has(other));
    const outLocal = sub(entryLocal, mean(ringNeighbours.map((other) => local.get(other)!)));
    let best: Map<number, Point> | undefined;
    let bestScore = Infinity;
    for (const mirror of [false, true]) {
      const flip = (q: Point): Point => (mirror ? { x: q.x, y: -q.y } : q);
      const out = flip(outLocal);
      const turnBy = angle + Math.PI - angleOf(out);
      const placed = new Map<number, Point>();
      for (const [atom, q] of local) placed.set(atom, add(target, rotate(sub(flip(q), flip(entryLocal)), turnBy)));
      let score = 0;
      for (const q of placed.values()) score += this.crowding(q, from);
      if (score < bestScore - 1e-9) {
        bestScore = score;
        best = placed;
      }
    }
    for (const [atom, q] of best!) this.at[atom] = q;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Atoms that land on each other: branches turned over at a single bond.

/** Atoms closer than this, not bonded to each other, are in each other's way. */
const TOO_CLOSE = 0.75;
const MOST_ROUNDS = 24;
const MOST_TRIED = 10;

function crossing(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
  const d = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(q1, q2, p1);
  const d2 = d(q1, q2, p2);
  const d3 = d(p1, p2, q1);
  const d4 = d(p1, p2, q2);
  return d1 * d2 < -1e-9 && d3 * d4 < -1e-9;
}

/** One number for a pair of atoms, the same whichever comes first. */
function pairKey(a: number, b: number, atomCount: number): number {
  return Math.min(a, b) * atomCount + Math.max(a, b);
}

/** How badly a piece's atoms crowd each other, and how many of its bonds cross; counting stops once it reaches `enough`. */
function badness(atoms: readonly number[], bonds: readonly Bond[], at: readonly (Point | undefined)[], bonded: Set<number>, enough = Infinity): number {
  let score = 0;
  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      const a = atoms[i]!;
      const b = atoms[j]!;
      const dx = at[a]!.x - at[b]!.x;
      const dy = at[a]!.y - at[b]!.y;
      if (dx * dx + dy * dy >= TOO_CLOSE * TOO_CLOSE) continue;
      if (bonded.has(pairKey(a, b, at.length))) continue;
      const d = Math.sqrt(dx * dx + dy * dy);
      score += 10 * (TOO_CLOSE - d) ** 2 + 1;
    }
    if (score >= enough) return score;
  }
  for (let i = 0; i < bonds.length; i++) {
    for (let j = i + 1; j < bonds.length; j++) {
      const x = bonds[i]!;
      const y = bonds[j]!;
      if (x.a === y.a || x.a === y.b || x.b === y.a || x.b === y.b) continue;
      if (crossing(at[x.a]!, at[x.b]!, at[y.a]!, at[y.b]!)) score += 2;
    }
    if (score >= enough) return score;
  }
  return score;
}

/** The atoms on `atom`'s side of bond `k`, or nothing when the bond is in a ring. */
function sideOf(molecule: Molecule, k: number, atom: number): number[] {
  const other = across(molecule, k, atom);
  const seen = new Set([other, atom]);
  const waiting = [atom];
  for (let head = 0; head < waiting.length; head++) {
    for (const next of neighboursOf(molecule, waiting[head]!)) {
      if (seen.has(next)) continue;
      seen.add(next);
      waiting.push(next);
    }
  }
  return waiting;
}

/** The bonds on the shortest way from one atom to another. */
function pathBonds(molecule: Molecule, from: number, to: number): number[] {
  const cameBy = new Map<number, number>([[from, -1]]);
  const waiting = [from];
  for (let head = 0; head < waiting.length && !cameBy.has(to); head++) {
    const atom = waiting[head]!;
    for (const k of molecule.bondsOf[atom]!) {
      const other = across(molecule, k, atom);
      if (cameBy.has(other)) continue;
      cameBy.set(other, k);
      waiting.push(other);
    }
  }
  const bonds: number[] = [];
  for (let atom = to; atom !== from && cameBy.has(atom); ) {
    const k = cameBy.get(atom)!;
    bonds.push(k);
    atom = across(molecule, k, atom);
  }
  return bonds;
}

/** Turns over or swings branches at single bonds outside rings until nothing lands on anything else, or no move helps. */
function untangle(molecule: Molecule, atoms: readonly number[], at: (Point | undefined)[]): void {
  const bonded = new Set(molecule.bonds.map((bond) => pairKey(bond.a, bond.b, at.length)));
  const inPiece = new Set(atoms);
  const bonds = molecule.bonds.filter((bond) => at[bond.a] !== undefined && inPiece.has(bond.a));
  let score = badness(atoms, bonds, at, bonded);
  const given = new Set<number>();
  for (let round = 0; round < MOST_ROUNDS && score > 0; round++) {
    // The closest pair not yet given up on.
    let pair: [number, number] | undefined;
    let closest = TOO_CLOSE;
    for (let i = 0; i < atoms.length; i++) {
      for (let j = i + 1; j < atoms.length; j++) {
        const a = atoms[i]!;
        const b = atoms[j]!;
        const key = pairKey(a, b, at.length);
        if (bonded.has(key) || given.has(key)) continue;
        const d = length(sub(at[a]!, at[b]!));
        if (d < closest) {
          closest = d;
          pair = [a, b];
        }
      }
    }
    if (pair === undefined) break;
    const path = pathBonds(molecule, pair[0], pair[1]).filter((k) => !molecule.bonds[k]!.ring && molecule.bonds[k]!.order === 1);
    // The bonds nearest the middle of the way between them first.
    path.sort((x, y) => Math.abs(path.indexOf(x) - path.length / 2) - Math.abs(path.indexOf(y) - path.length / 2));
    let bestScore = score;
    let bestMove: Map<number, Point> | undefined;
    for (const k of path.slice(0, MOST_TRIED)) {
      const bond = molecule.bonds[k]!;
      const sideA = sideOf(molecule, k, bond.a);
      const sideB = sideOf(molecule, k, bond.b);
      const [moving, pivot] = sideA.length <= sideB.length ? [sideA, bond.b] : [sideB, bond.a];
      if (moving.length <= 1 && moving[0] !== pair[0] && moving[0] !== pair[1]) continue;
      const origin = at[pivot]!;
      const axis = unit(sub(at[bond.a === pivot ? bond.b : bond.a]!, origin));
      const moves: ((q: Point) => Point)[] = [
        // Turned over the bond.
        (q) => {
          const v = sub(q, origin);
          const along = v.x * axis.x + v.y * axis.y;
          return add(origin, sub(scale(axis, 2 * along), v));
        },
        (q) => add(origin, rotate(sub(q, origin), 60 * DEG)),
        (q) => add(origin, rotate(sub(q, origin), -60 * DEG)),
        (q) => add(origin, rotate(sub(q, origin), 30 * DEG)),
        (q) => add(origin, rotate(sub(q, origin), -30 * DEG)),
      ];
      for (const move of moves) {
        const before = moving.map((atom) => at[atom]!);
        moving.forEach((atom) => (at[atom] = move(at[atom]!)));
        const tried = badness(atoms, bonds, at, bonded, bestScore);
        if (tried < bestScore - 1e-6) {
          bestScore = tried;
          bestMove = new Map(moving.map((atom) => [atom, at[atom]!]));
        }
        moving.forEach((atom, j) => (at[atom] = before[j]));
      }
    }
    if (bestMove === undefined) {
      given.add(pairKey(pair[0], pair[1], at.length));
      continue;
    }
    for (const [atom, q] of bestMove) at[atom] = q;
    score = bestScore;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The whole molecule.

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function boxOf(points: readonly Point[]): Box {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const p of points) {
    box.left = Math.min(box.left, p.x);
    box.right = Math.max(box.right, p.x);
    box.top = Math.min(box.top, p.y);
    box.bottom = Math.max(box.bottom, p.y);
  }
  return box;
}

/** Turns a piece so it lies wider than tall, when it is much taller than wide at the angle it was laid out at. */
function lieFlat(atoms: readonly number[], at: Point[]): void {
  const points = atoms.map((atom) => at[atom]!);
  const sizeAt = (angle: number): { w: number; h: number } => {
    const box = boxOf(points.map((p) => rotate(p, angle)));
    return { w: box.right - box.left, h: box.bottom - box.top };
  };
  const upright = sizeAt(0);
  if (upright.h <= upright.w * 1.25) return;
  let best = 0;
  let bestRatio = upright.h / Math.max(upright.w, 1e-6);
  for (let k = 1; k < 6; k++) {
    const { w, h } = sizeAt(k * 30 * DEG);
    if (h / Math.max(w, 1e-6) < bestRatio - 0.05) {
      bestRatio = h / Math.max(w, 1e-6);
      best = k * 30 * DEG;
    }
  }
  if (best !== 0) for (const atom of atoms) at[atom] = rotate(at[atom]!, best);
}

/** Which way an atom faces out of its piece: away from the atoms bonded to it. */
function outward(molecule: Molecule, atom: number, at: readonly Point[]): Point {
  const neighbours = neighboursOf(molecule, atom);
  if (neighbours.length === 0) return { x: 1, y: 0 };
  const out = unit(sub(at[atom]!, mean(neighbours.map((other) => at[other]!))));
  return length(out) < 1e-9 ? { x: 1, y: 0 } : out;
}

/** The gap between two pieces side by side, and the room an arrow takes. */
const GAP = 1.1;
const PLUS_GAP = 1.8;
const ARROW_LENGTH = 2.6;
const ARROW_ROOM = 0.9;
/** How far apart two atoms of different pieces joined by an interaction are drawn, in bond lengths. */
export const INTERACTION_LENGTH = 2;

/**
 * Lays out a molecule. `joined` are interactions between atoms (a hydrogen bond): two pieces joined by one are set
 * so the two atoms face each other across it.
 */
export function layOut(molecule: Molecule, joined: readonly Joined[] = []): Layout {
  const n = molecule.atoms.length;
  const rings = ringsOf(molecule);
  const systems = systemsOf(rings, n);
  const placed: (Point | undefined)[] = new Array<Point | undefined>(n).fill(undefined);
  const pieces: number[][] = Array.from({ length: molecule.parts }, () => []);
  molecule.atoms.forEach((atom, k) => pieces[atom.part]!.push(k));
  const piece = new Piece(molecule, systems, placed);
  for (const atoms of pieces) {
    piece.layOut(atoms);
    untangle(molecule, atoms, placed);
  }
  const at = placed.map((p) => p ?? { x: 0, y: 0 });
  for (const atoms of pieces) lieFlat(atoms, at);

  // Pieces joined by an interaction are set against each other first, as one group.
  const groupOf = pieces.map((_, k) => k);
  const groupFind = (k: number): number => {
    while (groupOf[k] !== k) k = groupOf[k] = groupOf[groupOf[k]!]!;
    return k;
  };
  for (const join of joined) {
    const a = molecule.atoms[join.from]?.part;
    const b = molecule.atoms[join.to]?.part;
    if (a === undefined || b === undefined || a === b || groupFind(a) === groupFind(b)) continue;
    if (molecule.atoms[join.from]!.side !== molecule.atoms[join.to]!.side) continue;
    // The later piece is moved to the earlier one.
    const [still, moved, fixedAtom, movedAtom] = a < b ? [a, b, join.from, join.to] : [b, a, join.to, join.from];
    const movedAtoms = pieces.flatMap((atoms, k) => (groupFind(k) === groupFind(moved) ? atoms : []));
    const stillAtoms = pieces.flatMap((atoms, k) => (groupFind(k) === groupFind(still) ? atoms : []));
    setAgainst(molecule, at, fixedAtom, movedAtom, stillAtoms, movedAtoms);
    groupOf[groupFind(moved)] = groupFind(still);
  }

  // Groups in a row, a reaction's sides apart.
  const groups: { atoms: number[]; side: number }[] = [];
  const seenGroups = new Map<number, number>();
  pieces.forEach((atoms, k) => {
    const root = groupFind(k);
    let index = seenGroups.get(root);
    if (index === undefined) {
      seenGroups.set(root, (index = groups.length));
      groups.push({ atoms: [], side: molecule.atoms[atoms[0]!]!.side });
    }
    groups[index]!.atoms.push(...atoms);
  });
  groups.sort((x, y) => x.side - y.side);
  const plus: Point[] = [];
  let arrow: Layout["arrow"];
  let cursor = 0;
  let previous: { side: number } | undefined;
  for (const group of groups) {
    const box = boxOf(group.atoms.map((atom) => at[atom]!));
    if (previous !== undefined) {
      if (molecule.reaction && group.side !== previous.side) {
        // Agents (written between two ">") are set like the rest, before the arrow.
        if (group.side === 2 && arrow === undefined) {
          arrow = { from: { x: cursor + ARROW_ROOM, y: 0 }, to: { x: cursor + ARROW_ROOM + ARROW_LENGTH, y: 0 } };
          cursor += ARROW_LENGTH + 2 * ARROW_ROOM;
        } else cursor += PLUS_GAP;
      } else if (molecule.reaction) {
        plus.push({ x: cursor + PLUS_GAP / 2, y: 0 });
        cursor += PLUS_GAP;
      } else cursor += GAP;
    }
    const shift = { x: cursor - box.left, y: -(box.top + box.bottom) / 2 };
    for (const atom of group.atoms) at[atom] = add(at[atom]!, shift);
    cursor += box.right - box.left;
    previous = group;
  }
  if (molecule.reaction && arrow === undefined) {
    // Nothing after the arrow: it ends the row.
    arrow = { from: { x: cursor + ARROW_ROOM, y: 0 }, to: { x: cursor + ARROW_ROOM + ARROW_LENGTH, y: 0 } };
  }
  return { at, rings, plus, arrow };
}

/** Moves the atoms `moving` (one group of pieces) rigidly so that `movedAtom` faces `fixedAtom` across an interaction. */
function setAgainst(molecule: Molecule, at: Point[], fixedAtom: number, movedAtom: number, still: readonly number[], moving: readonly number[]): void {
  const outFixed = outward(molecule, fixedAtom, at);
  const target = add(at[fixedAtom]!, scale(outFixed, INTERACTION_LENGTH));
  const outMoved = outward(molecule, movedAtom, at);
  const origin = at[movedAtom]!;
  let best: Point[] | undefined;
  let bestScore = Infinity;
  for (const mirror of [false, true]) {
    const flip = (q: Point): Point => (mirror ? { x: q.x, y: -(q.y - origin.y) + origin.y } : q);
    const out = mirror ? { x: outMoved.x, y: -outMoved.y } : outMoved;
    // An atom bonded to nothing has no side of its own to face with.
    const turnBy = molecule.bondsOf[movedAtom]!.length === 0 ? 0 : angleOf(scale(outFixed, -1)) - angleOf(out);
    const placedAt = moving.map((atom) => add(target, rotate(sub(flip(at[atom]!), origin), turnBy)));
    let score = 0;
    for (const q of placedAt) {
      for (const atom of still) {
        const d = length(sub(q, at[atom]!));
        if (d < 1.6) score += (1.6 - d) ** 2;
      }
    }
    if (score < bestScore) {
      bestScore = score;
      best = placedAt;
    }
  }
  moving.forEach((atom, k) => (at[atom] = best![k]!));
}
