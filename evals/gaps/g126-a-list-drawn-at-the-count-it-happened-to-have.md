---
id: g126
title: A list drawn at the count it happened to have
kind: missed
status: open
found: 2026-12-02
source: the person, on a contact's record page designed with the skill outside this repository (gaps/g126/contact-record.png)
skill: [SKILL.md, references/states.md, references/kinds/table.md, references/review.md]
sections: []
---

**What happened.** The person, on a contact's page drawn with the skill: "There is no handling
for the amount of data, and this is a common flaw of designs also done by most designers. The
design looks good because you have THAT amount of things in the UI, but that does not take into
account the real amount of entries that tables or lists can have, including 0 elements or 1000.
This is something that should be thought of always when doing UIs." Its lists have no pages, no
endless scroll, no "See more", and nothing cut at a set amount.

The page has six lists. Only one has an edge: Record history, titled 23, shows the 5 most recent
and "Open full audit". The others are drawn whole, each count equal to the rows drawn: Role
assignments 4 (with a state filter and Assign role, so it grows), Company relationships 2,
External IDs 2, and Lifecycle's six events, which only grow. None is drawn or written for 0
(a contact new to the system has no roles and no relationships yet), for 1, or for a contact
that holds 40 roles across 15 companies. The agent bounded only the list whose count it set
higher than the rows it drew; a list whose count matched its rows read to it as finished.

**The skill now.** `SKILL.md`, States: "Draw the states the content implies: … a list (none, one,
the real count, ten times it)". The rule is in the core and was not applied to five of the six
lists. What a list does at ten times its count is only in `references/states.md`, "Lists show their
edge": "Enough rows, varied as real data is, to look like data, then what happens past them: it
scrolls, it pages, or it offers 'Show 12 more'." `references/kinds/table.md`, "Pagination and the
edge", says the same for a table. The Empty section draws "Each state … its own copy of the screen
or of the region that changes", and review row S1 asks for "empty, loading and error" of "a screen
with data". `SKILL.md` sends the agent to `states.md` "when you draw any state beyond the loaded
one", so an agent drawing only the loaded page never reads the edge rule, and no review row catches
a list drawn whole. The rules are written for the list that is the screen, so a short list on an
object's page (a record's roles, a project's members, an order's lines) is drawn at the count the
sample data happened to have, its empty and its crowded case left out.

**Proposed.** In `SKILL.md`, the list's line says what "ten times it" asks for (its empty state, and
past what fits a cap and the way to the rest), and `states.md` is read "when you draw a list or any
state beyond the loaded one". In `states.md`, before drawing a list or a table, name its range from
the domain: none, one, the usual, and the most it can reach (a contact's roles: 0 to about 50; its
changes: thousands). Then:

| The range reaches | The list |
| --- | --- |
| None | Its empty state in its place (S9), drawn on the page's empty copy: a new record shows every list empty at once |
| Past what fits at rest | A cap at rest, decided by the list's job: on an object's page the few that matter most, in the order that says which (the current, the most recent), then "All 48 roles" to the full list; as the screen's own list, pages or a scroll that loads more |
| Hundreds or more | Search or a filter in the list's header, beside its count |

The count beside a title is the total, not the rows drawn. Review row, States: "A list drawn
whole, its count equal to its rows, on data that grows" → "Its range: the cap and the way to the
rest, and its empty state".

**Test.** A fresh-brief round of object pages whose lists vary in size by the domain (a customer
with orders, a user with roles and devices, a project with members and runs, a supplier with
contracts): per list on each screen, scored from each brief's key, whether a list that can grow
shows a cap and a way to the rest, whether a list that can be empty has an empty state drawn or
specified, and whether a list reaching hundreds has search or a filter; the candidate against the
shipped skill (`candidates/list-range-1`). The tells and "needed but not in view" are counted too,
so the caps hide nothing the page needs.

**Result.**

- `g126`, decided (the person, 2026-12-02): measure `candidates/list-range-1` against the shipped skill on four new briefs (`fresh-range-customer`, `-user`, `-project`, `-supplier`: one object's page each, its lists from none today to thousands), 2 runs a version, Opus designing, each list scored from the brief's `range-key.json`; the round starts when the phone screens study ends, one lab job at a time.
