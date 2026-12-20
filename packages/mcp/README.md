# figurefactory-mcp

FigureFactory's MCP server. It lets any model that speaks MCP draw diagrams, charts, illustrations and 3D figures:
the model writes a small JSON spec, and gets back the picture, the engine's notes and the saved files. It runs
locally over stdio: it listens on nothing, makes no network request and writes only into its output directory.

## Tools

- **`draw`**: `spec` (the figure, as a JSON object or its text), and optionally `theme` (`light`, `dark`), `width`
  (the width it is shown at, 320–1600 px, 860 by default), `step` and `stepsAsPanels` (for a figure with steps).
  It returns the figure as a PNG image, so the model sees what it drew, and a text: the size, the paths of the saved
  SVG and PNG, and the notes, what must be fixed first, then advice, then what the engine read differently. Only a
  must-fix note asks for another draw. A spec that is refused returns the reasons and no image. A PNG that could not
  be made in time returns the SVG's path and a note.
- **`figure_help`**: `kind` (`architecture`, `state`, `flow`, `sequence`, `bar`, `line`, `area`, `scatter`, `pie`,
  `donut`, `histogram`, `plot`, `illustration`, `solid`, `steps`). It returns that kind's instructions, with an
  example; for anything else, the list of kinds.

The description of `draw` is the engine's short brief, so the tools cost few tokens on each turn; the model asks
`figure_help` for a kind's details when it needs them.

## Options

```
figurefactory-mcp [--out <dir>] [--timeout <ms>]
```

- `--out <dir>` (or the environment variable `FIGUREFACTORY_MCP_OUT`): where figures are saved, made if missing.
  By default `figurefactory-mcp` in the system's temporary directory. The server refuses to start if the directory
  is a symbolic link, is not a directory, belongs to another user or may be written by everyone. Each figure is
  saved as new files named by the time and a count (`figure-20261219-153000-1.svg` and `.png`); nothing in a spec or
  a tool's input chooses a path, and no file is overwritten. The server never deletes what it saved.
- `--timeout <ms>`: how long a PNG may take, from 100 to 30,000; 10,000 by default. A tool's input cannot change it.

## Setup

Until the first release, run it from a clone of this repository at a tag (the built files are committed, so nothing
is built). It needs Node 24.11 or later and pnpm.

```sh
git clone --depth 1 --branch <tag> https://github.com/mixedbits/figurefactory.git
cd figurefactory
pnpm install --prod --frozen-lockfile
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
`<repo>/packages/mcp/dist/main.js --out <dir>`.

After the first release, `npx -y figurefactory-mcp --out <dir>` takes the place of `node <repo>/packages/mcp/dist/main.js --out <dir>`,
and a download for each platform holds the server with everything it needs.

## Licence

Apache-2.0. See [`LICENSE`](LICENSE), [`NOTICE`](NOTICE) and [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
