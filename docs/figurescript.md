# FigureScript

FigureScript is a drawing language for LLMs designed to use fewer tokens. Each row describes one item.
FigureFactory handles layout, styling and labels. The same source can produce an SVG, a picture in chat
or an interactive figure in a browser.

[Syntax](#syntax) · [Examples](#examples) · [Compact drawings](#compact-drawings) · [JavaScript](#javascript) · [MCP](#mcp) · [Troubleshooting](#troubleshooting)

## Your first figure

Copy these lines into the `spec` argument of the MCP server’s `draw` tool or pass the string to
[`renderFigure`](#javascript).

```figurescript
flow "Password reset"
node start "Reset requested" kind=start
node known "Email on file?" kind=decision
node send "Send reset link"
node stop Stop kind=end
edge start known
edge known send yes
edge known stop no
```

![Password reset flow with yes and no branches](example.svg)

The first line chooses a flowchart and names it. In `node known "Email on file?" kind=decision`,
`known` is the id other rows use, the quoted text is what readers see, and `kind=decision` gives the
node its shape. Try changing the question. The edges still work because they refer to `known`.

## Syntax

| What to write | Example | What it does |
| --- | --- | --- |
| Type and optional title | `architecture "API cache"` | Starts a figure |
| Field and value | `direction right` | Sets a property of the whole figure |
| Row with positional values | `edge web api GET` | Adds an edge with a label |
| Option on a row | `node api API kind=service` | Sets a property of one item |
| Array or object | `step "Read" run=["web>api"]` | Refers to the edge in a playback step |

- Use one line per field or row. Repeat rows to add items. Set each field once.
- Put positional values first, then `key=value` options with no spaces around `=`.
- Use double quotes for text containing spaces or punctuation, or to keep values like `"2025"` and
  `"true"` as text. Use JSON escapes inside strings.
- Write arrays and objects as JSON on one line. For example, `x ["Jan","Feb"]` supplies two axis labels.
- Choose short, unique ids using letters, digits, underscores and hyphens. Reuse the exact id in references.

### Whole-number coordinates

Use integers from 0 to 100 for ordinary drawings. For smaller details, put `grid 1000` or `grid 10000`
before the first row. In this example the blue circle is centred at 58.84% of the width.

```figurescript
illustration "Position on a scale"
grid 10000
rect steel [1000,4900,8000,200]
ellipse blue [5884,5000,420]
```

FigureFactory converts drawing coordinates and sizes back to standard units before rendering. Keep angles,
repeat counts and motion settings in their usual units. See the [grid rules](../SPEC.md#whole-number-illustration-rows).

### Choosing a figure type

| Goal | First word | Common rows or fields |
| --- | --- | --- |
| Map a system, state machine or process | `architecture`, `state`, `flow` | `node`, `group`, `edge` |
| Trace calls over time | `sequence` | `participant`, `message` |
| Compare values or show trends | `bar`, `line`, `area`, `scatter` | `x`, `series` |
| Show shares of a whole | `pie`, `donut` | `slice` |
| Show a distribution or function | `histogram`, `plot` | `values`, `bins` or `function`, `domain` |
| Draw parts, arrows or moving objects | `illustration` | `rect`, `ellipse`, `arrow`, `motion` |
| Explore a 3D shape | `solid` | `solid`, `vector` |
| Show a chemical structure | `molecule` | `smiles`, `atom`, `view` |

The [reference](../SPEC.md#figurescript) lists positional fields in order. The [drawing help](../HELP.md)
covers shape coordinates, materials, chart options and motion.

## Examples

| Demo | What to try |
| --- | --- |
| [API cache](#walk-through-a-cache-hit) | Follow a request and its response |
| [Daily requests](#plot-two-series) | Switch between lines and bars |
| [Seesaw](#balance-a-seesaw) | Lift either weight and drop it closer to the pivot |
| [Rocking beam](#animate-a-beam) | Change the period of a continuous motion |
| [Ethanol](#rotate-a-molecule) | Drag to inspect the 3D structure |

### Walk through a cache hit

```figurescript
architecture "A cache hit"
direction right
node web Browser kind=client
node api API kind=service
node cache Redis kind=cache
edge web api "HTTP GET"
edge api cache GET
edge cache api
edge api web
step "Request the product" run=["web>api","api>cache"]
step "Return the cached value" run=["cache>api","api>web"]
```

Each `run` entry names an edge as `from>to`. Mount the result to play the steps. For a still of
the first step, pass `{ step: 1 }` as the second argument to `renderFigure`.

### Plot two series

```figurescript
line "Daily requests"
x ["Mon","Tue","Wed","Thu"]
series Web [120,160,155,195]
series Mobile [80,110,130,150]
```

Each value corresponds to an entry in `x`. Change the first word to `bar` to compare the same values
as bars.

### Balance a seesaw

```figurescript
illustration "Balance and torque"
rect air [0,0,100,76]
rect sand [0,68,100,8]
poly steel [[39,68],[50,47],[61,68]]
rect dark [36,66,28,3] r=1
rect blue [4,45,92,4] r=1 id=beam
ellipse dark [50,47,2.6]
ellipse metal [50,47,1.25]
rect teal [13,33,14,12] r=2 id=mint
rect orange [73,33,14,12] r=2 id=amber
step "Equal weights balance at equal distances from the pivot." run=["mint","amber","beam"]
```

FigureScript draws the pivot, beam and weights. Rendering the script alone gives you the starting scene.
The gallery adds drag controls and rotation in JavaScript. It tracks the position of each weight
(`mint` and `amber`) relative to the pivot at `[50,47]`. With equal weights on opposite sides, the weight
farther from the pivot tips its end of the `beam` down.

In **Balance a seesaw**, drag either weight toward the pivot and release it. The opposite side tips down.
Move the other weight the same distance from the pivot to restore balance. With a keyboard, focus a weight,
press Space to lift it, move it with the left and right arrows, then press Space to drop it.

### Animate a beam

```figurescript
illustration "Rocking beam"
poly steel [[40,70],[50,50],[60,70]]
rect wood [20,47,60,6] id=beam
motion 2
drive beam turn="20*sin(2*pi*t)"
phase 0.5 "First swing"
phase 1 "Return swing"
```

The canvas runs from 0 to 100 with y increasing downward. The rectangle starts at `[20,47]` and
measures 60 by 6. The formula turns it up to 20 degrees in each direction. The variable `t` runs
from 0 to 1 over the two-second period. Use `motion` for continuous movement and `step` for a sequence
the reader advances.

Each `drive` targets a part by its `id`. For example, `drive crank turn=-720*t` turns a crank
twice per period. In physics scenes, `fixed floor wall` anchors both named parts.
Each `phase` gives an end time and an optional caption. Add `from=0.2` to set a start time
explicitly. See [motion rows](../SPEC.md#motion-rows) for the full syntax.

### Rotate a molecule

```figurescript
molecule "Ethanol"
smiles CCO
atom 2 Oxygen color=red
view 3d
```

Mount the figure to rotate it by dragging. Omit `view 3d` for a skeletal formula.

## Compact drawings

### Repeat a shape

Use `tile` to draw regularly spaced shapes. This standalone script draws 60 individually addressable pegs.

```figurescript
illustration
tile 10 6 10 13 ellipse metal [5,10,2] id=p0
```

The first two numbers give the column and row counts. The next two give horizontal and vertical spacing.
The first centre is at (5, 10). The last centre is at (95, 75). The ids run from `p0` to `p59` in row
order, so a step can focus on a single peg. Use a regular row for a part that differs from the others.

The writer detects matching rectangles, ellipses, rings and sectors automatically. The example above
uses 24 tokens compared with 782 for 60 separate ellipse rows with the same ids, measured with
`o200k_base`. The savings depend on repetition. A chart full of distinct measurements still needs its data.

### Reuse a figure

If an app draws variants of the same figure, register the base once. Give the model the names and fields
it can change. The model can then return just the changes for a new drawing.

```js
import { createFigureLibrary } from "figurefactory";

const figures = createFigureLibrary({
  pegs: `illustration
tile 10 6 10 13 ellipse metal [5,10,2] id=p0`
});

const edit = `use pegs
parts.12.material red`;
const picture = figures.renderFigure(edit);
const portable = figures.formatSpec(edit, "full");
const expanded = figures.formatSpec(edit, "json");
```

This changes only the thirteenth peg. Each call starts from the registered figure. Paths follow the
expanded JSON, with zero-based indices. Use the original 0–100 coordinates for edits to illustration
geometry, even if the base uses a finer grid. Check the expanded JSON to find valid fields.

`figures.formatSpec(input)` compares the standalone script with changes against registered figures of
the same type and returns the shortest in characters. Use `"full"` for a portable script that works in
another host without the library. A `use` call needs the same template on the receiving side. Count the
cost of sending the base if the recipient does not already have it.

The [MCP server](../packages/mcp/README.md#reusable-figures) includes eight templates. Call
`figure_help` with `{"kind":"figurescript"}` to discover them.

### Fix a drawing by its lines

To have a model correct a figure it wrote, show it the script with `numberLines` and add `EDIT_HELP` to its
instructions. It answers with only the lines that change, and `editLines` puts them in.

```js
import { editLines, numberLines, renderFigure } from "figurefactory";

numberLines(script);
// 1: flow "Order"
// 2: node a Start
// 3: node b Pay
// 4: edge a b
const fixed = editLines(script, `3: node b "Pay now"
3+: node c Ship
4+: edge b c`);
if (fixed.ok) renderFigure(fixed.text);
```

`3:` alone removes line 3. Numbers count from the script as given. An edit that names a line there isn't, or the same
line twice, is refused whole with a reason.

Lines are counted as the reader counts them, without blank lines or a fence around the script.

`LAID_OUT_KINDS` lists the kinds the engine lays out itself. A host that has a model look at its drawings can pass over
those that come back without notes. What they say can still be wrong, and one series can cover an identical one. `helpForKinds(["flow", "bar"])` gives the help for only the kinds a subject needs.

### Play a chess game

With the add-on [`figurefactory-chess`](../packages/chess/README.md), a board is set up and played from the moves alone.

```figurescript
chess "The Ruy Lopez"
moves "e4 e5 Nf3 Nc6"
step "The bishop attacks the knight that guards e5" moves=Bb5 arrow="b5>c6 c6>e5"
```

Every place is the name of a square. Each move is a step, or several are in a long game, and a move that can't be played is a must-fix that says what
that piece could play. Over MCP, start the server with `--add-on chess`.

## JavaScript

[Install FigureFactory](../README.md#install), then add a target for each figure in your page.

```html
<div data-figurefactory="ethanol"></div>
```

Run this module in a bundled app after the targets exist. To use another example, replace the
multiline string with its FigureScript.

```js
import { renderFigure } from "figurefactory";
import { mount } from "figurefactory/mount";

const source = `molecule "Ethanol"
smiles CCO
atom 2 Oxygen color=red
view 3d`;

document.querySelectorAll('[data-figurefactory="ethanol"]').forEach((element, index) => {
  const result = renderFigure(source, { id: "ethanol-" + index });
  if (!result.ok) return console.warn(result.errors);
  if (result.mustFix.length) return console.warn(result.mustFix);
  mount(element, result);
});
```

### Inspect the JSON

`formatSpec` accepts FigureScript, JSON text or a parsed object. It returns FigureScript by default.
Pass `"json"` to inspect the expanded, validated data. This example uses `source` from above.

```js
import { formatSpec } from "figurefactory";

const expanded = formatSpec(source, "json");
if (expanded.ok) {
  console.log(expanded.text);
  const compact = formatSpec(expanded.text);
  if (compact.ok) console.log(compact.text);
} else {
  console.warn(expanded.errors);
}
```

Formatting can change whitespace, quoting and field order. Check `warnings` for anything the
reader repaired or ignored.

## MCP

[Connect the MCP server](../packages/mcp/README.md#setup). The server teaches the language on demand.
Use these tool arguments to go from a syntax question to a drawing.

| Tool | Arguments | Result |
| --- | --- | --- |
| `figure_help` | `{"kind":"figurescript"}` | Grammar and a first example |
| `figure_help` | `{"kind":"architecture","subject":"computing"}` | Diagram syntax and subject guidance |
| `draw` | `{"spec":"architecture\nnode api API kind=service\nnode c Cache kind=cache\nedge api c GET"}` | A picture and rendering notes |

The JSON wrapper carries the tool arguments. Inside `spec`, send the lines as a single string without
Markdown fences. Request `steps` or `motion` as the help kind for playback details.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| A syntax error names a line | Close quotes and brackets on that line. Quote multiword labels. |
| An option is ignored | Use `direction right` for a figure field and `kind=cache` on a node row. |
| A step misses an edge | Match both ids and the direction in `run=["api>cache"]`. |
| The picture is static | Use `mount` in a browser for playback and rotation. The SVG and MCP preview are stills. |

For more examples, see the [subject recipes](../RECIPES.md) and [example data](../examples).
