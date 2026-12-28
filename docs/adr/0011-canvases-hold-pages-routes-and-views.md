# Canvases hold pages, routes and views

A project's designs are canvases; a canvas holds pages, each a design document named by its file,
with an optional route that the presentation serves and views that draw the same page at other
widths or in other themes. A page's identity is its file in its canvas, never its URL, so routes,
links and references survive renames.

## A canvas is a directory with its `canvas.json`

A directory holding a `canvas.json` is a canvas; while none exists below the designs directory, the
designs directory is itself the one canvas, `""`. `canvas.json` keeps the canvas's name, its frames,
its views, its `routes` and the nodes placed beside the pages. A canvas owns its pages and their
routes: a link is resolved only against the canvas it is in, and the same route can be a page in two
canvases (a wireframe and the finished screen).

`canvases.json` at the root keeps the list's order; a canvas it does not name comes after, by id. A
new canvas's id is its name made safe and numbered past what exists, and it never takes over an
existing directory, whose pages belong to a canvas already. The first canvas made beside the
implicit root gives the root a `canvas.json` of its own. Renaming changes only the name, so the
directory and every link into it stay.

Assets are shared: `assets/` at the root of the designs directory is every canvas's, and a canvas
may keep its own `assets/`, whose files take the place of shared ones of the same name, served by
the server's `/api/asset`. An image's `src` is `assets/<file>` either way. Uploads and Figma imports
go to the shared directory; a duplicated canvas takes its own assets along.

A canvas is duplicated whole, node ids kept (they are unique within a document), and pages are
copied or moved between canvases at the same routes, refused where the target serves one already.

## A page is its file, and its route is optional

A page is `<name>.page.json`, named after its name. The route it serves in its canvas's presentation
lives in `canvas.json`'s `routes`, keyed by the page's path. A page without one is a **draft**:
drawn and edited on the canvas like any other, never in the presentation. Most of what a canvas
holds is not an application's screen (a sketch, a second take).

Renaming a page moves its file and keeps its route; changing the route is its own action
(`pages.setRoute`, `set_page_url`). A duplicate serves no route; a page copied to another canvas
takes its route along. Two pages of a canvas never serve one route. A `canvas.json` without `routes`
predates this: each page serves the route its path names until the first change writes the routes
out, so nothing needs converting. Agents name a page by its route, or by its file when it has none.

## The editor's URL holds where the presentation is

`?canvas=<id>&route=<path>` is the truth of where the editor is (`apps/web/src/state/url.ts`): a
link pressed in a frame asks the editor, which writes its URL and redraws. So the browser's back and
forward are the presentation's, a state can be reloaded and shared, and the routes panel, the canvas
and the presentation cannot disagree. On the canvas, a link pressed in interact mode brings the
target page's frame into view instead of changing what the pressed frame shows. Route derivation and
matching are pure and live in `@ultrapaint/shared/route`, so server and editor agree.

## A link names a page file, and follows its page

A node's `link` is one string (`@ultrapaint/shared/link`): a page file of the canvas
(`pricing.page.json`, what the editor writes, reaching the page at whatever route it serves), a URL
(`/invoices/42`, the way to pass parameters), `back`, or another site. The page of a URL is found by
its path, a query and a place aside. Renaming a page rewrites the
links naming its file, and changing or removing its route rewrites links naming the old URL to name
the file, in the same undo step; a link that gives the route more than a page does, its parameters
(`/invoices/42`), a query or a place, names the new route, as the addresses components hold do (ADR
0015). Links are rewritten wherever a node has one, the layers an instance overrides and what a
system component's look puts in it included. A link picked to a draft asks for a route first, filled
in from its name. Deleting a page says how many links lead to it. Code written from a design turns a page-file
link into the route the page serves.

## A node reference lasts as long as the node

`/orders#c_8x2k1q` names a node of the page at `/orders`; a draft is named by its file
(`drafts.page.json#c_1`), a node beside the pages by `canvas#id`, and a canvas other than the only
one comes first (`marketing:/pricing#id`) (`@ultrapaint/shared/node-ref`). Node ids are kept in the
page file, so a reference outlives edits. The editor copies a reference or an **editor link**
(`?canvas=…&route=/orders&node=c_8x2k1q`, `page=` for a draft; `parseEditorLink`), which opens the
editor with the node selected and in view, and every MCP tool takes either where it takes a route or
a node id (ADR 0003). A link or reference to a pre-variations page variant opens its page with its
variations laid out (ADR 0021).

## A page's root is the screen's own container

