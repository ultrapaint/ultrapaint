# ADR 0190: S-click adds to the chat, and ⌘-click on a Mac selects the innermost

Status: accepted, 2026-12-02. Amends 0184 (the chat key and the innermost select's keys). Follows
0114 (the innermost select) and 0131 (⌥ measures).

## Context

0184 made ⌘-click on a Mac, Ctrl-click elsewhere, add an element to the chat, and moved the
innermost select to Alt, and to Ctrl on a Mac. On a Mac, Ctrl-click opened the editor's menu
instead, and the innermost select seemed not to work at all.

The cause was the platform test. Chromium, and so the desktop app, names a Mac `macOS` in
`navigator.userAgentData.platform`, and `isMac` matched it against `/Mac/` with its case. Every
Chromium on a Mac was taken for Windows: Ctrl became the chat key there, a Mac sends Ctrl-click as
a menu, and the menu opened. Shortcut labels read `Ctrl+…` on a Mac too.

Ctrl-click on a Mac is the system's secondary click. A key the editor gives it is lost wherever a
handler misses the menu event, and it fights the person's habit. ⌥ already measures (0131) and
selects the innermost, so it cannot be the chat key without one of the two moving.

## Decision

- **Holding S adds to the chat, on every platform** (`addsToChat`, `useChatKey`). A click with S
  held does what 0184's ⌘-click did: it adds what a plain click picks to the open chat, or to a
  new one when none is open, selects it, and a second one takes it out. While S is held over a
  canvas, the element under the pointer draws its chat button lit. S counts as held only when
  pressed alone (no ⌘, Ctrl or Alt), outside a field or a text being edited, matched by where it
  sits (`KeyS`). The tooltip reads `S-click`. No command takes S.
- **The innermost select is Alt everywhere, and ⌘ on a Mac or Ctrl elsewhere** (`deep`), as
  0114 had it.
- **A Mac's Ctrl-click opens the menu**, as a right-click does. The editor no longer intercepts
  it.
- **A Mac is known by its name in any case** (`namesMac`): `macOS`, `MacIntel`, `iPad`.
- While frames are picked as wholes, an S-click still adds to the chat; Shift, ⌘ or Ctrl pick a
  frame (0121) as before.

## Consequences

- A press with S held that travels is a plain drag. ⌘ or Ctrl held keeps a drag free of snapping
  (`holdsFree`), unchanged.
- Holding ⌥ still measures to the innermost node, which an ⌥-click selects.
- On a Mac in Chromium, labels now read `⌘`, and chords written for a Mac (`{ mac, other }`) take
  effect.
