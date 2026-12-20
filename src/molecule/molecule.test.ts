import { describe, expect, it } from "vitest";
import { FIGURES_HELP, normalise, renderFigure } from "../index.ts";
import { LIMITS } from "../limits.ts";
import { ringsOf } from "./graph.ts";
import { layOut } from "./layout.ts";
import { readSmiles } from "./smiles.ts";

/** Molecules: the SMILES reader, the graph worked out from it, the flat layout, and the drawing. */

function molecule(smiles: string) {
  const read = readSmiles(smiles);
  if (!read.ok) throw new Error(read.error);
  return read.molecule;
}

/** Each atom as its symbol and its hydrogens, as a chemist would write it: "CH3 CH2 OH". */
function written(smiles: string): string {
  return molecule(smiles)
    .atoms.map((atom) => `${atom.element}${atom.hydrogens > 0 ? `H${atom.hydrogens > 1 ? atom.hydrogens : ""}` : ""}${atom.charge > 0 ? "+" : atom.charge < 0 ? "-" : ""}`)
    .join(" ");
}

function orders(smiles: string): string {
  return molecule(smiles)
    .bonds.map((bond) => bond.order)
    .join("");
}

function errorOf(smiles: string): string {
  const read = readSmiles(smiles);
  if (read.ok) throw new Error(`${smiles} was read`);
  return read.error;
}

