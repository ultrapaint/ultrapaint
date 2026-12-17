# The page

What goes in each section of [`page.html`](./page.html), and how much. The sections are fixed, in a fixed order, so a user who has read one recap knows where to look in the next. What varies is the content, and the picture most of all.

**The budget**: the header and the TL;DR tell the user in 30 seconds what the branch does and whether it is what they asked for; the whole page reads in three minutes. Detail the user would act on stays. Detail that only shows work was done — the process, the dead ends, the files a rename touched — goes to **Every file** or nowhere.

## Sections

### Header

- **Title** — the issue's title, read from the tracker. With no issue, the change in a few words.
- **Eyebrow** — the branch and its base; the issue as a link with its key, or "No issue"; and the commit the page describes — "working tree on `<sha>`" when the change is not committed yet.
- **Stats** — the files changed and the lines added and removed, new files included; the bar's two `flex` values are the two counts.
- **Gates** — the route's gates in order, each with its state now and a few words: **Tests** (the new tests and whether all are green), **Check** (the **Scoped check**), **You are here** — this page — then **Proof** and **Review**, "Not yet". A gate that failed is `failed`, with what failed: the page shows the branch as it is. Typed alone on a finished branch, the gates that ran are `done` and **You are here** goes last.

### TL;DR

Two sentences at most: what a person can now do, or what no longer goes wrong, in the story's words. The second sentence, when there is one, is the part the user most needs before reading on: a call that went against the story, a story not covered, a gate that failed.

### 01 What changed

Three to seven bullets, one behaviour each, in the order a user meets them. A bullet is a line, never a paragraph, and ends with the file that carries it. Write behaviour — "an expired invite link now shows the request-a-new-one page" — never mechanics: "added `isExpired` check to `InviteController`" is what the file list is for.

### 02 The picture

The smallest picture that shows the change's shape — the table in `/up-to-pr`'s [`PICTURES.md`](../up-to-pr/PICTURES.md) picks it — and one or two at most. The page can show what a PR body cannot:

- **Before and after**, side by side in a `.pair` of two `.pane`s — two screenshots of a screen that changed, two outputs of a command, two call trees.
- **A Mermaid diagram**, when the point is how parts talk over time or what calls what. Uncomment the Mermaid script in the head.
- **A screenshot**, where the change is visual and the environment can take one: save it beside the page and reference it by file name.

Inside a `<pre>`, wrap a line that is new in `<ins>` and one that is gone in `<del>`. The caption says in one line what to notice. A change with nothing structural to show — a copy fix, a constant, a one-line guard — has no picture: remove the section, and number the rest in order.

### 03 Stories and their tests

One row per numbered user story, from `/up-implement` § 4's coverage map: the story shortened to its point, the test that covers it (file, then the test's name), and its state as a pill: `green`, `red` **not covered** with the reason in the row, or a plain pill **by hand**. The side line counts them. With no numbered stories — a bug, a refactor — one row per acceptance line or expected behaviour.

### 04 Calls made for you

The section that keeps the user in the loop: every **open question** ([Vocabulary](../up/VOCABULARY.md#open-question)) the work raised — each call made on the user's behalf, and each left to them. One `.call` box each: the call as its heading, then **Why** — the alternative and why this one — and **Reverse** — what it takes to go the other way. The side line counts them. A sibling, a security gap, a mismatch with the story or its label, and a part of the story the work leaves out are calls too.

Always present. With none, one line: "None — the story settled every call." That line is information: it tells the user nothing was decided for them.

### 05 Where to look

One to three places, the ones a reviewer with five minutes should read: the decision least sure of, the code that carries the risk, the part that surprised you. Each is an `.look` card: a heading naming what the place does, its `file:line`, one sentence on why it deserves the read, and the hunk — 20 lines at most, cut to the lines that matter, with `@@` marking a cut.

In the `<pre>`, each line is its own element: `<ins>` for an added line, `<del>` for a removed one, `<span>` for context, `<span class="hunk">` for a hunk header. Escape `<`, `>` and `&` in code.

### 06 Left out

What the branch does not do that a reader might expect it to: a story or a part of one deferred, which is also a call under **Calls made for you**; a stub or a TODO; a finding **found in passing** ([Vocabulary](../up/VOCABULARY.md#found-in-passing)); a **small fix** that rides along; a manual check still to do. One line each.

Always present. With nothing, one line: "Nothing — the branch does all the story asks."

### 07 Every file

Every changed file, new ones included, grouped by area — a package, a layer, then tests — each with its lines added and removed and one line on why it changed. A file the page cannot explain in a line is one to look at again before writing **Where to look**.

### Footer

The date, the commit the page was written from, and that it was written before the proof and the review — so a user reading it later knows what it had not seen yet.

## Writing

- **From the diff.** Every claim on the page maps to a hunk, and every hunk that changes behaviour maps to a claim.
- **The domain's words**, from the glossary (`/up`'s [`DECISIONS.md`](../up/DECISIONS.md)), and the story's names for its people and things.
- **Numbers over adjectives.** "4 new tests, 1 changed" says what "thoroughly tested" only claims.
- **The change, not the work.** The page says what the branch does, never how the agent got there: "First I explored…" is the chat's, and the chat already has it.
- **Plain, flat statements.** A feature is described, not praised; a risk is named, not softened.
- **Self-contained.** Styles inline as the template has them; the only fetch is Mermaid, and only when the page draws one. Screenshots sit beside the page.
