# Figures

Write FigureScript. First line: type and optional "title". One field per line (field value) or row (row values key=value). Quote text with spaces or
punctuation. Use JSON for arrays and objects. All types take subtitle and caption
on separate lines. Short plain labels (680 px wide). Unique ids. Angles anticlockwise in degrees.

## `figurescript` basics

```figurescript
flow "Order"
node a "Place order" kind=start
node b Pay
edge a b
caption "Checkout flow"
```

A field like caption takes one value. Repeat rows like node to add items. Refer to items by id.
<!-- more -->
Send the lines as a single string in draw.spec. Use real newlines, or escape them as `\n` in a JSON call.
Leave off Markdown fences. The header sets the type. Start a new line for each field or row.
Use double quotes for literal text like "true" and "2025". Write numbers, true and false directly.
Use no spaces around =. Inside arrays and objects quote keys and text, e.g. `step "Pay" focus=["b"]`.
Add that line after the example to highlight Pay. For a syntax error, check the reported line first.
Request the figure type for its rows, steps for playback or motion for animation.

For a library-backed figure, write `use name` then only changes, one per line. The bundled MCP server
provides engine, pegs, spring, pendulum, heart, water, earth and glucose. Example: `use engine` then
`motion.period 3` on the next line. Change the title with `title "My title"`. Paths use existing fields,
zero-based indices and original JSON units. Each call starts fresh from the template.

## Diagrams: `architecture`, `state`, `flow`

```figurescript
architecture "API cache"
node web Browser kind=client
node api API kind=service group=vpc
node db Postgres kind=database group=vpc
group vpc VPC
edge web api HTTPS
edge api db kind=async
```

- `node id label` with kind, note, group. `group id label` with parent.
- Architecture `kind`: user, client, mobile, cdn, loadbalancer, gateway, service, api, function, worker, queue, cache,
  database, storage, search, auth, external, monitor, mail, scheduler, model, file.
- Flow `kind`: start, end, decision, io.
- State: an edge from `*` marks the start, one to `*` an end.
- `edge from to` then optional label, kind (async, data), arrows (both, none). May name a group.
- Leave `direction` (right, down) out unless needed.
<!-- more -->
```figurescript
flow
node a Start kind=start
node b Finish kind=end
edge a b
```

```figurescript
state
node a Ready
node b Running
edge * a
edge a b Start
```

## `sequence`

```figurescript
sequence
participant u User kind=user
participant api API
message u api "POST /login"
message note=Checks over=["api"]
message api u "200 OK" kind=reply
```

Message `kind`: `sync`, `reply`, `async`. `note` adds small text.
Keep names and messages short.

## Charts: `bar`, `line`, `area`, `scatter`, `pie`, `donut`, `histogram`, `plot`

All take `source`, `xLabel`, `yLabel`, `unit` (`"%"`). At most 6 series.

```figurescript
bar
x ["Q1","Q2"]
series "2024" [120,150]
series "2025" [140,180]
```

- `bar`, `line`, `area`: `x` (names or numbers) and `series label [values]`. `null` leaves a gap.
- `scatter`: `series label points=[[0,2],[1,3]]`. `trend true` fits a line.
- `pie`, `donut`: `slice label value`.
- `histogram`: `values [1,2,3]`, `bins 3`.
- `plot`: `function label "sin(x)"`, `domain [-6,6]`, `range`. Use `x`, `pi`,
  `e`, `+ - * / ^`, sin, cos, tan, exp, ln, log, sqrt, abs.
<!-- more -->
```figurescript
line
x ["Jan","Feb","Mar"]
series Sales [6,9,8]
```

```figurescript
area
x [1,2,3]
series Demand [5,6,8]
```

```figurescript
scatter
series Speed points=[[1,3],[2,4],[3,8]]
trend true
```

```figurescript
pie
slice Yes 3
slice No 2
```

```figurescript
donut
slice Used 2
slice Free 5
```

```figurescript
histogram
values [1,2,2,3,4,4,4,5]
bins 4
```

```figurescript
plot
function Wave "sin(x)"
domain [-6,6]
```

## Illustrations: `illustration`

