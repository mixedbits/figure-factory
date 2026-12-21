# Figures

Draw a figure as one JSON object with a `type`. Say **what** is in it, never fonts or sizes: a `material` for
real things, a `color` only for a meaning. Every type takes `title`, `subtitle`, `caption`. Labels: plain text, a
few words (about 680 px wide). Ids: unique letters, digits, `_`, `-`. Angles: degrees, anticlockwise.

## Diagrams: `architecture`, `state`, `flow`

```json
{"type":"architecture",
 "nodes":[{"id":"lb","label":"Load balancer","kind":"loadbalancer"},
 {"id":"api","label":"API","kind":"service","group":"vpc"},
 {"id":"db","label":"Postgres","kind":"database","group":"vpc"}],
 "groups":[{"id":"vpc","label":"VPC"}],
 "edges":[{"from":"lb","to":"api","label":"HTTPS"},{"from":"api","to":"db","kind":"async"}]}
```

- `nodes`: `id`, `label`, `note`, `kind`, `group`.
- Architecture `kind`: user, client, mobile, cdn, loadbalancer, gateway, service, api, function, worker, queue, cache,
  database, storage, search, auth, external, monitor, mail, scheduler, model, file.
- Flow `kind`: start, end, decision, io.
- State: an edge from `"*"` marks the start, one to `"*"` an end.
- `groups`: `id`, `label`, `parent`. An edge may name a group.
- `edges`: `from`, `to`, `label`, `kind` (`async`, `data`), `arrows` (`both`, `none`).
- Leave `direction` (`right`, `down`) out unless needed.

## `sequence`

```json
{"type":"sequence","participants":[{"id":"u","label":"User","kind":"user"},{"id":"api","label":"API"}],
 "messages":[{"from":"u","to":"api","label":"POST /login"},{"note":"Checks","over":["api"]},
 {"from":"api","to":"u","label":"200 OK","kind":"reply"}]}
```

Message `kind`: `sync`, `reply`, `async`; `note`: small text under the label.
Keep names and messages short.

## Charts: `bar`, `line`, `area`, `scatter`, `pie`, `donut`, `histogram`, `plot`

All take `source`, `xLabel`, `yLabel`, `unit` (`"%"`). At most 6 series.

```json
{"type":"bar","x":["Q1","Q2"],"stacked":false,
 "series":[{"label":"2024","values":[120,150]},{"label":"2025","values":[140,180]}]}
```

- `bar`, `line`, `area`: `x` (names or numbers) and `series[].values`. `null` leaves a gap.
- `scatter`: `series[].points` as `[x, y]`; `"trend": true` fits a line.
- `pie`, `donut`: `"slices":[{"label":"A","value":3}]`.
- `histogram`: `"values":[…]`, `bins`.
- `plot`: `"functions":[{"label":"sin x","expr":"sin(x)"}]`, `"domain":[-6,6]`, `"range"`. Use `x`, `pi`,
  `e`, `+ - * / ^`, sin, cos, tan, exp, ln, log, sqrt, abs.

## Illustrations: `illustration`

A thing's parts and roughly where, in a 0–100 box: x right, y grows downward. Anything underground goes below its
ground line. Later parts cover earlier ones.

```json
{"type":"illustration","parts":[
{"rect":[0,0,100,30],"material":"air"},
{"band":[[[0,28],[50,30],[100,27]],[[0,70],[100,70]]],"material":"rock","cut":true,"label":"Rock"},
{"ellipse":[50,60,24,7],"material":"magma","label":"Magma"},
{"ellipse":[0,0,2.4,1.6],"turn":20,"material":"vapour","repeat":{"along":[[50,24],[47,14],[52,4]],"count":4}}],
"flows":[{"path":[[30,34],[34,50],[44,56]],"color":["blue","red"],"label":"Water sinks"}]}
```

**Part:** one shape and a `material`; also `id`, `label`, `note`, `in` (id it is clipped inside),
`fuse` (id it joins as one body), `cut: true` (a sectioned face), `repeat`.

- `"blob": [[x,y],…]` smooth outline; `"poly"` straight-edged
- `"path": "M… C… Z"` (M L H V C Q Z)
- `"ellipse": [cx,cy,rx,ry]` with `"turn": degrees`; `"rect": [x,y,w,h]` with `"r": radius`
- `"capsule": [x1,y1,x2,y2]` with `width`; `"ring": [cx,cy,outer,inner]`
- `"sector": [cx,cy,r,fromDeg,toDeg]` with `inner`
- `"band": [topPoints, bottomPoints]`
- `"tube": [[x,y],…]` with `width` (or `[start,end]` to taper)
- `"link": [a,b]` with `width`: a rod that follows both ends. An end: `"id"`, `"id.left"` (right, top,
  bottom) or `[x,y]`. `"coils": n`: a spring.

