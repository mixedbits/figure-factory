# Kinds from add-ons

The core draws its own kinds of figure. A package can add another, and a host hands it to an engine:

```js
import { createFigures } from "figurefactory";
import { chess } from "figurefactory-chess";

const figures = createFigures({ kinds: [chess] });
figures.renderFigure(spec);
```

`createFigures({ kinds, library })` answers with `renderFigure`, `normalise`, `formatSpec`, `checkSpec`, `parseSpec`,
`schema`, `helpFor` and `helpKinds`. They do what the core's own do, and know the added kinds too. `library` takes the
named figures of `createFigureLibrary`, and one can be of an added kind. Nothing is registered globally: `renderFigure`
on its own, and any other engine, stay as they were.

To show a figure, give `mount` the result, or the spec with the engine that draws it:

```js
mount(element, spec, { figures });
```

## Writing one

An add-on is one object, a `FigureKind`, written against `figurefactory/kind`. That entry point is the only part of the
engine it uses. [`scripts/beads-kind.ts`](../scripts/beads-kind.ts) is a whole one, used by the tests.

| Field | What it gives |
| --- | --- |
| `type`, `aliases` | The word a spec starts with, and other words read as it in JSON |
| `rows` | Its FigureScript rows: a word, the list it adds to, the fields that need no name. They are its own, so a word can mean something else in another kind |
| `properties`, `required`, `definitions` | The JSON Schema of its keys |
| `help` | Its section of the help, from a `##` heading |
| `read(bag, out)` | Reads the spec into its own plain data, with a `title`, `subtitle` and `caption` (`titlesOf`). It reads through an `Entry`, says what is wrong to `out`, and sets `out.spec` to the entry's `canon` |
| `steps(data)` | What each step shows, hides, focuses and moves, by key |
| `draw(data, setting)` | One SVG, begun by `openFigure`, with `mark(key, svg)` round what a step names |

Every id in the SVG starts with `setting.id`. Text goes through `esc` or `textAt`, and numbers through `n`. A step's
`move` is in units of the add-on's own; the drawing says how many pixels one is (`unit`).
It can also say where its things are, by name (`places`), which the result then carries for a host to use.

Its package names `figurefactory` as a peer dependency, so that a host has one copy of it. With two, the add-on marks
its pieces for the other copy; a figure with steps is then refused, saying so.

A step can have `beats`, played one after another: each moves things, and hides and shows others as they arrive. A key
is lower-case letters and digits. A figure has at most 40 steps.

## What it is held to

An add-on is code the host chose to install, and is trusted as any package is: the engine can't stop one that never
returns. What it gives is checked:

- `createFigures` throws if it takes a name or an alias another kind has, or if its rows and keys don't agree.
- Its drawing may have only the elements and attributes in `WRITTEN_SVG`, well formed, that refer to nothing outside the
  figure, nested at most 15 deep. The most is 3 MB, as for every figure.
- If it throws, or breaks one of these, the figure is refused with an error that names the kind. There is no broken
  picture, and what it threw is not repeated, since that could hold anything.

A spec of a known add-on's kind that isn't there (`chess`) is refused with the name of its package.