A thing's parts and roughly where, in a 0–100 box: x right, y grows downward. Anything underground goes below its
ground line. Later parts cover earlier ones.
Use whole numbers. For finer detail put `grid 1000` or `grid 10000` before rows and scale all shape and arrow
coordinates and sizes to that grid. Angles, counts and motion keep their units.

```figurescript
illustration
grid 1000
rect air [0,0,1000,300]
band rock [[[0,280],[500,300],[1000,270]],[[0,700],[1000,700]]] cut=true label=Rock
ellipse magma [500,600,240,70] label=Magma
ellipse vapour [0,0,24,16] turn=20 repeat={"along":[[500,240],[470,140],[520,40]],"count":4}
arrow [[300,340],[340,500],[440,560]] color=["blue","red"] label="Water sinks"
```

**Part:** shape material geometry then options: `id`, `label`, `note`, `in` (id it is clipped inside),
`fuse` (id it joins as one body), `cut=true` (a sectioned face), `repeat`.

- `blob` [[x,y],…] smooth outline, `poly` straight-edged
- `path` "M… C… Z" (M L H V C Q Z)
- `ellipse` [cx,cy,rx,ry] with turn, `rect` [x,y,w,h] with r (radius)
- `capsule` [x1,y1,x2,y2] with width, `ring` [cx,cy,outer,inner]
- `sector` [cx,cy,r,fromDeg,toDeg] with inner
- `band` [topPoints,bottomPoints]
- `tube` [[x,y],…] with width (or [start,end] to taper)
- `link` [a,b] with width: a rod that follows both ends. An end: "id", "id.left" (right, top,
  bottom) or [x,y]. `coils=4` makes a spring.

A shape's array holds numbers only. Put options beside it: `ellipse water [40,30,6,3] turn=30`.

`repeat={"along":[[0,0],[10,10]],"count":3}` copies along a path, `repeat={"in":"id","count":3}` scatters.
Draw the repeated shape around [0,0].

Materials: rock, bedrock, soil, humus, sand, clay, magma, lava, fire, water, ice, air, cloud, ash, metal, steel, glass,
wood, leaf, stem, tissue, muscle, bone, fat, membrane, fluid, vapour, lime, sky, brown, and every colour.

**Flow:** `arrow [[x,y],…]` with color (name or [from,to]), label, note: a bold arrow, at least 15 units
long, kept off labelled parts. Colours: red, orange, yellow, green, teal, cyan, blue,
indigo, purple, pink, grey, dark, white.

**Panels:** `panels [{"title":"A","parts":[…]},…]` draws stages. Shared parts appear in each.

Label what matters (6–12). Maps are not a strength: use blobs, a flow.
<!-- more -->

- `tile 10 6 10 13 ellipse metal [5,10,2] id=p0` draws 10 columns and 6 rows. Use columns, rows, dx, dy,
  then a rect, ring, sector or ellipse. Use integer origins and spacing, at most 80 parts total. An optional
  id must end with a number that increments across each row. No nested repeat or anchor.
- `tree wood [x,y]` with `angle`, `length`, `depth` (1–5), `spread`, `width`: a branching tree.

## 3D: `solid`

x comes toward the viewer, y runs right, z is up; the front view looks along x.

```figurescript
solid
solid cylinder=[2,4] id=c ghost=true
solid cone=[2,4] in=c label=Cone
```

- `box` [w,d,h] (w along x), `sphere`, `hemisphere` r, `cylinder`, `cone` [r,h], `frustum` [r1,r2,h], `prism`,
  `pyramid` [sides,edge,h], `wedge` [run,rise,depth], `plane` [w,d] or corners, `revolve` [[r,z],…], `extrude`
  [[x,y],…] + `height` (up z; `axis=x` stands the outline up, facing front).
- Place by `at` [x,y,z] or `on`, `beside`, `in` an id. A rod: `solid cylinder=0.1 from=c to=h1`. Also
  `material`, `ghost`, `label`, `note`.
- `vector from=c dir=up length=2 color=red` (dir: [x,y,z], up, down, normal, uphill), `lines` {from, to, dashed},
  `points` {at}, `angles` {at, from, to}, `dims` {of, measure: r|d|h|w} or {from, to}: each with `label`, `id`.
