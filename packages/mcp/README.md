# figurefactory-mcp

FigureFactory's MCP server. It lets any model that speaks MCP draw diagrams, charts, illustrations and 3D figures:
the model writes FigureScript and gets back the picture, the engine’s notes and the saved files. It runs
locally over stdio: it listens on nothing, makes no network request and writes only into its output directory.

## Learning FigureScript

[FigureScript](../../docs/figurescript.md) is a drawing language for LLMs designed to use fewer tokens. The server teaches it on demand.

1. Call `figure_help` with `{"kind":"figurescript"}` for the grammar.
2. Ask for a figure type, for example `{"kind":"architecture","subject":"computing"}`. The response includes
   a runnable example and guidance on how to adapt it. Use `steps` or `motion` for playback.
3. Pass the lines as one string to `draw`. The JSON below is the MCP argument envelope.

```json
{"spec":"architecture \"API cache\"\nnode api API kind=service\nnode c Cache kind=cache\nedge api c GET"}
```

If a line fails to parse, the server reports its number and suggests the relevant help topic.
For a rendered figure, act on must-fix notes before showing it.

## Reusable figures

The server loads eight templates locally at startup. Pass a name and any changes to `draw`. For example,
this sets a four-stroke engine cycle to three seconds.

```json
{"spec":"use engine\nmotion.period 3"}
```

