# cloud-native-diagrams

**Describe a system in plain words. Claude draws the architecture diagram, with a real logo on every product and a label on every line.**

It works in Claude Code, in claude.ai (chat, Cowork and mobile), and with any other model that can follow a `SKILL.md`. It has 320 logos built in: Kubernetes, CNCF projects, Proxmox and on-prem kit, AWS, Google Cloud and Azure.

![One diagram drawn in all six looks: Clear, Sketch, Blueprint, Isometric, Dark and Infographic](docs/looks/all-looks.png)

---

## 1. Install

Pick the row that matches where you use Claude.

| Where you use Claude | Do this | Then type |
|---|---|---|
| **claude.ai, Team or Enterprise plan**<br>(your organisation turns off plugin marketplaces) | Download [`diagrams-skill.zip`](https://github.com/river-banks/cloud-native-diagrams/raw/main/diagrams-skill.zip), then go to **Customize › Skills › Add** and upload it | `/diagrams` |
| **Claude Code** | `/plugin marketplace add river-banks/cloud-native-diagrams`<br>`/plugin install diagrams@cloud-native-diagrams` | `/diagrams:draw` |
| **claude.ai, marketplaces allowed** | Go to **Customize › Plugins › Add marketplace**, enter `river-banks/cloud-native-diagrams`, add **diagrams** and turn on **Sync automatically** | `/draw` |
| **Any other model or agent** | Unzip [`diagrams-skill.zip`](https://github.com/river-banks/cloud-native-diagrams/raw/main/diagrams-skill.zip) and give the model `SKILL.md` as its instructions, with the folder beside it. It needs Python 3, and Node with Playwright to export PNG and SVG | *ask in plain words* |

> [!TIP]
> An uploaded zip does not update itself. Ask "which diagrams version is this?" (or run `/diagrams:version` in Claude Code) to see whether you are behind, then upload the newest zip. If **Skills › Add** is missing, an Owner needs to turn on **User-created skills** in Organization settings. Keep only one copy: if you switch to the marketplace, remove the uploaded skill.

---

## 2. Use it

### The one line to remember

```
/diagrams:draw  <what to draw>   in <Look>   as a sequence   on a <Layout> page   <light|dark>
                   required        optional     optional          optional              optional
```

Everything after the command is plain English, in any order. Leave the options out and you get a diagram in **Clear** with the light theme. On claude.ai, start with `/diagrams` (uploaded zip) or `/draw` (plugin) and add the same words.

### Looks: say the name

|  |  |  |
|:---:|:---:|:---:|
| [![Clear](docs/looks/clear.png)](docs/looks/clear.png)<br>**Clear** *(default)*<br>docs, ADRs, runbooks | [![Sketch](docs/looks/sketch.png)](docs/looks/sketch.png)<br>**Sketch**<br>design reviews, blogs | [![Blueprint](docs/looks/blueprint.png)](docs/looks/blueprint.png)<br>**Blueprint**<br>network and infra detail |
| [![Isometric](docs/looks/iso.png)](docs/looks/iso.png)<br>**Isometric**<br>overview slides, posters | [![Dark](docs/looks/dark.png)](docs/looks/dark.png)<br>**Dark**<br>dark decks, on-call screens | [![Infographic](docs/looks/infographic.png)](docs/looks/infographic.png)<br>**Infographic**<br>social posts, one-slide summaries |

### I want… → type this

| I want… | Type |
|---|---|
| A diagram for a README or runbook | `/diagrams:draw <system>` |
| The same diagram for a dark slide deck | `make it Dark` |
| A whiteboard feel for a design review | `/diagrams:draw <system> in Sketch` |
| The steps of one request in order | `/diagrams:draw <request path> as a sequence` |
| A blog post built around the diagram | `/diagrams:page Long read, Clear, auto` |
| A postmortem page | `/diagrams:page Incident review` |
| A wiki page people can explore | `/diagrams:page Explorer, Blueprint` |
| Mermaid for a GitHub README | `export it as Mermaid` |
| A file I can edit by hand | `give me a draw.io file` |
| My repo's architecture | `/diagrams:draw the architecture of this repo` |

Then keep talking: *"add Velero backing up to MinIO"*, *"label that line kube API 6443"*, *"mark the second site as planned"*. Claude keeps the diagram as a small model file, so changes and look switches never start from scratch.

### Commands

| Command | What it does |
|---|---|
| `/diagrams:draw` | Draw a diagram from your description or your repo |
| `/diagrams:styles` | Show the six looks as pictures |
| `/diagrams:gallery` | Show every kind, page layout and look as pictures, each labelled with the words to ask for it |
| `/diagrams:page` | Build a web page around a diagram (explainer, blog, wiki) |
| `/diagrams:version` | Show your version and whether a newer one is out |

These are the Claude Code names. In claude.ai, ask in plain words instead ("show me the styles", "build a page").

### The logo library

You don't pick icons yourself. Name the real product in your request ("Argo CD", "Harbor", "Proxmox") and Claude puts its logo on the box. Things with no brand (a server, a firewall, a team of developers) get a plain line icon instead.

| What's in it | Examples |
|---|---|
| **Kubernetes** objects and control plane | Pod, Deployment, Service, Ingress, kubelet, API server |
| **CNCF** projects | Argo, Flux, Harbor, Cilium, Prometheus, OpenTelemetry, KEDA, Kyverno |
| **Kubernetes distributions** | Talos, RKE2, k3s, OpenShift |
| **Virtualisation and on-prem** | Proxmox, Ceph, TrueNAS, OPNsense, HAProxy |
| **Observability, data, AI and ML** | Grafana, Jaeger, Kafka, MLflow, vLLM |
| **Clouds** | AWS, Google Cloud, Azure |

To check for a logo, ask "is there a logo for Kafka?" (in Claude Code, `/diagrams:styles` also lets you search the whole library). The plugin calls these logos *badges*, so you may see that word in its replies.

**Missing a logo?** [Open an issue](https://github.com/river-banks/cloud-native-diagrams/issues/new) with the product name and a link to its official SVG logo. Logos are added to the library at source and arrive in the next version for everyone.

<details>
<summary><b>All the options</b> (kinds, page layouts, themes, file formats)</summary>

| Option | Choices | Default |
|---|---|---|
| **Look** | Clear, Sketch, Blueprint, Isometric, Dark, Infographic | Clear |
| **Kind** | Map (the parts and what talks to what), Sequence (one request in time order) | Map |
| **Page layout** | A Scroll-along, B Plate, C Long read, D Incident review, E Reference, F Explorer | none (just the diagram) |
| **Theme** | Light, Dark, Auto (follows the reader's device) | Light |
| **Files** | PNG and SVG every time, plus the `.json` model; ask for Mermaid, draw.io, or light and dark twins | PNG + SVG |

In Claude Code the files go in your project under `docs/diagrams/`. In claude.ai and Cowork they come back as files in the chat.

</details>

---

<sub>This repo is a published copy and updates automatically, so please don't edit it here. Every diagram records the version that drew it.</sub>
