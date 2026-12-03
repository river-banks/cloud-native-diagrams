# Open-source project icons with no Simple Icons entry or usable cncf/artwork icon

Fetched by `badges/vendor.py` from each project's own repository at the commit pinned in `PROJ`. Where
the file is a logo with a wordmark, the script sets a `viewBox` that crops it to the mark (the box in a
diagram already says the name) and changes nothing else. Each crop keeps the project's own mark whole,
as the project shows it on its own (Velero's disc, Kamaji's walrus, Kube-OVN's octopus, which is also
cncf/artwork's Kube-OVN icon).

- `velero.svg`: https://github.com/vmware-tanzu/velero, `site/static/img/Velero.svg`,
  commit 48b876fe2db639b56a84643bd8fb312049bf9cd5 (Apache-2.0 repository). Velero is a trademark of
  Broadcom (VMware).
- `kamaji.svg`: https://github.com/clastix/kamaji, `assets/logo.svg`,
  commit 60204b0c2b794792dfdc3c7700b4818217a92a95 (Apache-2.0 repository). Kamaji is a trademark of Clastix.
- `kube-ovn.svg`: https://github.com/cncf/artwork, `projects/kube-ovn/stacked/color/kube-ovn-stacked-color.svg`,
  commit bffd512a8b625f15cf5f8e0427469380b5768e90. Kube-OVN is a CNCF project; its logo is provided
  under the Linux Foundation trademark usage guidelines (https://www.linuxfoundation.org/trademark-usage/).
  The cncf/artwork icon file embeds a bitmap, so the all-vector stacked logo is used instead.
- `linstor.svg`: https://github.com/LINBIT/linstor-gui, `public/favicon.svg`,
  commit c8e42c262baeeababbd5f7a4638ae2037399dd75 (GPL-3.0 repository). LINSTOR and LINBIT are
  trademarks of LINBIT.
- `apptainer.svg`: https://github.com/apptainer/apptainer, `docs/logos/apptainer_v3.svg`,
  commit 264417fc7e6ed2e2392de72c7f8ad7bf11c5fb1c (BSD-3-Clause repository). Apptainer is a Linux Foundation
  project; its logo is used under the Linux Foundation trademark usage guidelines
  (https://www.linuxfoundation.org/trademark-usage/).
- `llamaindex.svg`: https://github.com/run-llama/llama_index,
  `docs/src/content/docs/framework/_static/assets/LlamaSquareBlack.svg`, commit
  40d4f79eb9d8f68430692d0cc156483ca2d7f4f6 (MIT repository). LlamaIndex is a trademark of LlamaIndex, Inc.

Added for the tech-stack-v2 test set (issue #66), same process:

- `hubble.svg` and `tetragon.svg`: https://github.com/cilium/cilium.io, the brand page art
  `src/components/pages/brand/logos/images/hubble-light-1.svg` and `tetragon-light-1.svg`, commit
  06398c731aeb21f0c4853d835ca476c373b50751 (cropped to the mark). Hubble and Tetragon are Cilium projects (CNCF); their
  logos are used under the Linux Foundation trademark usage guidelines (https://www.linuxfoundation.org/trademark-usage/).
- `tensorboard.svg`: https://github.com/tensorflow/tensorboard, `tensorboard/logo/logo.svg`, commit
  df8d45c60f9ed0f7e5d9e1aa7c4ed907d3d9f780 (Apache-2.0 repository). TensorBoard and TensorFlow are trademarks of Google LLC.
- `sigstore.svg`: https://github.com/sigstore/community, `artwork/sigstore/icons/color/sigstore_icon-color.svg`, commit
  949654a5995a6cf0a67ffa73e812bb19db325b5a (Apache-2.0 repository). Sigstore is an OpenSSF (Linux Foundation) project;
  its logo is used under the Linux Foundation trademark usage guidelines.
- `debezium.svg`: https://github.com/debezium/debezium.github.io, `assets/images/color_black_debezium_type_600px.svg`,
  commit 5e67e83a63c05039e8aed31e34918fc032d58c73 (cropped to the mark). Debezium is a trademark of Red Hat, Inc.
- `reloader.svg`: https://github.com/stakater/reloader-docs, `theme_override/resources/assets/images/logo.svg`, commit
  721f41da7236251f33633bc7a999d396565a5943 (Apache-2.0 repository). Reloader is a Stakater project and trademark.
- `feast.svg`: https://github.com/feast-dev/feast, `ui/src/assets/feast-icon-blue.svg`, commit
  9772aed3e7d2cfcaf069f59b0cfa2ebd2af52897 (Apache-2.0 repository). Feast is a Linux Foundation (LF AI & Data) project.
- `apicurio.svg`: https://github.com/Apicurio/apicurio-registry, `branding/icons/svg/apicurio_registry_icon_default.svg`,
  commit afdefa76778db335082b4df46262c2d6d96ed183 (Apache-2.0 repository). Apicurio is a trademark of Red Hat, Inc. It is
  also the badge for a Kafka schema registry, as there is no vendor-neutral schema registry mark.
- `open-webui.svg`: Open WebUI ships its mark only as a PNG inside an SVG, so the vector copy is from Lobe Icons,
  https://github.com/lobehub/lobe-icons, `packages/static-svg/icons/openwebui.svg`, commit
  05260484d9f4de68f90cc87a634ae68fa4043efd (MIT). Open WebUI is a trademark of its owner.
- `microsoft-teams.svg` and `vscode.svg`: Simple Icons removed Microsoft's marks at Microsoft's request, so these are from
  SVG Logos, https://github.com/gilbarbara/logos, `logos/microsoft-teams.svg` and `logos/visual-studio-code.svg`, commit
  875d71c5a8e4aa90a33f8b3ea15b8945de9cc183 (CC0-1.0). Microsoft Teams and Visual Studio Code are trademarks of Microsoft
  Corporation; use them only to name the product, per Microsoft's trademark guidelines.

Added for issue #85, same process:

- `gateway-api.svg`: https://github.com/kubernetes-sigs/gateway-api, `site/static/images/logo/logo.svg`, tag v1.7.0,
  commit e26d183dbbc1bb782b78addbd26faba03955c152 (Apache-2.0 repository). Kubernetes Gateway API is a Kubernetes
  SIG Network project (CNCF); its logo is used under the Linux Foundation trademark usage guidelines
  (https://www.linuxfoundation.org/trademark-usage/). Its arrowheads are SVG markers, which `badges/vendor.py` keeps.

No badge: BuildKit (no logo), Syft and Grype (Anchore publishes them only as PNG), Infoblox (no public vector mark).
A badge must be vector and must not be redrawn, so these stay generic glyphs until a vector mark is published.

Use a logo only to name the project in a diagram; do not redraw or recolour it or use it in a way that suggests
endorsement. `badges/vendor.py` only removes metadata, inlines CSS, prefixes ids and crops.
