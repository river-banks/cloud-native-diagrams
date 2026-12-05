# The model

Read this when you write or edit a model (`<out>/<id>.json`). Start from the closest example and edit it:

| Example | Shows |
|---|---|
| `SKILL/examples/serverless-web-app.json` | small, placed by hand |
| `SKILL/examples/incident-response.json` | full, with side panels |
| `SKILL/examples/kubernetes-platform.json` | region, VPC, cluster and namespaces, laid out automatically |
| `SKILL/examples/on-prem-site.json` | site, VLANs and hosts, placed by hand |

## Keys

| Key | Holds |
|---|---|
| `id`, `title`, `kicker` | The file name and the heading. |
| `type`, `scope`, `updated` | Required: what kind of picture (`Architecture`, `Deployment`, `Data flow`), what it covers (`Production, eu-west-1`), the date last checked (today, `YYYY-MM-DD`). The renderer prints them beside the key. |
| `contract` | The five contract lines, in order. Not drawn. |
| `zones[]` | Stages: `id`, `n` (number in reading order), `t`, `c` (`violet`, `blue`, `amber`, `green`, `red`; Clear draws every zone grey on purpose), and `x`, `y`, `w`, `h` when placed by hand. |
| `nodes[]` | Boxes: `id`, `t` (the name), `s` (role lines under it), `b` (badge, see `SKILL/badges.md`), `in` (its zone), `x`, `y`, `w`, `h`; `ghost: 1` for planned or optional, `tag` (a status tag id), `hero`, `lay: "top"` (badge above the name). |
| `edges[]` | Lines: `from` and `to` (box ids) or `pts` (orthogonal points), `l` (label), `f` (flow id), `hot: 1` (main path), `step` (number), `dash`, `dot`, `head: "none"`, `free: 1`, `tee` (joins another line). |
| `flows` | What colour on the lines means, at most five: `{"api": {"t": "Kubernetes API", "c": "blue"}}`. Colours: `blue`, `orange`, `green`, `pink`, `sky`, `vermillion`, `grey`. |
| `tags` | Status pills: `{"new": {"t": "New rule", "k": "bad", "m": "router rule to add"}}`, kinds `bad`, `good`, `info`. |
| `panels[]`, `labels[]`, `key` | Side lists (`t`, `icon`, `c`, `kind` `check` or `num`, `items`), free text (`t`, `x`, `y`), and `key: false` to hide the key. |

## Rules that keep it readable

- 3 to 6 zones, numbered in reading order. Name on top, role underneath (`"t": "Lambda", "s": ["business logic"]`), names short.
- Every line that crosses zones carries a label, protocol and port first: `"l": ["HTTPS 443", "what moves"]`. Solid is a request, `dash` async or batch, `dot` still to confirm. Arrows point the way the data goes: two edges for data both ways. A port or product you do not know is a question for the user, or a `dot` line.
- With `flows`, give each edge its `"f"`, and the colour shows the paths. Without flows, mark the main path `"hot": 1` and number its `step`s. A **Sequence** is that main path drawn in time order: `export.js ... --view sequence`.
- Status (new, planned, broken) goes in `tags` and `"tag"` on the node; line colour stays for flows.
- Places inside places (a namespace in a cluster in a VPC, a VLAN in a site): the inner zone takes `"in": "<outer zone id>"` and a `kind`: `cloud`, `region`, `vpc`, `subnet`, `cluster`, `namespace`, `node`, `site` or `vlan`.

## Layout

Past a handful of boxes, let it lay out by itself: leave `x`, `y`, `w`, `h` off, put each box in its zone with `"in"`, and give edges `from` and `to` instead of `pts`. Preview and export lay it out left to right (needs Node); `"direction": "down"` on the model lays it out top to bottom. A box that keeps `x` and `y` stays put. `"free": 1` on an edge lets the boxes it joins stack in one column. To fine-tune by hand, `node SKILL/layout.js MODEL.json PLACED.json` writes every coordinate out.

By hand: coordinates on an 8 to 20 unit grid, about 100 units at the top for the title and about 100 between boxes where a labelled line runs; `w` and `h` set the canvas, and the key goes below `h`.