A page's root (`type: "page"`) lays its children out as a column, or as a row when `direction` is
`"row"`, with its own fill, padding, gap and alignment, at least as tall as the screen. Selecting a
page is selecting its root: there is one selection, of nodes, and the page's menu is its root's. A
wrapper (a root holding one row or column as wide as itself, with nothing of its own but fill and
gap) folds into the root (design-document's `foldOps`), as one undo step; a child with a field the
root cannot take (a margin, a maximum width, a border) does not fold. A fold changes the design, so
an implemented page reads as changed.

## A page is drawn in views, and its values change at the design system's breakpoints

A node's fields can differ per breakpoint: `at` holds, per breakpoint name, the fields that differ
from it up (`"at": { "md": { "gap": "$spacing-6" } }`): box, stack and text fields, an instance's
`props`, `hidden`, `order`, and a stack's direction. `id`, `name`, `link`, `locked`, canvas position
and children cannot differ. The breakpoints are the design system's (`layout.breakpoints`),
Tailwind's by default, and the cascade is mobile-first, Tailwind's; there is no desktop-first
option. Agents may name only the design system's breakpoints.

A **view** is the same page drawn again beside its frame (`frames.<page>.views`), never a copy. A
frame resolves the tree at its width (`resolveAtBreakpoint`) and the renderer draws inline styles,
so the inspector and layers show the values the frame shows; container rules per document were
rejected as more machinery for the same result. A node on the canvas is drawn at the breakpoint its
own fixed width falls in, and its frame is as large as it is drawn there (`nodeFrameLayout`), a
height or a width set at that breakpoint included: the outline, the corners, the box round what is
picked, the snap lines and the marquee all read that frame. A width set at a breakpoint does not
choose another one, or the width would choose the breakpoint that chooses the width; variations
beside a node are drawn at the node's. While a corner is dragged the size it is held at wins over
the document's, and the width it is held at says its breakpoint, unless a breakpoint sets its
width: sizing changes that one, so its own goes on saying it. Once a page is drawn at more than one width
(`drawnAtWidths`), an edit lands at the breakpoint of the view it is made in; otherwise at the base,
except a field the frame shows from an `at`, edited where it comes from. The code generator writes
the breakpoints as Tailwind prefixes (`md:gap-6`, `max-md:flex-col`). A second page drawn for a
phone stays a page; folding it into views is design work, not a migration.

## A page has a theme of its own, and views in another

A page's theme is its own (`FrameLayout.theme`), else its canvas's (`defaults.theme`); a view's
(`FrameView.theme`) is its own, else its page's. One function answers it (`frameThemeOf`,
`packages/contracts/src/canvas-layout.ts`), used by the canvas, the presentation, variations and
pictures, so a frame is in one theme wherever it is drawn; a theme the design system lacks draws in
its default and is named struck through. A page that names none on a canvas that names none is drawn
in the design system's default, the first of its `themes` (`defaultTheme`). The preview resolves it
from the design system it draws with (`applyDefaults`), so nothing that asks for a drawing has to
name it; the default is `light` for a design system that names no themes, and where there is none.
The boards and the Library's pictures follow the same default. A view in a theme at the page's own
width does not make the page drawn in views for where edits land. A view's id names its theme
(`w390-dark`, `dark`, `viewIdFor`). The code is the same in every theme: the theme switches the
tokens' values, not the tree.

A page with no fill leaves its background to the application (ADR 0017), and the editor's **paper**
stands in for it: white in a light theme, whatever its `color-background`, and in a dark one that
theme's `color-background`, or the default look's where the design system has none. The preview,
which knows the theme it draws, paints it under a whole page (`onDarkPaper`, design-document's
`paper.ts`), so the canvas, the presentation, an animation and every picture have the same; the
document never holds it, a build's record of the page says no fill for it, and a node beside the
pages lies on what it lay on. A page's text that names no colour is in its canvas's own
(`defaults.color`), else in the `color-foreground` of the theme drawn, set on the element that has
the theme: a colour computed on the frame's root would be the default's. So is an element's in a
picture that lies on the theme's paper (the Library's, a drag's, a chat's). The variations of a part
of a page, laid out beside it, and those of a component's main tree, beside its board (ADR 0021), are
drawn in what the page or the board is drawn in, its theme included. In a dark theme they lie on that
paper, also where the page has a fill, since they are shown without what is behind them there; a fill
the canvas gives its pages (`defaults.fill`) is drawn over the paper. In a light theme they lie on
the editor's ground while the editor is light, and on that theme's white paper while it is dark,
where their dark text would be lost: the paper comes and goes with the editor's appearance. In either
theme, a text of theirs that names no colour is in the canvas's own, else in the theme's, as on the
page or the board. An element on the canvas by itself, and its variations, lie on the editor's
ground and keep the root's.
The default look has dark colours for a theme named `dark` alone; on the paper of
another dark theme (`midnight-dark`) they stand in for those the design system gives no value, and a
page with a fill there keeps the look's light ones. A page's PNG says either in its key only where
it changes the picture, so no other is drawn again.

`set_frame` takes views as strings (`"390 dark"`) because an object would cost the MCP tool budget
(ADR 0003), and views given as widths alone leave the themed views as they are (`sizeFrame`). The
server sends a picture's own theme (`ScreenshotRequest.theme`, `ownThemeOf`), the editor resolving
it. Export screens leave a themed view out (ADR 0008). DESIGN.md's themes line is drafted once and
is the authors' from then on (ADR 0014).

## A new frame never lies over another

Every placement (a copy, a page state, a page made with a frame, a page brought from another canvas)
is placed against the frames as the editor draws them, saved or not (contracts' `pinnedFrames`), and
a step that saves a frame also saves the pages with none where they are drawn, or a saved frame
would send them right. A page brought from another canvas keeps its place when it and its views
overlap nothing, and goes past everything when they would (`placeArrivals`). Overlap is
intersection, not `FRAME_GAP`: a person may place frames closer. Sizing a frame over another stays
unchecked here (ADR 0003).
