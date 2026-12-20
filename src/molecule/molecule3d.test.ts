import { describe, expect, it } from "vitest";
import { renderFigure } from "../index.ts";
import { LIMITS } from "../limits.ts";
import { cross, dot, norm, sub, unit, type Vec3 } from "../solid/vec.ts";
import { buildModel, type Model3 } from "./geometry.ts";
import { readSmiles } from "./smiles.ts";
import type { Interaction } from "./types.ts";
import { MOST_3D_ATOMS } from "./validate.ts";

/** The 3D view of a molecule: its geometry worked out from the graph, and the ball-and-stick picture. */

function model(smiles: string, interactions: Interaction[] = []): Model3 {
  const read = readSmiles(smiles);
  if (!read.ok) throw new Error(read.error);
  return buildModel(read.molecule, interactions);
}

function distance(m: Model3, a: number, b: number): number {
  return norm(sub(m.atoms[a]!.at, m.atoms[b]!.at));
}

function angle(m: Model3, i: number, j: number, k: number): number {
  const u = unit(sub(m.atoms[i]!.at, m.atoms[j]!.at));
  const v = unit(sub(m.atoms[k]!.at, m.atoms[j]!.at));
  return (Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * 180) / Math.PI;
}

/** Every angle round atom `j` between its neighbours. */
function anglesAt(m: Model3, j: number): number[] {
  const round = m.neighbours[j]!;
  const angles: number[] = [];
  for (let a = 0; a < round.length; a++) for (let b = a + 1; b < round.length; b++) angles.push(angle(m, round[a]!, j, round[b]!));
  return angles;
}

/** How far `p` is from the plane through `a`, `b` and `c`. */
function offPlane(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const n = unit(cross(sub(b, a), sub(c, a)));
  return Math.abs(dot(sub(p, a), n));
}

function torsion(m: Model3, a: number, b: number, c: number, d: number): number {
  const [p, q, r, s] = [a, b, c, d].map((k) => m.atoms[k]!.at) as [Vec3, Vec3, Vec3, Vec3];
  const b1 = sub(q, p);
  const b2 = sub(r, q);
  const b3 = sub(s, r);
  const n1 = cross(b1, b2);
  const n2 = cross(b2, b3);
  const x = dot(n1, n2);
  const y = dot(cross(n1, n2), unit(b2));
  return Math.abs((Math.atan2(y, x) * 180) / Math.PI);
}

function hydrogensOn(m: Model3, k: number): number[] {
  return m.neighbours[k]!.filter((other) => m.atoms[other]!.element === "H");
}

