# ADR 0197: A component says how the product uses it

Status: accepted, 2026-12-03. Follows 0041 (components), 0042 (the description's home), 0054 (a
screen adds the component the system lacks), 0122 (agents change components through handoff),
0194 (patterns).

## Context

A component's file says what it is (its description) and how it is built; its behaviour notes say
what it does when touched. Nothing says when the product reaches for it rather than its
neighbour: a Badge or a Tag, a Dialog or a Sheet, which Button variant is the default. Agents pick
by name and look, so the same job ends up done by two components. Agents pick a component better from short lines they look up when placing it: when the product
reaches for it, when it does not and what instead, and what it does unless told. A new component
starts by asking whether one already exists.

## Decision

- **Usage** is a component's optional `usage` in its file's envelope (contracts' `ComponentUsage`):
  `use`, the jobs the product reaches for it for; `avoid`, the ones it does not, each naming what
  instead; `defaults`, what it does unless told. Each a list of short lines; empty lists are left
  out, and a usage with none is removed.
- **Read when placing.** `get_component` returns it with the props and variants, so an agent reads
  it before placing the component.
- **Written by an agent.** A `setUsage` component change saves it whole (`handoff`'s "change",
  undo step "Say how <Name> is used"; or the file, for file-based agents). `/init` writes it in its
  eighth step for the components the product uses most, and `/usage [component]` on its own, from
  how the screens use them, asking the person only what they cannot see.
- **Shown.** A component's inspector, a system component's and an app component's, has a Usage
  section before Used in: its three lists, or what usage is and **Write with an agent**, a prompt
  drafted for the person to send (ADR 0074); with usage, a Change with an agent action.
- **Before a new component.** The skill's gap g159 asks that an agent name the closest component
  the system has, and why none fits, before making one; it goes through the lab, not straight into
  the skill.

## Consequences

- Usage is as good as the agent that wrote it; review sees it only through the pages.
- A component without usage behaves as before.
