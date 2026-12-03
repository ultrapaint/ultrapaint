---
id: g126
title: A list drawn at the count it happened to have
kind: missed
status: done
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
- `fr-opus`, `fr-opus-lr1`: 2026-12-02, the shipped skill (main at d1fb5cb9) and `candidates/list-range-1` on the four `fresh-range-*` briefs, 2 runs each, Opus in Claude Code designing (quota 41% to 45%); each list scored from the brief's `range-key.json` by Opus reading the source and the pictures, blind to the version (`runs/fr-opus-vs-fr-opus-lr1/range-score-*.json`). Lists past what fits capped with a way to the rest: shipped 15 of 42, candidate 24 of 42. An empty state written for a list not empty today: 5 of 42, 15 of 42. A list empty today said so in its place: 8 of 8 each. Search or a filter on a list of hundreds: 2 of 14 each (the supplier's orders, in both). The count beside a title the total: 19 of 19 each. Needed but hidden by a cap: none. A new record's empty copy drawn: 0 of 8 each. Blind pairwise, both orders, Opus judging: candidate 4 (1 clear), shipped 1, 3 ties. Read: the candidate makes the page handle its range in code (`CONTACT_CAP = 4`, then "All 12 contacts"; "No notes yet. Notes added after calls show here."), but at the brief's counts the caps and the empty states do not fire, so its screenshots look like the shipped ones: what the person sees in a design is unchanged. The search line and the empty copy were not followed. The person decides in `decisions/g126-dec02`.
- `g126`, decided (the person, 2026-12-02, in the thread, on `decisions/g126-dec02`): not a control on every list. "I want that the UI stays minimal as much as possible", and "I don't want now that every table has a pagination if they just have one row". What the skill asks is awareness: before drawing a list, think how many items it can really hold (a clue in the codebase, the brief, or what the agent knows of the domain), see what that does to its container (a right column's contacts or call notes at ten would make the column scroll twice), and pick what happens past what fits from a set of moves: a hard cap with "See 7 other contacts" opening a page when the full list is big or a dialog when it is not, a light pagination, or the whole container switching to the list; "we can get slightly creative here", by the project, the kind of UI and its character. "You don't need to put something like it's obligatory", "but we need to be aware what to do if the list goes long". The set of moves is gathered from the reference designs; a crowded copy of the page is a way to test it, not a requirement; review checks it too. The next candidate, `list-range-2`, is written from this, its round measured with a count of lists given a control they did not need.
- `fr-opus-lr2`: 2026-12-02, `candidates/list-range-2` (each list's range held against its place, a way past what fits picked from a table of places, nothing added to a list whose most fits; the moves gathered from about 80 app screens and the phone study's notes) on the four `fresh-range-*` briefs, 2 runs, Opus in Claude Code designing (quota 48% to 49%). All 24 designs of the three versions rescored together, blind, by Opus reading the source and the pictures, with two new measures: a control added to a list whose most fits its place, and a list drawn crowded (`runs/fr-range-scores-2/`). Lists that outgrow their place capped with a way to the rest: shipped 15 of 38, list-range-1 24 of 38, list-range-2 23 of 37; the cap seen in the pictures 12, 12 and 11. An empty state written for a list not empty today: 5, 15 and 8 of 42. Search on a list of hundreds: 2, 3 and 1 of 14. A control on a list that fits: none in any version (0 of 50 each). A list drawn crowded: none. Blind pairwise: list-range-2 against shipped 4 to 4, against list-range-1 2 to 6, the reasons on each side about other things than lists (pills on every row, where a card sits), so read as noise between runs. Read: list-range-2 caps as list-range-1 does, and no version over-handles a small list on these briefs, so the guard costs nothing here and measures nothing; it writes fewer empty states, its empty-state line having moved to the section's end. `candidates/list-range-3` puts it back as its own step, before the place.
- `fr-opus-lr3`: 2026-12-02, `candidates/list-range-3` (list-range-2 with the empty state as its own step, before the place) on the four `fresh-range-*` briefs, 2 runs, Opus in Claude Code designing (quota about 50%). Rescored blind with the shipped and list-range-1 runs, which got the same numbers as in the second scoring (`runs/fr-range-scores-3/`). Lists that outgrow their place capped with a way to the rest: shipped 15 of 38, list-range-1 24 of 38, list-range-3 20 of 37. An empty state written for a list not empty today: 5, 15 and 18 of 42. A control on a list that fits: none. A list drawn crowded: none in 32 designs. One list-range-3 design rendered from its own code at today's counts, empty and crowded (`gaps/g126/lr3-customer-*.png`): contacts and addresses show four, then "See all 12 contacts"; each empty card says so in one line; the call notes, which reach hundreds, have no cap, and at 15 the main column runs twice the screen. Read: the rule caps and writes empty states, and adds nothing to a small list; what it misses is only found by looking at the page at its most, which no agent did. The person decides in `decisions/g126-dec02b`: ship `list-range-3`, and try a `list-range-4` whose agent renders its page at each list's most before finishing.
- Decision of 2026-12-03 (`decisions/g126-dec02b`): ship `list-range-3`, as the agent called it. Shipped in `SKILL.md`, States (a list: how many it can really hold, against its place), `references/states.md` ("Lists know their range", with its two Check rows), `references/kinds/table.md` (the edge only once a table can pass a page) and review row S12. The person, on the check at each list's most: "If it could help spot all the parts of the UI that needs to be capped or paginated or whatever, then do it and try it"; `candidates/list-range-4` adds it to step 5, measured next.
- `fr-opus-lr4`: 2026-12-03, `candidates/list-range-4` (list-range-3 with step 5 looking at the page with each list at its most, then empty, before finishing: swap the data, fix what runs long, put it back) on the four `fresh-range-*` briefs, 2 runs, Opus in Claude Code designing (quota 51% to 53%). Rescored blind with the shipped and list-range-3 runs, which got the same numbers as before (`runs/fr-range-scores-4/`). Lists that outgrow their place capped with a way to the rest: shipped 15 of 38, list-range-3 20 of 37, list-range-4 28 of 38. An empty state written for a list not empty today: 5, 18 and 23 of 42. A control on a list that fits: none. A list drawn crowded in what is handed over: none, as the step asks. Decision of 2026-12-03: shipped, as the person asked ("If it could help spot all the parts of the UI that needs to be capped … then do it and try it"), in `SKILL.md` step 5 and `references/states.md`.
