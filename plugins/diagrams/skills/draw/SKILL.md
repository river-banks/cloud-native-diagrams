---
name: draw
description: Draw technical diagrams (architecture, data flow, sequence, deployment) as SVG and PNG with real product logos, or build an explainer, blog or wiki page around one. Use when asked for a diagram, to restyle one, to see the looks or badges, or for a diagram page.
---

# Diagrams

You write a diagram once as a **model** (JSON) and export it in a **look**. Each word below means one thing in this skill:

- `SKILL` is this skill's folder, the one holding this file (`${CLAUDE_SKILL_DIR}`). Run its scripts by full path from any folder. Every script takes `--help`.
- `<out>` is where the user's files go: in Claude Code the user's project (`docs/diagrams/` by default), on claude.ai `/mnt/user-data/outputs`, in Cowork the user's working folder. Write only to `<out>`: the skill folder may be read-only.
- **look**: how a model is drawn. **Clear** (`clear`) is the default and the house standard; its rules are `SKILL/STANDARD.md` (read it once). Another look only when the user names it; `python3 SKILL/build.py styles` lists them.
- **kind**: 1 Map (the parts and what talks to what; the default), 2 Sequence (a Map's numbered steps in time order).
- **layout**: the page around a diagram, A to F (`node SKILL/page.js --list`).
- **contract**: five lines written before drawing. **read-back**: checking the exported picture against them.
- **show** a page: on the user's own computer open it (`open`, `xdg-open` or `start ""`); elsewhere present it as a file, or publish it as a private artifact with `capabilities: {downloads: true}` (inside claude.ai its Download buttons save only through that). Where HTML cannot show, present PNGs instead: for a preview, the ones `node SKILL/export.js <out>/<id>.json all <out>/<id>` writes; for the gallery or picker, the `SKILL/thumbs/` PNG that `SKILL/gallery.md` names.

## Draw a diagram

1. **Version.** Once per conversation, the first time you draw, run `node SKILL/version.js --check`. Up to date or offline: say nothing. Otherwise pass its advice on in one line and carry on; run an update command it prints only when the user says yes (it takes effect in a new session). Without Node, compare `SKILL/VERSION` with the `LATEST_URL` named in `SKILL/version.js`.
2. **Pick.** The user named what they want ("architecture diagram of X", "page, Long read, Blueprint"): draw it now, in Clear unless they named a look. The user named nothing or asks what is possible: read `SKILL/gallery.md`.
3. **Contract.** Write five lines into the model as `"contract"`: the one **question** it answers, the **reader** and what they know, what it **must show** (places, flows that matter, the boundary crossed), what is **left out** on purpose, and **where shown** (slide, README, runbook; light or dark; phone or laptop). Ask the user only for lines you cannot work out from the request and their files.
4. **Model.** From the user's code, docs or answers, list the parts, products, flows and stages. Give every named product its logo by `SKILL/badges.md`, then write `<out>/<id>.json` by `SKILL/model.md`. Done when every product has a badge and every contract line has a place in the model.
5. **Preview.** `python3 SKILL/build.py preview <out>/<id>.json <out>/<id>.preview.html`, then show it (the user's diagram in every look, Clear first, with Download SVG and PNG; its PNGs come from `export.js` with `all` for the look). Done when it prints no `warning:` lines.
6. **Export.** `node SKILL/export.js <out>/<id>.json clear <out>/<id>` (or the named look) writes `<id>.svg` with fonts embedded and a 2x `<id>.png`. `--help` lists the rest: dark twins, no header, the sequence view, Mermaid and draw.io. Done when it reports no text too long for its box (shorten the text or widen the box). It needs Playwright with Chromium (`node -e "require('playwright')"`); where that fails, leave the machine as it is and tell the user to press Download under their look on the preview.
7. **Read back.** Open the PNG and describe it in a short paragraph as a cold reader would: the title and key, where the data starts, what it crosses, where it lands. Done when that paragraph answers the contract's question, shows everything under must show and nothing left out, and every item of the checklist at the end of `SKILL/STANDARD.md` holds. Fix the model and export again, two rounds at most, then show what you have and say what you are unsure of.
8. **Hand over** the files and say the model is `<id>.json`, so another look is one export away. The first time in a conversation, add one line that five other looks exist and show `SKILL/thumbs/six-looks.png`. Delete the preview HTML unless the user wants it.

## Other requests

- **A page** (an explainer, blog post or wiki page around a diagram, `/diagrams:page`): steps 1 to 4, then `SKILL/pages.md`.
- **What changed** between two versions of a page (`/diagrams:compare`): that section of `SKILL/pages.md`.
- **The looks, the gallery or a badge** ("show me the looks", "is there a Kafka logo?", `/diagrams:styles`, `/diagrams:gallery`): `SKILL/gallery.md`.
- **The version** (`/diagrams:version`): step 1, showing all three lines `--check` prints.

