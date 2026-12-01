---
description: Say which version of diagrams is installed, the latest published version, and whether this copy is behind.
---

Use the `draw` skill from this plugin. Run `node SKILL/version.js --check` (SKILL is the folder holding the skill's SKILL.md) and show its three lines as they are: the installed version, the latest published version (or that it could not be read: offline, or a broken check when a reply came back that is not a version), and "Up to date" or "Behind: ...".

- If it says "Behind: run ..." (a Claude Code install from the cloud-native-diagrams marketplace) and you can run shell commands here, show the update command it prints and ask the user whether to run it; run it only when they say yes (it installs new code from the public repo), then say the new version takes effect in a new session. Where you cannot (claude.ai chat, Cowork), tell the user to sync the plugin (Customize > Plugins) or download the newest skill zip.
- If it says "Behind: sync the plugin ..." (a synced `diagrams@synced` install, an uploaded skill or a copy), pass that advice on as it is. Do not offer a `claude plugin` command there: that marketplace is not known locally, so the command fails.
- If node is not available, read `SKILL/VERSION` for the installed version and fetch https://raw.githubusercontent.com/river-banks/cloud-native-diagrams/main/plugins/diagrams/.claude-plugin/plugin.json for the latest; offline, say so.
- Every SVG this skill exports says which version drew it (`data-diagrams-version` on the root `<svg>` and a first-line comment), and every page carries `<meta name="generator">` and a "Drawn with diagrams X.Y.Z" line.