A shape's array holds numbers only; `turn`, `r`, `width`, `inner` are keys beside it: `{"ellipse":[40,30,6,3],"turn":30}`.

`repeat`: `{"along": [[x,y],…], "count": n}` copies along a path; `{"in": id, "count": n}` scatters in a part.
Draw the repeated shape around `[0,0]`.

Materials: rock, bedrock, soil, humus, sand, clay, magma, lava, fire, water, ice, air, cloud, ash, metal, steel, glass,
wood, leaf, stem, tissue, muscle, bone, fat, membrane, fluid, vapour, lime, sky, brown, and every colour.

**Flow:** `{"path": [[x,y],…], "color": name or [from,to], "label", "note"}`: a bold arrow, at least 15 units
long, kept off labelled parts. Colours: red, orange, yellow, green, teal, cyan, blue,
indigo, purple, pink, grey, dark, white.

**Panels:** `"panels": [{"title", "note", "parts", "flows"}, …]` draws stages as (a), (b), …; the figure's
own `parts` appear in each.

Label what matters (6–12). Maps are not a strength: use blobs, a flow.
<!-- more -->

- `"tree": [x,y]` with `angle`, `length`, `depth` (1–5), `spread`, `width`: a branching tree.

## 3D: `solid`

x comes toward the viewer, y runs right, z is up; the front view looks along x.

```json
{"type":"solid","solids":[{"id":"c","cylinder":[2,4],"ghost":true},{"cone":[2,4],"in":"c","label":"Cone"}]}
```

- `box` [w,d,h] (w along x), `sphere`, `hemisphere` r, `cylinder`, `cone` [r,h], `frustum` [r1,r2,h], `prism`,
  `pyramid` [sides,edge,h], `wedge` [run,rise,depth], `plane` [w,d] or corners, `revolve` [[r,z],…], `extrude`
  [[x,y],…] + `height` (up z; `"axis":"x"` stands the outline up, facing front).
- Place by `at` [x,y,z] or `on`, `beside`, `in` an id. A rod: `{"cylinder":0.1,"from":"c","to":"h1"}`. Also
  `material`, `ghost`, `label`, `note`.
- `vectors` {from, to | dir, length, color} (dir: [x,y,z], up, down, normal, uphill), `lines` {from, to, dashed},
  `points` {at}, `angles` {at, from, to}, `dims` {of, measure: r|d|h|w} or {from, to}: each with `label`, `id`.
- `axes`, `hidden` (dash far edges), `net`: true; `"views": "three"`. Leave `view` out.
<!-- more -->

- A point: [x,y,z], `"id"`, or `"id.+-+"` (corner by sign of x, y, z; 0 = middle).
- A sphere is its outermost layer; `cut` (octant, quarter, half) shows `layers` [{r, material, label}] inside.

## `molecule`

`"smiles":"CC(=O)[O-]"`: skeletal formula; `"view":"3d"`: ball-and-stick. `.` parts molecules;
`A>>B` is a reaction, `conditions` over its arrow. Atoms count from 0 (H only as `[H]`): `atoms` {at, label,
color}, `interactions` {from, to, label}.

## Steps (any type)

`"steps":[{"caption":"Cache hit","run":["api>cache","cache>api"]}]` plays a figure in steps. A step names
ids: `show` (hidden till then), `hide`, `focus` (the rest dims), `run` (travels an edge,
message, flow or vector). An edge is `"from>to"`, a message its `id` or its number (notes not counted), a series its label. Parts and solids also
`"move":{"id":[dx,dy]}` (from where drawn; a solid [dx,dy,dz]), `"turn":{"id":degrees}`, `"grow":{"id":factor}`;
parts `"set":{"id":"material"}`; in 3D `"view":"top"` turns the camera.
A `link` follows ends given by id, a part `in` another moves with it; move or turn the rest too. Down is
+dy.
<!-- more -->

`"animate":true` alone reveals a figure in order.

## Motion (illustration)

Loops instead of steps; `t` runs 0 to 1 each `period` (s). Per part: `move` [dx,dy], `turn`, `grow` (a number
or a formula of t), `about`:
`{"period":2,"parts":{"bob":{"turn":"25*cos(2*pi*t)","about":"pivot"}},"phases":[{"to":0.5,"caption":"Out"},{"to":1}]}`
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