- `axes`, `hidden` (dash far edges), `net`: true; `views three`. Leave `view` out.
<!-- more -->

- A point: [x,y,z], `"id"`, or `"id.+-+"` (corner by sign of x, y, z; 0 = middle).
- A sphere is its outermost layer; `cut` (octant, quarter, half) shows `layers` [{r, material, label}] inside.

## `molecule`

```figurescript
molecule "Ethanol"
smiles CCO
view 3d
```

Omit view for skeletal. Quote complex SMILES. A dot separates molecules.
`A>>B` is a reaction, `conditions` over its arrow. Atoms count from 0 (H only as `[H]`):
`atom 2 Oxygen color=red`, `interactions` [{from,to,label}].

## Steps (any type)

```figurescript
architecture
node api API
node cache Cache kind=cache
edge api cache
step "Cache lookup" run=["api>cache"]
step "Cache hit" focus=["cache"]
```

Except for molecules. A step names ids: `show` (hidden till then), `hide`, `focus` (the rest dims), `run` (travels an edge,
message, flow or vector). An edge is `"from>to"`, a message its `id` or its number (notes not counted), a series its label. Parts and solids also
`move={"id":[dx,dy]}` (from where drawn; a solid [dx,dy,dz]), `turn={"id":degrees}`, `grow={"id":factor}`;
parts `set={"id":"material"}`; in 3D `view=top` turns the camera.
A `link` follows ends given by id, a part `in` another moves with it; move or turn the rest too. Down is
+dy.
<!-- more -->

`animate true` alone reveals a figure in order.

## Motion (illustration)

Loops instead of steps. Each period (s), t runs 0 to 1. Give each moving part an id.
`motion` takes one JSON object. Per part: move [dx,dy], turn, grow (number or formula of t), about.

```figurescript
illustration
rect steel [20,45,60,10] id=beam
motion {"period":2,"parts":{"beam":{"turn":"25*cos(2*pi*t)"}},"phases":[{"to":0.5,"caption":"Out"},{"to":1}]}
```

<!-- more -->

- Formulas: numbers, `t`, `pi`, `+ - * / ^`, brackets; sin, cos, tan, sqrt, abs, exp, ln, min, max,
  clamp(v,lo,hi), mod(a,b), step(v) (1 from 0 up, else 0). `sin(2*pi*t)` is one swing a cycle; `-360*t` one
  turn clockwise. `move` is from where drawn, down is +dy; `turn` is anticlockwise.
- Bring every part back to where it began at t=1, or the loop jumps; `"loop": false` plays once.
- `about`: an id, `"id.top"` (left, right, bottom) or [x,y]: what it turns about (its middle by default).
- `show`: [[from,to],…] seen only then (a spark); `set`: [[t,"material"],…] its material from t on.
- A flow takes only `show`; a `link` follows its ends; a part `in` or fused to another moves with it.
- Linkages: `"slide":[dx,dy]` moves a part along that line, `"swing":"id"` (or [x,y]) turns it about that point,
  just so a `link` fastened to it keeps its drawn length as its other end moves: a piston
  `{"crank":{"turn":"-360*t"},"piston":{"slide":[0,1]}}` with `{"link":["piston","pin"]}`, pin fused to crank.
- `phases`: [{"to":t,"caption":…}], stages Next and Back step through, each still at its middle. `still`: the t
  a picture shows (0).
- Physics, when forces make the motion (a bounce, a collision, a damped spring, a wide swing, drag): `"mass"` (kg)
  and `"velocity"` [vx,vy] (m/s, down +vy) on a part; `"fixed":true` on a floor or wall (each its own part);
  `bounce` 0–1, `friction`, `drag`; a `link` from a body is a rod, with `"stiffness"` (N/m) and `damping` a spring.
  A ball (round `ellipse`) rolls and spins with friction: `fuse` a bar to it to show it; a fixed convex `poly` is a
  ramp; a box slides, never turns. On `motion`: `gravity` (9.81), `scale` (figure units a metre, 10: set it so sizes look real, a 7 cm ball drawn 7 across is 100, or it falls in slow motion). Plays once. A formula is enough when the
  motion has one (a small swing, a wave).