describe("the geometry of a molecule in space", () => {
  it("adds every hydrogen as an atom, after the SMILES atoms, on the atom it belongs to", () => {
    const ethanol = model("CCO");
    expect(ethanol.atoms.map((atom) => atom.element).join("")).toBe("CCOHHHHHH");
    expect(ethanol.atoms.slice(3).every((atom) => atom.added)).toBe(true);
    expect(hydrogensOn(ethanol, 0)).toHaveLength(3);
    expect(hydrogensOn(ethanol, 2)).toHaveLength(1);
  });

  it("gives VSEPR angles: water bent, ammonia pyramidal, methane tetrahedral, carbon dioxide straight", () => {
    const water = model("O");
    expect(angle(water, 1, 0, 2)).toBeCloseTo(104.5, 0);
    const ammonia = model("N");
    for (const a of anglesAt(ammonia, 0)) expect(a).toBeCloseTo(107, 0);
    // Pyramidal: the nitrogen stands out of the plane of its hydrogens.
    expect(offPlane(ammonia.atoms[0]!.at, ammonia.atoms[1]!.at, ammonia.atoms[2]!.at, ammonia.atoms[3]!.at)).toBeGreaterThan(0.3);
    for (const a of anglesAt(model("C"), 0)) expect(a).toBeCloseTo(109.47, 0);
    expect(angle(model("O=C=O"), 0, 1, 2)).toBeGreaterThan(179);
    expect(angle(model("C#N"), 2, 0, 1)).toBeGreaterThan(179);
    // A trigonal carbon: formaldehyde is flat at 120°.
    const formaldehyde = model("C=O");
    for (const a of anglesAt(formaldehyde, 0)) expect(a).toBeGreaterThan(115);
    expect(offPlane(formaldehyde.atoms[0]!.at, formaldehyde.atoms[1]!.at, formaldehyde.atoms[2]!.at, formaldehyde.atoms[3]!.at)).toBeLessThan(0.02);
  });

  it("gives five and six bonds and lone pairs their shapes: octahedral, square planar, seesaw", () => {
    const sf6 = anglesAt(model("FS(F)(F)(F)(F)F"), 1).sort((a, b) => a - b);
    expect(sf6.filter((a) => Math.abs(a - 90) < 3)).toHaveLength(12);
    expect(sf6.filter((a) => a > 177)).toHaveLength(3);
    const xef4 = anglesAt(model("F[Xe](F)(F)F"), 1);
    expect(xef4.filter((a) => Math.abs(a - 90) < 3)).toHaveLength(4);
    expect(xef4.filter((a) => a > 177)).toHaveLength(2);
    const sf4 = anglesAt(model("FS(F)(F)F"), 1);
    expect(sf4.some((a) => a > 177)).toBe(true);
    expect(sf4.some((a) => Math.abs(a - 120) < 3)).toBe(true);
  });

  it("takes bond lengths from the elements and the order, and makes an aromatic ring's bonds one length", () => {
    const ethanol = model("CCO");
    expect(distance(ethanol, 0, 1)).toBeCloseTo(1.54, 1);
    expect(distance(ethanol, 1, 2)).toBeCloseTo(1.43, 1);
    expect(distance(ethanol, 2, hydrogensOn(ethanol, 2)[0]!)).toBeCloseTo(0.96, 1);
    expect(distance(model("C=C"), 0, 1)).toBeCloseTo(1.34, 1);
    expect(distance(model("C#C"), 0, 1)).toBeCloseTo(1.2, 1);
    const benzene = model("c1ccccc1");
    for (let k = 0; k < 6; k++) expect(distance(benzene, k, (k + 1) % 6)).toBeCloseTo(1.39, 2);
    for (let k = 0; k < 6; k++) expect(anglesAt(benzene, k).every((a) => Math.abs(a - 120) < 1)).toBe(true);
    // Flat: every atom, hydrogens too, in the ring's plane.
    const [a, b, c] = [0, 2, 4].map((k) => benzene.atoms[k]!.at) as [Vec3, Vec3, Vec3];
    for (const atom of benzene.atoms) expect(offPlane(atom.at, a, b, c)).toBeLessThan(0.03);
  });

  it("keeps a fused aromatic system and its amide nitrogens flat (caffeine)", () => {
    const caffeine = model("Cn1cnc2c1c(=O)n(C)c(=O)n2C");
    const ring = caffeine.atoms.flatMap((atom, k) => (!atom.added && atom.element !== "O" && k !== 0 && k !== 10 && k !== 13 ? [k] : []));
    const [a, b, c] = [1, 4, 8].map((k) => caffeine.atoms[k]!.at) as [Vec3, Vec3, Vec3];
    for (const k of ring) expect(offPlane(caffeine.atoms[k]!.at, a, b, c), `atom ${k}`).toBeLessThan(0.08);
    expect(caffeine.crowded).toBe(0);
  });

  it("staggers single bonds between tetrahedral atoms, and puckers a saturated ring", () => {
    const ethane = model("CC");
    const front = hydrogensOn(ethane, 0)[0]!;
    for (const back of hydrogensOn(ethane, 1)) {
      const t = torsion(ethane, front, 0, 1, back);
      expect(Math.min(Math.abs(t - 60), Math.abs(t - 180))).toBeLessThan(8);
    }
    const cyclohexane = model("C1CCCCC1");
    for (let k = 0; k < 6; k++) {
      expect(distance(cyclohexane, k, (k + 1) % 6)).toBeCloseTo(1.54, 1);
      // A chair: every ring torsion near 55°, none eclipsed.
      expect(torsion(cyclohexane, k, (k + 1) % 6, (k + 2) % 6, (k + 3) % 6)).toBeGreaterThan(40);
    }
  });

  it("keeps atoms that are not bonded apart, and comes out the same every time", () => {
    for (const smiles of ["OCC1OC(O)C(O)C(O)C1O", "C[C@@H](C(=O)O)N", "CC(C)(C)C(C)(C)C", "C1CC2CCC1CC2"]) {
      const first = model(smiles);
      expect(first.crowded, smiles).toBe(0);
      expect(model(smiles).atoms.map((atom) => atom.at)).toEqual(first.atoms.map((atom) => atom.at));
    }
  });

  it("sets two molecules joined by a hydrogen bond so it is straight and 1.9 Å from the hydrogen", () => {
    const pair = model("O.O", [{ from: 0, to: 1, label: "" }]);
    const join = pair.joins[0]!;
    expect(pair.atoms[join.from]!.element).toBe("H");
    expect(join.to).toBe(1);
    expect(distance(pair, join.from, join.to)).toBeCloseTo(1.9, 1);
    expect(angle(pair, 0, join.from, 1)).toBeGreaterThan(170);
    // Written with the hydrogen as an atom, the bond is drawn from that hydrogen.
    const written = model("[H]O[H].O", [{ from: 2, to: 3, label: "" }]);
    expect(written.joins[0]).toMatchObject({ from: 2, to: 3 });
    expect(distance(written, 2, 3)).toBeCloseTo(1.9, 1);
    // Pieces not joined stand apart in a row.
    const salt = model("[Na+].[Cl-]");
    expect(distance(salt, 0, 1)).toBeGreaterThan(2);
  });

  it("does bounded work on the largest molecules the limits allow", () => {
    const costly = ["C".repeat(LIMITS.heavyAtoms), "C1CCCCC1".repeat(12).slice(0, 96 * 2), "c1" + "c".repeat(97) + "c1", "C(C(C(C(C(C(C(C(C(C(C(C(C(C(C(C)C)C)C)C)C)C)C)C)C)C)C)C)C)C)C"];
    for (const smiles of costly) {
      const started = performance.now();
      const result = renderFigure({ type: "molecule", view: "3d", smiles });
      expect(performance.now() - started, smiles).toBeLessThan(2500);
      expect(result.ok, smiles).toBe(true);
    }
  });

  it("draws a molecule of more atoms than a 3D view holds skeletal, with a warning, hydrogens counted", () => {
    for (const smiles of ["C".repeat(40), "[CH9]".repeat(20)]) {
      const result = renderFigure({ type: "molecule", view: "3d", smiles });
      expect(result.ok, smiles).toBe(true);
      expect(JSON.stringify(result), smiles).toContain(`a 3D view draws at most ${MOST_3D_ATOMS} atoms`);
    }
    expect(JSON.stringify(renderFigure({ type: "molecule", view: "3d", smiles: "C".repeat(38) }))).not.toContain("a 3D view draws at most");
  });
});

