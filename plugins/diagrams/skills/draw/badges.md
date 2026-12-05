# Badges

Read this to give each box its logo. Every named product gets its real logo badge; a grey square on a real product is a gap.

`python3 SKILL/build.py find WORD...` searches badge ids, names and aliases ("Argo CD" finds `argo`, "OKD" finds `redhatopenshift`), prints the badge a box labelled with those words gets on its own, and suggests glyphs for a miss. With no words it lists everything. Put the printed id in the node's `b`.

- **Two products in one box** ("Harbor + Trivy", "MLflow and TensorBoard", "Cilium with Hubble"): `"b": ["harbor", "trivy"]`, two at most. A box about three products is three boxes.
- **A combined label** ("vLLM on KubeRay", "Cozystack on Talos"): run `find` for each product and badge the box with the one it is about, the first. The label stays as written.
- **A product beats a generic word**: "VolumeSnapshots + Velero" is a Velero box; a Microsoft Teams channel is `microsoft-teams`, and `g:team` is for people.
- **People** get the glyph for their role (`g:student`, `g:researcher`, `g:developer`, `g:operator` for SRE and on-call, and the rest `find` prints); `g:person` only when the role is unknown.
- **Unbranded things** get a glyph: `g:apps` (hosted apps), `g:notebook`, `g:model` (a model or LLM), `g:gpu`, `g:tenant`, `g:chat` (a chat front end), and the others `find` lists.

**Auto badges.** A node with no `b` (or `"b": "auto"`) gets one from its label by the same rules; `"b": "none"` keeps it bare. Write `b` yourself whenever you know it. `python3 SKILL/build.py resolve MODEL.json` prints the model with the auto badges filled in.

Done when every product has a badge. Where none exists after a second search, use the closest glyph and tell the user it can be added to `diagrams/badges/catalogue.json` in the cloud-native-diagrams repo.
