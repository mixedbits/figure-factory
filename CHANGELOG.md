# Changelog

## figurefactory 0.1.2 (2026-12-19)

- Subject recipes: `RECIPE_SUBJECTS` and `recipeFor(subject)` give short guidance on how textbooks draw figures in
  chemistry, biochemistry, biology, physics, earth science, math and computing. The MCP server's `figure_help` takes
  a `subject`.
- Default colours: when a spec names none, diagram roles, states and solids of different shapes get distinct
  colours, never an arbitrary red and blue. Named colours and materials draw as before.
- Help: name a `material` for real things and a `color` only for a meaning.

## figurefactory 0.1.1 (2026-12-19)

- A see-through solid's label points at that solid, not at a solid inside it, and stays there while the figure is turned.
- Help: in an illustration y grows downward and anything underground goes below its ground line; a part `in` another
  moves with it in steps.

`figurefactory-png` and the MCP server (`figurefactory-mcp`) are added at 0.1.0, not yet published.

## figurefactory 0.1.0

- First version: format v1, diagrams, charts, illustrations, 3D solids and steps.
