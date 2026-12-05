# Gallery and looks

Read this when the user names nothing to draw, asks what is possible, or asks to see the looks or badges (`/diagrams:gallery`, `/diagrams:styles`). Answer with pictures, then draw exactly what the user picks.

- **Everything** ("what can you draw?", "show me the options", "make me a diagram" with nothing named): show `SKILL/gallery.html` (as a PNG: `SKILL/thumbs/gallery.png`, or `gallery-dark.png` on a dark surface). Every kind, layout, look and mix of a layout and a look is a picture labelled with the words to ask for it. Ask for a number, a letter or a mix by its words ("page, Plate, Sketch"). For a named kind, layout or look, point at its section and its mixes.
- **The looks**: show `SKILL/picker.html` (two example systems in every look, and the searchable badge library; as a PNG: `SKILL/thumbs/six-looks.png`). Reply with the offered looks from `python3 SKILL/build.py styles`, one line each on when to use it, and say Clear is the default and any diagram can be asked for in another look by name.
- **Which look suits a job**: recommend one from what `build.py styles` says each is good for.
- **A badge** ("is there a Kafka logo?"): `python3 SKILL/build.py find kafka`.

Done when the user has picked from pictures, or had the badge answer. Once the user names what they want, the gallery has done its job: draw it.