describe("a molecule drawn in 3D", () => {
  function drawn(spec: Record<string, unknown>, options: object = {}) {
    const result = renderFigure({ type: "molecule", view: "3d", ...spec }, { maxWidth: 680, id: "m", ...options });
    if (!result.ok) throw new Error(result.errors.join(" | "));
    return result;
  }

  it("draws a ball for every atom and sticks for bonds, with a key of the elements, and nothing to fix", () => {
    const result = drawn({ smiles: "CCO", title: "Ethanol" });
    expect(result.mustFix).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.svg.match(/<circle [^>]*fill="url\(#m-b/g)).toHaveLength(9);
    expect(result.svg).toContain("<radialGradient");
    for (const element of [">C<", ">H<", ">O<"]) expect(result.svg).toContain(element);
  });

  it("can be turned: it says where it is seen from, and draws itself from anywhere at the same size", () => {
    const result = drawn({ smiles: "c1ccccc1O" });
    expect(result.view).toBeDefined();
    const turned = result.frame!(0, 120, 40);
    const again = result.frame!(0, 300, -20);
    const size = (svg: string) => /width="(\d+)" height="(\d+)"/.exec(svg)?.slice(1).join("x");
    expect(size(turned)).toBe(size(again));
    expect(turned).not.toBe(again);
    expect(result.frame!(0, Number.NaN, Infinity)).toContain("<svg");
  });

  it("reads other words for the view, warns of one it does not know, and draws a reaction skeletal", () => {
    expect(drawn({ smiles: "CCO", view: "ball-and-stick" }).view).toBeDefined();
    for (const view of ["flat", undefined]) {
      const flat = renderFigure({ type: "molecule", smiles: "CCO", view });
      expect(flat.ok && flat.view).toBeUndefined();
    }
    const unknown = renderFigure({ type: "molecule", smiles: "CCO", view: "spacefill" });
    expect(unknown.ok && unknown.warnings.join(" ")).toContain("is not one of: skeletal, 3d");
    const reaction = renderFigure({ type: "molecule", smiles: "CCO.CC(=O)O>>CCOC(C)=O.O", view: "3d" });
    expect(reaction.ok && reaction.warnings.join(" ")).toContain("a reaction is drawn skeletal");
    expect(reaction.ok && reaction.view).toBeUndefined();
  });

  it("marks atoms with labels beside the picture and a colour round the ball, and draws interactions dashed", () => {
    const result = drawn({ smiles: "O.O", atoms: [{ at: 0, label: "Donor", color: "teal" }], interactions: [{ from: 0, to: 1, label: "Hydrogen bond" }] });
    expect(result.svg).toContain(">Donor<");
    expect(result.svg).toContain(">Hydrogen bond<");
    expect(result.svg).toContain('stroke-dasharray="4 3.5"');
    expect(result.mustFix).toEqual([]);
  });

  it("writes a charge beside its atom, and says when handedness is not followed", () => {
    const result = drawn({ smiles: "C[C@@H](C(=O)[O-])[NH3+]" });
    expect(result.svg).toContain(">+<");
    expect(result.svg).toContain(">−<");
    expect(result.notes.join(" ")).toContain("handedness");
  });

  it("keeps markup as text, and never throws on hostile molecules", () => {
    const marked = drawn({ smiles: "CCO", title: "<b>&</b>", atoms: [{ at: 2, label: '<script>"x"</script>' }] });
    expect(marked.svg).not.toContain("<script>");
    expect(marked.svg).not.toContain("<b>");
    const hostile = ["[H][H]", "[H]", "[Na+]", "*", "[Fe](C)(C)(C)(C)(C)(C)(C)C", "C(=O)(=O)(=O)(=O)=O", "[U+6]", "c1ccccc1.c1ccccc1.c1ccccc1", "C1CC1", "C12C3C4C1C5C2C3C45", "[C+99]", "[CH999]", "[999999999C]", "O.O.O.O.O.O"];
    for (const smiles of hostile) {
      const result = renderFigure({ type: "molecule", view: "3d", smiles, interactions: [{ from: 0, to: 1 }] });
      expect(typeof result.ok, smiles).toBe("boolean");
      if (result.ok) {
        expect(result.svg, smiles).not.toContain("NaN");
      }
    }
  });

  it("draws in the dark theme and at a phone's width", () => {
    const dark = drawn({ smiles: "Cn1cnc2c1c(=O)n(C)c(=O)n2C" }, { theme: "dark" });
    expect(dark.svg).not.toContain("NaN");
    const narrow = drawn({ smiles: "OCC1OC(O)C(O)C(O)C1O", atoms: [{ at: 1, label: "C6" }] }, { maxWidth: 360 });
    expect(narrow.width).toBeLessThanOrEqual(360);
  });
});