function drawn(spec: unknown) {
  const result = renderFigure(spec, { maxWidth: 680, id: "m" });
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

function textsOf(svg: string): string[] {
  return [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((match) => match[1]!);
}

const MOLECULES = {
  water: "O",
  ethanol: "CCO",
  benzene: "c1ccccc1",
  caffeine: "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
  glucose: "OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O",
  aspirin: "CC(=O)Oc1ccccc1C(=O)O",
  alanine: "C[C@@H](C(=O)O)N",
  acetate: "CC(=O)[O-]",
  naphthalene: "c1ccc2ccccc2c1",
  cholesterol: "CC(C)CCC[C@@H](C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C",
  ibuprofen: "CC(C)Cc1ccc(cc1)C(C)C(=O)O",
  tertButanol: "CC(C)(C)O",
  norbornane: "C1CC2CCC1C2",
  spiro: "C1CCC2(CC1)CCCC2",
  biphenyl: "c1ccccc1-c1ccccc1",
  acetylene: "CC#CC",
  palmitic: "CCCCCCCCCCCCCCCC(=O)O",
  adenine: "Nc1ncnc2[nH]cnc12",
  sulfate: "OS(=O)(=O)O",
  ammonium: "[NH4+]",
  ring12: "C1CCCCCCCCCCC1",
} as const;

describe("the SMILES reader", () => {
  it("works out every hydrogen of the organic subset", () => {
    expect(written("O")).toBe("OH2");
    expect(written("CCO")).toBe("CH3 CH2 OH");
    expect(written("C=C")).toBe("CH2 CH2");
    expect(written("C#N")).toBe("CH N");
    expect(written("C[C@@H](C(=O)O)N")).toBe("CH3 CH C O OH NH2");
    expect(written("OS(=O)(=O)O")).toBe("OH S O O OH");
    expect(written("ClC(Cl)Cl")).toBe("Cl CH Cl Cl");
  });

  it("reads atoms in brackets as written: hydrogens, charges, isotopes", () => {
    expect(written("CC(=O)[O-]")).toBe("CH3 C O O-");
    expect(written("[NH4+]")).toBe("NH4+");
    expect(written("[Na+].[Cl-]")).toBe("Na+ Cl-");
    const labelled = molecule("[13CH4]").atoms[0]!;
    expect([labelled.isotope, labelled.hydrogens]).toEqual([13, 4]);
    expect(molecule("[Fe+++]").atoms[0]!.charge).toBe(3);
    expect(molecule("[Cu+2]").atoms[0]!.charge).toBe(2);
    expect(molecule("[O--]").atoms[0]!.charge).toBe(-2);
  });

  it("gives aromatic rings a Kekulé form, a pyrrole-type nitrogen its hydrogen", () => {
    expect(orders("c1ccccc1")).toBe("212121");
    expect(written("c1ccncc1")).toBe("CH CH CH N CH CH");
    expect(written("c1cc[nH]c1")).toBe("CH CH CH NH CH");
    // Written without its hydrogen, the nitrogen is given one, as chemists mean.
    expect(written("c1ccnc1")).toBe("CH CH CH NH CH");
    expect(molecule("c1ccnc1").problems).toEqual([]);
    // Caffeine: two double bonds in the rings, two C=O outside them.
    expect(molecule(MOLECULES.caffeine).bonds.filter((bond) => bond.order === 2)).toHaveLength(4);
    // Naphthalene: five double bonds over ten atoms.
    expect(molecule(MOLECULES.naphthalene).bonds.filter((bond) => bond.order === 2)).toHaveLength(5);
    // Biphenyl: the bond between the rings is single, whether or not it is written.
    for (const smiles of ["c1ccccc1-c1ccccc1", "c1ccccc1c1ccccc1"]) expect(molecule(smiles).bonds.filter((bond) => bond.order === 2)).toHaveLength(6);
  });

  it("says when an aromatic ring has no Kekulé form, or an atom has too many bonds", () => {
    expect(molecule("c1cccc1").problems.join(" ")).toContain("no Kekulé form");
    expect(molecule("C(C)(C)(C)(C)C").problems.join(" ")).toContain("atom 0 (C) has 5 bonds");
    expect(molecule("[CH4]C").problems.join(" ")).toContain("has 5 bonds");
  });

  it("reads ring numbers to %99, branches, pieces and reactions", () => {
    expect(ringsOf(molecule("C%12CCCCC%12"))).toHaveLength(1);
    expect(ringsOf(molecule(MOLECULES.cholesterol))).toHaveLength(4);
    expect(molecule("O.O").parts).toBe(2);
    const reaction = molecule("CC(=O)O.OCC>>CC(=O)OCC.O");
    expect(reaction.reaction).toBe(true);
    expect(reaction.atoms.map((atom) => atom.side)).toEqual([0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 2, 2, 2, 2]);
    expect(molecule("CC>[Pt]>CC").atoms.map((atom) => atom.side)).toEqual([0, 0, 1, 2, 2]);
    // Chirality and the directions of double bonds are read and not drawn.
    expect(orders("F/C=C/F")).toBe("121");
  });

  it("says where it stopped, and why", () => {
    expect(errorOf("")).toContain("is empty");
    expect(errorOf("C(")).toContain("never closed");
    expect(errorOf("C)C")).toContain("closes no branch");
    expect(errorOf("C1CC")).toContain("ring 1, opened at character 2, is never closed");
    expect(errorOf("Xx")).toContain("not an element");
    expect(errorOf("CZn")).toContain("goes in brackets, as [Zn]");
    expect(errorOf("C==C")).toContain("two bonds in a row");
    expect(errorOf("C=")).toContain("ends with a bond");
    expect(errorOf("=C")).toContain("no atom before it");
    expect(errorOf("[Zz]")).toContain('"Zz" is not an element');
    expect(errorOf("[C")).toContain("never closed");
    expect(errorOf("C11")).toContain("closes on the atom that opened it");
    expect(errorOf("C12CC12")).toContain("already bonded");
    expect(errorOf("C%1C")).toContain("two-digit ring number");
    expect(errorOf("C>C>C>C")).toContain("three parts at most");
    expect(errorOf("C C")).toContain("space");
    expect(errorOf("C()C")).toContain("empty");
  });

  it("holds every limit, and never throws on hostile text", () => {
    expect(errorOf("C".repeat(LIMITS.smiles + 1))).toContain(`the most is ${LIMITS.smiles}`);
    expect(errorOf("C".repeat(LIMITS.heavyAtoms + 1))).toContain(`more than ${LIMITS.heavyAtoms} atoms other than hydrogen`);
    expect(readSmiles("C".repeat(LIMITS.heavyAtoms)).ok).toBe(true);
    expect(errorOf("C(".repeat(LIMITS.branchDepth + 1) + "C" + ")".repeat(LIMITS.branchDepth + 1))).toContain("nested more than");
    expect(errorOf("[H]".repeat(LIMITS.atoms + 1))).toContain(`more than ${LIMITS.atoms} atoms`);
    const hostile = [
      "<script>alert(1)</script>", "C\u0000C", "‮CC", "C".padEnd(499, "("), "[" + "C".repeat(30) + "]", "%%%", "1", "(((((",
      "c".repeat(100), "c1".repeat(50), "C1CCCCC1".repeat(12), "[__proto__]", "[constructor]", "C\uD800", "😀", "[999999999C]",
      "[C+99]", "[CH999]", "C%99CCC%99", "C1C2C3C4C5C6C7C8C9C%10C%11C%12C%13", ">>", "C>>", ">>C", "..", "C..C", "C(=O)(=O)(=O)(=O)=O",
    ];
    for (const smiles of hostile) {
      const read = readSmiles(smiles);
      if (!read.ok) expect(read.error.length, smiles).toBeLessThan(300);
    }
  });

  it("does bounded work on the costliest molecules the limits allow", () => {
    // An aromatic chain with no Kekulé form, and a branchy one, each at the limit.
    const costly = ["c".repeat(LIMITS.heavyAtoms - 1) + "c", "c1" + "c".repeat(97) + "c1", "C(C(C(C(C(C(C(C(C(C(C(C(C(C(C(C)C)C)C)C)C)C)C)C)C)C)C)C)C)C)C".slice(0, 400), "C1CCCCC1".repeat(12).slice(0, 96 * 2)];
    for (const smiles of costly) {
      const started = performance.now();
      const result = renderFigure({ type: "molecule", smiles });
      expect(performance.now() - started, smiles).toBeLessThan(1500);
      expect(typeof result.ok).toBe("boolean");
    }
  });
});

describe("the layout", () => {
  it("makes every bond one length, and keeps atoms that are not bonded apart", () => {
    for (const [name, smiles] of Object.entries(MOLECULES)) {
      const mol = molecule(smiles);
      const { at } = layOut(mol);
      for (const bond of mol.bonds) {
        const d = Math.hypot(at[bond.a]!.x - at[bond.b]!.x, at[bond.a]!.y - at[bond.b]!.y);
        // A bridge across a bicyclic ring is the one bond that may be longer.
        if (name !== "norbornane") expect(d, `${name}: bond ${bond.a}-${bond.b}`).toBeCloseTo(1, 1);
      }
      for (let i = 0; i < at.length; i++) {
        for (let j = i + 1; j < at.length; j++) {
          if (mol.bonds.some((bond) => (bond.a === i && bond.b === j) || (bond.a === j && bond.b === i))) continue;
          const d = Math.hypot(at[i]!.x - at[j]!.x, at[i]!.y - at[j]!.y);
          expect(d, `${name}: atoms ${i} and ${j}`).toBeGreaterThan(0.5);
        }
      }
    }
  });

  it("draws a ring as a regular polygon, and a chain as a zigzag at 120°", () => {
    const { at } = layOut(molecule("C1CCCCC1"));
    const centre = { x: at.reduce((s, p) => s + p.x, 0) / 6, y: at.reduce((s, p) => s + p.y, 0) / 6 };
    for (const p of at) expect(Math.hypot(p.x - centre.x, p.y - centre.y)).toBeCloseTo(1, 5);
    const chain = layOut(molecule("CCCCCC")).at;
    for (let k = 1; k + 1 < chain.length; k++) {
      const a = Math.atan2(chain[k - 1]!.y - chain[k]!.y, chain[k - 1]!.x - chain[k]!.x);
      const b = Math.atan2(chain[k + 1]!.y - chain[k]!.y, chain[k + 1]!.x - chain[k]!.x);
      let angle = Math.abs(a - b) * (180 / Math.PI);
      if (angle > 180) angle = 360 - angle;
      expect(angle).toBeCloseTo(120, 5);
    }
    // Left to right, in the order the SMILES writes it.
    expect(chain[chain.length - 1]!.x).toBeGreaterThan(chain[0]!.x);
  });

  it("sets pieces in a row, and a reaction's two sides either side of its arrow", () => {
    const layout = layOut(molecule("CC(=O)O.OCC>>CC(=O)OCC.O"));
    expect(layout.plus).toHaveLength(2);
    expect(layout.arrow).toBeDefined();
    const reactants = layout.at.slice(0, 7);
    const products = layout.at.slice(7);
    expect(Math.max(...reactants.map((p) => p.x))).toBeLessThan(layout.arrow!.from.x);
    expect(Math.min(...products.map((p) => p.x))).toBeGreaterThan(layout.arrow!.to.x);
  });

  it("sets two molecules joined by an interaction so the two atoms face each other", () => {
    const mol = molecule("[H]O[H].O");
    const { at } = layOut(mol, [{ from: 2, to: 3 }]);
    const d = Math.hypot(at[2]!.x - at[3]!.x, at[2]!.y - at[3]!.y);
    expect(d).toBeCloseTo(2, 5);
    // O–H···O in a line.
    const oh = Math.atan2(at[2]!.y - at[1]!.y, at[2]!.x - at[1]!.x);
    const ho = Math.atan2(at[3]!.y - at[2]!.y, at[3]!.x - at[2]!.x);
    expect(Math.cos(oh - ho)).toBeCloseTo(1, 5);
  });
});

describe("a molecule figure", () => {
  it("writes heteroatoms with their hydrogens, leaves carbons as corners, and writes a charge", () => {
    expect(textsOf(drawn({ type: "molecule", smiles: "CCO" }).svg)).toEqual(["O", "H"]);
    expect(textsOf(drawn({ type: "molecule", smiles: "CN" }).svg)).toEqual(["N", "H", "2"]);
    expect(textsOf(drawn({ type: "molecule", smiles: "CC(=O)[O-]" }).svg)).toEqual(["O", "O", "−"]);
    expect(textsOf(drawn({ type: "molecule", smiles: "O" }).svg)).toEqual(["O", "H", "2"]);
    expect(textsOf(drawn({ type: "molecule", smiles: "C" }).svg)).toEqual(["C", "H", "4"]);
    // A ring's double bonds: three inner lines, so nine strokes in all.
    const benzene = drawn({ type: "molecule", smiles: "c1ccccc1" }).svg;
    expect(benzene.match(/M[-\d.]+ [-\d.]+L/g)).toHaveLength(9);
  });

  it("draws the help's example, and every example molecule, with nothing to fix", () => {
    const inline = /`("smiles":"[^`]*")`/.exec(FIGURES_HELP)![1]!;
    const result = drawn(`{"type":"molecule",${inline}}`);
    expect(result.warnings).toEqual([]);
    expect(result.notes).toEqual([]);
    for (const [name, smiles] of Object.entries(MOLECULES)) {
      const one = drawn({ type: "molecule", title: name, smiles });
      expect(one.mustFix, name).toEqual([]);
      expect(one.warnings, name).toEqual([]);
    }
  });

  it("marks atoms by number, and draws interactions dashed with their labels", () => {
    const result = drawn({ type: "molecule", smiles: "[H]O[H].O", atoms: [{ at: 1, label: "Donor", color: "teal" }], interactions: [{ from: 2, to: 3, label: "H-bond" }] });
    expect(result.svg).toContain("stroke-dasharray");
    expect(result.svg).toContain("<circle");
    expect(textsOf(result.svg)).toEqual(expect.arrayContaining(["Donor", "H-bond"]));
    expect(result.warnings).toEqual([]);
  });

  it("writes a reaction's conditions over its arrow, and says conditions on no reaction are ignored", () => {
    const result = drawn({ type: "molecule", smiles: "C=C.[H][H]>>CC", conditions: "Ni, heat" });
    expect(textsOf(result.svg)).toEqual(expect.arrayContaining(["+", "Ni, heat"]));
    expect(drawn({ type: "molecule", smiles: "CC", conditions: "heat" }).warnings.join(" ")).toContain("conditions: go over a reaction's arrow");
  });

  it("refuses a SMILES it cannot read, with the reader's reason, and one that is missing", () => {
    const refused = renderFigure({ type: "molecule", smiles: "C1CC" });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.errors[0]).toBe("smiles: ring 1, opened at character 2, is never closed");
    for (const smiles of [undefined, "", "   ", 5, null, ["CCO"], { s: "CCO" }]) {
      const result = renderFigure({ type: "molecule", smiles });
      expect(result.ok, String(smiles)).toBe(false);
      if (!result.ok) expect(result.errors[0]).toContain("smiles: is needed");
    }
    expect(renderFigure({ type: "molecule", smiles: "C".repeat(5000) }).ok).toBe(false);
  });

  it("reads a SMILES with a name after it, and a spec with no type but a SMILES, each with a warning", () => {
    expect(drawn({ type: "molecule", smiles: "CCO ethanol" }).warnings.join(" ")).toContain("after the first space is not SMILES");
    expect(drawn({ smiles: "CCO" }).warnings.join(" ")).toContain('read as "molecule"');
    expect(normalise({ type: "skeletal", smiles: " CCO " })).toMatchObject({ ok: true, spec: { version: 1, type: "molecule", smiles: "CCO" } });
  });

  it("leaves out marks and interactions that name no atom, and says so", () => {
    const odd = [-1, 3, 1.5, "1", "__proto__", "constructor", null, true, [1], { at: 1 }, 1e308, Number.NaN];
    for (const at of odd) {
      const result = drawn({ type: "molecule", smiles: "CCO", atoms: [{ at, label: "x" }], interactions: [{ from: at, to: 0 }] });
      const kept = at === "1";
      expect(result.mustFix.some((note) => note.startsWith("atoms[0]")), String(at)).toBe(!kept);
    }
    const self = drawn({ type: "molecule", smiles: "CCO", interactions: [{ from: 1, to: 1 }] });
    expect(self.mustFix.join(" ")).toContain("joins an atom to itself");
    const bare = drawn({ type: "molecule", smiles: "CCO", atoms: [{ at: 1 }] });
    expect(bare.mustFix.join(" ")).toContain('neither a "label" nor a "color"');
    const twice = drawn({ type: "molecule", smiles: "CCO", atoms: [{ at: 1, label: "a" }, { at: 1, label: "b" }] });
    expect(twice.mustFix.join(" ")).toContain("marks atom 1 again");
    expect(renderFigure({ type: "molecule", smiles: "CCO", atoms: Array.from({ length: LIMITS.marks + 1 }, () => ({ at: 0, label: "x" })) }).ok).toBe(false);
  });

  it("keeps markup in labels as text, and steps out of a molecule", () => {
    const result = drawn({ type: "molecule", smiles: "CCO", title: "<b>&</b>", atoms: [{ at: 2, label: '<script>"x"</script>' }], steps: [{ caption: "a" }] });
    expect(result.svg).not.toContain("<script>");
    expect(result.svg).not.toContain("<b>");
    expect(result.warnings.join(" ")).toContain('unknown key "steps"');
    expect(result.timeline).toBeUndefined();
  });

  it("says when the chemistry is wrong, and draws it all the same", () => {
    const result = drawn({ type: "molecule", smiles: "C(C)(C)(C)(C)C" });
    expect(result.mustFix.join(" ")).toContain("has 5 bonds");
  });

  it("draws in the dark theme, and fits a long chain to a narrow width", () => {
    const dark = renderFigure({ type: "molecule", smiles: MOLECULES.caffeine }, { theme: "dark" });
    expect(dark.ok).toBe(true);
    const narrow = renderFigure({ type: "molecule", smiles: MOLECULES.palmitic }, { maxWidth: 480 });
    expect(narrow.ok && narrow.width <= 560).toBe(true);
  });
});
