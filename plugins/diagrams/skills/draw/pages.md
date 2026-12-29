# Pages around a diagram

Read this when the user wants an explainer, a blog post or a wiki page built around a diagram (`/diagrams:page`). Draw the model first (SKILL.md steps 1 to 4). A page is three choices:

1. **Layout**, by the reader's job: explain with A Scroll-along or B Plate; argue with C Long read or D Incident review; look up with E Reference or F Explorer. `node SKILL/page.js --list` says what each does.
2. **Look**: Clear unless the user names another.
3. **Theme**: Light (the default), Dark, or Auto (follows the reader's device). Every page carries both drawings and a Light / Dark / Auto toggle, so page and diagram switch together, and beside it a Download menu that saves the diagram as PNG or SVG, light or dark.

## Pick

- **A named combination** ("page, Long read, Blueprint, dark"): build it.
- **"Show me all"**: `node SKILL/page.js <out>/<id>.json --sheet layouts --out <out>` writes `<id>-layouts.png`, the six layouts lettered; show it and ask for a letter. Then `node SKILL/page.js <out>/<id>.json --sheet looks --layout <letter> --out <out>` writes `<id>-looks-<letter>.png`, that layout in the six looks; ask for a look.
- **Nothing named**: show `SKILL/gallery.html` (or `SKILL/thumbs/gallery.png`) at its Layout and Mix sections and ask for a letter or a mix ("Plate, Sketch"). If the user would rather you choose: A to explain (B when every zone needs a note), C to argue (D for an incident), E to look up (F for a drawing wider than about 1600 units), in Clear with the Auto theme.

## Write the words

Put the page's words in `<out>/<id>.page.json`. Every key is optional; what is left out is written from the model. Text takes `` `code` `` and `**bold**` only.

| Key | Layouts | Holds |
|---|---|---|
| `title`, `answer` | all | The title, and the answer in one or two sentences: what the picture shows, before any walk-through. |
| `crumb`, `meta`, `caption` | all | The line above the title, the byline or date, and a caption that says what to look at. |
| `steps` | A, C, D | `[{"n": 1, "h": "heading", "p": "text", "edges": [0], "nodes": ["id"]}]`. `n` is the number on the drawing: a step marker, or a zone number when the look draws none. |
| `notes` | B | The same shape, one per numbered zone. |
| `sections` | C | `[{"h", "p": ["para"], "aside", "chips": [1, 2], "crop": true, "cropNodes": ["id"], "cropCaption"}]`; `crop` adds the drawing cut to those boxes at full size. |
| `timeline`, `impact`, `strip` | D | `[{"time": "14:02", "h", "p", "nodes", "edges", "impact": true}]`; `impact` `["Customer impact", "41 min of 500s"]`; `strip` replaces the status strip's facts. |
| `facts` | D, E, F | `[["Region", "eu-west-1"]]`. |
| `doors` | E | Rows that light up their part; by default one per flow, else per zone. |
| `owners`, `notesById`, `start` | F | `{"box id": "Owner"}`, `{"box id": "a line for the panel"}`, the box picked first. |
| `more` | all | Extra sections at the end: `[{"h": "What we are changing", "p": ["..."]}]`. |

Use the drawing's own numbers for steps, and leave out what you have nothing real to say about.

## Build and show

```
node SKILL/page.js <out>/<id>.json --layout C --look clear --theme auto --content <out>/<id>.page.json --out <out>/<id>.html
```

Show it (SKILL.md's **show**; the Download menu needs `capabilities: {downloads: true}` inside claude.ai). To hand out the files `export.js` wrote instead of ones drawn in the browser, set `window.DG_FILES = {png: {light, dark}, svg: {light, dark}}` (URLs) before the page's script runs. Done when, opened, the answer comes first, the step numbers match the drawing, and nothing is squeezed.

## What changed between two versions

For "what changed on this page" (`/diagrams:compare`): `node SKILL/compare.js OLD NEW --out <out>/<name>` with two HTML files, or `REV:path/to/page.html` for one in git. It writes the whole new page with every changed drawing and paragraph marked, each with its own Before / After switch and a line saying what changed. Models are found beside the images or in `models/` beside their folder; else pass `--models-old` and `--models-new`. To say why something changed, put one line per drawing in a file for `--notes`. Read the summary it prints, tell the user which drawings had no usable source, and show the page (inside claude.ai publish the whole folder, not only `index.html`; past about 100 pictures add `--pack`, which puts them in a few `.json` files and opens over http only).

## Page rules

`page.js` and its checks hold the size, title band, twin and font rules. Yours: draw page diagrams about 1200 to 1400 px wide, number steps as the drawing does, put the answer first, and write captions about what to look at rather than what made the picture.
