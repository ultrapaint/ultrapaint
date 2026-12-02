# ADR 0184: An element goes to the chat only when it is added, with its chat button or ⌘-click

Status: accepted, 2026-12-02. Amends 0018 (what goes with a prompt) and 0114 (the keys of the
innermost select). Follows 0086 (the selection's agent button) and 0074 (nothing is sent on its
own). Story: UP-320. Amended 2026-12-02 by
[0190](0190-s-click-adds-to-the-chat.md): the chat key is S held, the innermost select Alt, or ⌘
on a Mac and Ctrl elsewhere, and a Mac's Ctrl-click its menu.

## Context

With a chat open, whatever was selected went along with the next prompt without being attached:
the composer showed it as a dashed chip, "sent with the prompt as it is selected" (0018), and on
a board what was picked went the same way. A designer selects all the time for reasons that have
nothing to do with the chat, so the chip moved with every click and was always wrong about what
they meant to send. Adding on purpose was buried under the agent button's prompt field (0086), so
there was no quick way to collect a few elements into the open chat while moving across the
canvas.

## Decision

- **Only what is added goes with a prompt.** The selection, and a board's pick, no longer go along
  unattached: the dashed chip is gone, with the dismissals that took it out (`useImplicitChip`,
  `dismissChip`). A new chat's starters work on what is attached, or else on the page shown. The
  composer's Attach still offers **Attach <selection>**, and a board's pick is added with its own
  button (0045).
- **The chat button.** Under the agent's button on the selection's top-left edge, shown when it
  is (`chat-button`): a speech bubble with a plus in the selection's colour, filled while the
  pointer is on it. Pressed, it adds every selected element to the open chat as chips, or to a
  new chat when none is open (the chat panel shut or on its list), and opens the chat with nothing
  sent. Once every one of them is in the open chat it reads in, a check on a tint edged in the
  selection's colour, as the board's button reads attached; under the pointer it shows a cross and
  a press takes them back out. A selection only partly in adds the rest. The agent button's
  popover keeps its prompt and **Open "<chat>"**, and loses Add to and Remove from.
- **⌘-click on a Mac, Ctrl-click on Windows and Linux** (the chat key, `addsToChat`) does the same
  for the element a plain click would select there, not the innermost, and selects it; a second
  one takes it out. While the key is held over a canvas (`useChatKey`, ignoring typing and cleared
  on blur), the element under the pointer draws its chat button lit at its top-left
  (`HeldChatChrome`), with the cross for one already in; the one element selected lights its own.
  A press with the key that travels stays a free move (`holdsFree`) and adds nothing.
- **The innermost select moves off ⌘** (`deep`): Alt on every platform, and Ctrl on a Mac. A Mac
  sends Ctrl-click as a menu with the main button: that is a deep click there, opening no menu; a
  secondary click (the right button, two fingers) still opens it. Measuring with ⌥ (0131) keeps
  the innermost while Ctrl is held on a Mac.

## Consequences

- Nothing marks on the canvas the elements in the chat while they are neither selected nor under
  the pointer with ⌘ held; the composer's chips are the list.
- On Windows and Linux a deep click is Alt only. While frames are picked as wholes, a click with
  ⌘ or Ctrl still picks a frame or lets it go (0121), as before.
- The board's agent button and its ⌘ for a new chat are unchanged. On an app component's board a
  deep click takes the same keys, Alt or Ctrl on a Mac, and ⌘ adds nothing to the chat there.
- With several selected, ⌘ over one of them lights that element's own button, not the group's:
  a ⌘-click adds that one element.
