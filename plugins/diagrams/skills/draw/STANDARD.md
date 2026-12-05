# The diagram standard: Clear

Every technical diagram is drawn in **Clear** (`clear`) unless the reader asked for another look. A diagram is there to make the reader understand something faster than the prose would, so the page's branding stays in the page around it and the drawing carries only meaning. The rules hold in every look.

1. **One question per diagram.** It is the first contract line. A diagram that must answer two questions is two diagrams.
2. **Neutral canvas.** White (or the dark twin), grey zone outlines, grey role text. Brand colours, signal yellow and heavy bands belong to the page.
3. **Colour means one thing, and the key says what.** Name it in `flows` ("which door", "which kind of traffic", "which team owns it"), at most five hues from the colour-blind-safe Okabe-Ito set. Every hue is in the key and on its line, and a line pattern always has a colour or label beside it to carry its meaning.
4. **A real logo on every product.** A reader recognises Cilium, KubeVirt or Talos before reading the name. Grey glyphs are for unbranded things (people, a router, a database role).
5. **Every line says what moves.** Protocol and port first, then the payload: `["TCP 6443", "kubectl, virtctl"]`. Arrows point the way the data goes. Solid is a request, dashed async or batch, dotted still to confirm, in every look.
6. **Status is a tag.** New, planned or broken is a pill on the box (`tags`), so line colour keeps its one meaning.
7. **Read in one direction.** Left to right for request paths, top to bottom for layers. Zones are numbered in reading order (who, network, platform, workload); boxes are named on top with their role underneath.
8. **Small enough to hold in your head.** About 20 boxes at most; past that, split by question rather than shrinking the type. All text is 12 px or more at the size shown, and text that does not fit wraps or gets a wider box.
9. **Say what it is and when.** `type`, `scope` and `updated` print beside the key.

## Review checklist

A reader who has never seen the system answers yes to each:

- Can I say in one sentence what question this diagram answers?
- Does every colour appear in the key, and mean only one thing?
- Can I name every product from its logo?
- Does every line crossing a boundary say what moves and on which port?
- Is status (new, planned, broken) a tag rather than a colour?
- Does it read in one direction, with zones numbered in that order?
- Do lines run clear of boxes and labels, with nothing cramped?
- Is there a type, a scope and a date?

Pages around a diagram have their own rules: `SKILL/pages.md`.