Choose `engine`, `pegs`, `pendulum` or `spring` for motion, `water` or `heart` for stepped illustrations,
`earth` for a cutaway or `glucose` for a 3D molecule. Add a title with a line like `title "Carbon cycle"`.
Each request starts from the original template. For a fresh drawing, send ordinary FigureScript.
See the [library guide](../../docs/figurescript.md#reuse-a-figure).

## Tools

- **`draw`**: `spec` (multiline FigureScript, also accepts JSON text or an object), and optionally `theme` (`light`, `dark`), `width`
  (the width it is shown at, 320–1600 px, 860 by default), `step` and `stepsAsPanels` (for a figure with steps).
  It returns the figure as a PNG image, so the model sees what it drew, and a text: the size, the names of the saved
  SVG and PNG, and the notes, what must be fixed first, then advice, then what the engine read differently. Only a
  must-fix note asks for another draw. A note names an item by its place in the spec (`nodes[2]`), and any text it
  quotes from the spec is JSON-encoded inside «…», under a line that says so: a spec can't make a note read as an
  instruction. A spec that is refused returns the reasons and no image. A PNG that could not be made in time
  returns the SVG's name and a note.
- **`figure_help`**: `kind` (`architecture`, `state`, `flow`, `sequence`, `bar`, `line`, `area`, `scatter`, `pie`,
  `donut`, `histogram`, `plot`, `illustration`, `solid`, `molecule`, `steps`, `motion`, `figurescript`). It returns that kind's instructions, with an
  example; for anything else, the list of kinds. With `subject` (`chemistry`, `biochemistry`, `biology`, `physics`,
  `earth-science`, `math`, `computing`) the subject's recipe comes first: how textbooks draw its figures.

The description of `draw` is the engine's short brief, so the tools cost few tokens on each turn; the model asks
`figure_help` for a kind's details when it needs them.

## Options

```
figurefactory-mcp [--out <dir>] [--timeout <ms>] [--keep <n>] [--max-mb <n>] [--show-paths] [--add-on <name>]
```

- `--out <dir>` (or the environment variable `FIGUREFACTORY_MCP_OUT`): where figures are saved, made if missing.
  By default `figurefactory-mcp-<your user id>` in `$XDG_RUNTIME_DIR` when it is set, or else in the system's
  temporary directory. The server refuses to start if the directory is a symbolic link, is not a directory, belongs
  to another user or may be written by others, or if the directory around it may be changed by others (unless that
  one has the sticky bit, as `/tmp` has). Each figure is saved as new files under one name, the time and a random
  part (`figure-20261219-153000-3fa9c2e1.svg` and `.png`); nothing in a spec or a tool's input chooses a path, and
  no file is overwritten. Before anything is written, each file is checked to be in the directory the server
  started with; if the directory was swapped meanwhile, nothing is written and the save fails.
- `--keep <n>` and `--max-mb <n>`: the most figures (200 by default) and megabytes (500 by default) kept in the
  directory; 0 is no limit. After each save, the server removes its own oldest figures past either limit: only
  regular files named as it names them, never anything else in the directory. It removes rather than refuses, so it
  keeps drawing through a long session; every figure was already shown in the conversation. A figure still being
  saved is never removed. Two servers that share a directory count and remove each other's figures too: give each
  its own `--out` if that matters, or a directory of its own and both limits 0 to keep every figure.
- `--timeout <ms>`: how long a PNG may take, from 100 to 30,000; 10,000 by default. A tool's input cannot change it.
- `--show-paths`: `draw` gives the saved files' full paths; by default only their names, so the model is not told
  where the directory is.

- `--add-on chess`: the server also draws chessboards. `figure_help` then lists `chess`, and the description of `draw`
  names it. Without the option the tools are as they were. The add-on is not part of the server; see
  [Add-ons](#add-ons).

Under Node's permission model the server needs `--allow-fs-write` for its directory, and `--allow-child-process`,
`--allow-worker` and `--allow-addons`: the PNG is drawn in processes apart so it can be stopped, and resvg is a native
addon. Native code is not held by the permission model, so it limits what the server's JavaScript does, not what
resvg could do.

## Setup

Until the first release, run it from a clone of this repository at a tag (the built files are committed, so nothing
is built). It needs Node 24.11 or later and pnpm.

```sh
git clone --depth 1 --branch <tag> https://github.com/mixedbits/figure-factory.git
cd figure-factory
pnpm install --frozen-lockfile
node packages/mcp/dist/main.js --help
```

In the lines below, `<repo>` is the full path of that clone and `<dir>` the full path of a folder for the figures.

**Claude Code**:

```sh
claude mcp add figurefactory -- node <repo>/packages/mcp/dist/main.js --out <dir>
```

**Claude Desktop**: add the server to `claude_desktop_config.json` (Settings, Developer, Edit Config) and restart
the app:

```json
{
  "mcpServers": {
    "figurefactory": {
      "command": "node",
      "args": ["<repo>/packages/mcp/dist/main.js", "--out", "<dir>"]
    }
  }
}
```

**Any other MCP client** that starts a server over stdio: the command is `node`, the arguments
`<repo>/packages/mcp/dist/main.js --out <dir>`. The server is built on the MCP TypeScript SDK's v2 and speaks the
protocol's revisions from 2024-10-07 to 2025-11-25; a client that negotiates the revision settles on one of them.

After the first release, `npx -y figurefactory-mcp --out <dir>` takes the place of `node <repo>/packages/mcp/dist/main.js --out <dir>`,
and a download for each platform holds the server with everything it needs.

## Add-ons

Optional add-ons include [`figurefactory-chess`](../chess/README.md) for chess,
[`figurefactory-go`](../go/README.md) for Go diagrams and replays, and
[`figurefactory-poker`](../poker/README.md) for poker hand replays. To add chess to a downloaded server, get
`figurefactory-chess-<version>.tgz` from the same [release](https://github.com/mixedbits/figure-factory/releases) and
unpack it in the server's folder:

```sh
mkdir -p node_modules/figurefactory-chess
tar -xzf figurefactory-chess-<version>.tgz -C node_modules/figurefactory-chess --strip-components 1
```

In Windows PowerShell the first line is `mkdir node_modules/figurefactory-chess`. The add-on and the server have to be of
one release.

Then start the server with `--add-on chess`. For Poker, install the matching `figurefactory-poker`
package into `node_modules/figurefactory-poker` and start the server with `--add-on poker`. Use `--add-on go` for the Go package. Use `--add-on blackjack` for
[Blackjack hand replays](../blackjack/README.md). All four are
available in a workspace checkout after installing dependencies and building.

## Licence

Apache-2.0. See [`LICENSE`](LICENSE), [`NOTICE`](NOTICE) and [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
