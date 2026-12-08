# Architecture decision records

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-studio-templates-split.md) | Studio and templates leave vibecode; the boundary with desktop and cloud | accepted |
| [0002](0002-host-seam-contract.md) | The host seam `/runtime/v1` is a contract (host-seam.json, HostClient, capabilities) | accepted |
| [0003](0003-ui8kit-solid-app-layer.md) | UI8Kit 3 for Solid and the contract rules for the app layer | accepted |
| [0004](0004-exceptions-markdown-codemirror-mermaid.md) | Exceptions: markdown, CodeMirror, mermaid | accepted |
| [0005](0005-tool-call-stream.md) | Tool calls in the chat: one normalized model, composite view, renderer registry | accepted |
| [0006](0006-preview-frame.md) | The preview frame is an exception (vendor-ui zone) | accepted |
| [0007](0007-settings-registry-theme-skins.md) | Settings as a section registry; Light / Dark / System and app skins | accepted |
| [0008](0008-editor-file-operations.md) | Editor file operations on the host seam (create, rename or move, copy, delete) | accepted |
| [0009](0009-harness-section.md) | Harness: the agent's instruction files, by level, in their own section | superseded |
| [0010](0010-project-menu-contributions.md) | Project toolbar menu as feature contributions | accepted |
| [0011](0011-content-editor.md) | Content editor for managed sites: EditorY, agent panel, suggestions | accepted |
| [0012](0012-site-graph.md) | Site graph for managed sites: graphology, ForceAtlas2 in a worker, Solid SVG | accepted |

Format: context, decision, consequences. A decision changes only by a new ADR that supersedes the old one.

The host's records (server, agents, editions, managed mode) are in
[vibechat-desktop](https://github.com/buildytech/vibechat-desktop/blob/main/docs/adr/README.md).
