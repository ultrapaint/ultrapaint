# Architecture decision records

One record per area. Each says what holds today and is edited in place when a decision in its
area changes; a new record is for a new area. What earns a section, and what stays in its story,
is in `.agents/skills/up/DECISIONS.md` ("Writing an ADR").

| ADR | Area |
| --- | --- |
| [0001](0001-the-server-is-effect-services-with-one-module-per-concept.md) | The server is Effect services, and each concept has one module |
| [0002](0002-agents-run-through-acp-on-the-persons-prompt-alone.md) | Agents run through ACP, confined by the operating system, on the person's prompt alone |
| [0003](0003-the-editor-answers-agents-over-mcp.md) | The editor answers agents over MCP, the same tools for its own agents and for outside ones |
| [0004](0004-settings-and-state.md) | Settings are kept by whose they are: the project's in its file, the person's in their folder |
| [0005](0005-a-command-in-the-repository-and-a-desktop-app-around-it.md) | Ultrapaint is a command run in a project, and the desktop app is a shell around the same server and editor |
| [0006](0006-releases-ship-the-desktop-app-the-cask-and-the-npm-command.md) | A release ships the desktop app, the Homebrew cask and the npm command together |
| [0007](0007-a-first-run-just-starts-and-setup-is-suggested.md) | A first run just starts, and setup is suggested |
| [0008](0008-frames-are-drawn-in-the-editors-own-page.md) | Frames are drawn in the editor's own page |
| [0009](0009-designs-are-design-documents.md) | A design is a document of nodes that Ultrapaint owns, not the application's code |
| [0010](0010-html-comes-in-and-code-goes-out-by-fixed-rules.md) | HTML comes in and code goes out by fixed rules |
| [0011](0011-canvases-hold-pages-routes-and-views.md) | Canvases hold pages, routes and views |
| [0012](0012-the-presentation-plays-routes-and-motion.md) | The presentation clicks through routes, and Animations is where motion is designed |
| [0013](0013-the-design-system-holds-the-values-as-tokens.md) | The design system holds the values as tokens, and the code follows on export |
| [0014](0014-design-md-holds-what-the-product-chose.md) | DESIGN.md holds what the product chose, in the open format at the repository root |
| [0015](0015-components-system-and-app-and-their-instances.md) | Every component is a system component or an app component, and an instance is changed where it is placed |
| [0016](0016-the-editors-surfaces-one-rail-places-and-boards.md) | The editor is one canvas under floating cards, with one rail and boards shown in its place |
| [0017](0017-a-design-is-linked-to-its-code.md) | A design is linked to the code that implements it, and each side's changes are flagged |
| [0018](0018-the-designs-history-is-ultrapaints-own.md) | The designs' history is Ultrapaint's own, and git stands apart |
| [0019](0019-a-chat-is-a-thread-of-turn-cards.md) | A chat is a thread of turn cards |
| [0020](0020-designs-are-checked-and-reviewed-in-their-loop.md) | Designs are checked and reviewed inside their loop, and the findings go to the designer |
| [0021](0021-anything-has-variations.md) | Anything on the canvas has variations, one in use |
| [0022](0022-the-design-skill-is-a-core-and-its-references.md) | The design skill is a core and its references, written for any agent |
| [0023](0023-the-editors-type-and-faces.md) | The editor's type is set by semantic tokens alone, in three faces, and its controls are ui-sdk's |
| [0024](0024-editing-on-the-canvas.md) | The canvas shows the selection, and the inspector edits it |
| [0025](0025-a-figma-file-is-imported-as-design-documents.md) | A Figma file is imported by fixed rules, and its components are mapped by an agent |
| [0026](0026-work-lands-through-a-pull-request-from-a-worktree.md) | Work lands through a pull request from a worktree of its own |
| [0027](0027-a-vector-is-svg-paths-in-the-document.md) | A vector is SVG paths in the document, drawn, edited and combined by the editor |
| [0028](0028-sources-and-storages.md) | The project's designs, code and references are sources, each kept by a storage provider |
