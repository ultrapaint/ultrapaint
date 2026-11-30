# ADR 0063: The design chat runs the method, and the person sets how much review it gets

Status: accepted, 2026-11-06; amended the same day by the lab (the lighter review, below); a refused model passed over with UP-222, a page with no picture reviewed for what its document shows with UP-221, a change that sets a rule of the product carried past the page in view with UP-247, and a review of more than five pages given to each model in parts with UP-249 (see "As built"); what a review model gives, and the closing round, amended by [0172](0172-a-review-spends-on-what-can-reach-the-designer.md). Builds on 0060 (the council) and 0061 (checks before reviews), and
replaces the editor part of `docs/plans/PLAN-review-loop.md` phase 5. Plan:
`docs/plans/done/PLAN-design-chat.md`, mocks in `docs/plans/done/design-chat/`.

> Amended by [0098](0098-anything-has-variations-and-page-variants-fold-into-them.md), 2026-11-16: the review loop never runs on a Variations turn.

> Amended by [0151](0151-a-review-round-waits-for-the-answers.md), 2026-11-26: a round waits
> while a question of the turn waits for the answers, and the chat's questions go to the question
> tool before the turn ends, never into its last message.

> Amended by [0157](0157-the-person-decides-a-decline-the-page-shows.md), 2026-11-27: a review
> model's finding the designer would decline while the page keeps what it says is wrong is put
> to the person on the question tool first, and the reply says who decided each decline.

> Amended by [0159](0159-the-review-models-keep-to-the-whole-request.md), 2026-11-27: the request a
> review model keeps to is what the person said since the thread's brief, not their last prompt.

> Amended by [0171](0171-a-review-round-judges-what-the-turns-changed.md), 2026-11-30: a round
> looks at the pages whose tree the turns changed, a page only moved, renamed or copied left out,
> is told the nodes they touched, and the fixes the designer made on its pages before.

> Amended by [0066](0066-findings-are-kept-by-the-person-and-triaged-into-gaps.md), 2026-11-06:
> keeping the findings is the person's choice, in their profile (Settings › Preferences › Keep
> findings) and for every project, where this kept it in the project's `review` settings; a
> project's `review.findingsLog` still turns it on.

## Context

ADR 0060 and 0061 decided how a design should be made: an outline, checks at each edit, a review
by the models the person picks, until they approve. None of it reached the editor: a design chat
was an agent's transcript with a mode picker and a model picker, and no review unless the agent
started one, which Claude skipped in 6 of 6 runs (gap p08). The person reviewed the chat's
redesign in four rounds of mocks and chose the names and controls below.

## Decision

1. **Names.** On screen the council is the **review models** and signing off is **approving**;
   the code and docs use the same names (`reviewModels`, `approval`), the lab's `--reviewers` and
   `--sign-off` flags staying as they are.
2. **Levels.** A **review level** names the usual review: Off (no review), Quick (the first
   review model reviews each round and approves alone), Standard (the models take turns, all
   approve: ADR 0061's defaults), Thorough (all of them every round). Any other combination, or a
   goal, is Custom (contracts' `levelOf`, `withLevel`). Standard is re-measured with step 4 of
   the review-loop plan.
3. **A review model** is an agent, one of its models and its effort (`ReviewModel`), in the order
   they take turns. None chosen, the strongest model of each agent signed in reviews.
4. **Where they are set.** Settings › Agents › Review holds the level and the review models,
   kept in the project's `ultrapaint.config.json` under `review` and shared (the findings log
   moved to the person's profile, ADR 0066);
   Custom adds Each round, Approval and Goal. The composer's **Review chip** sets this design's
   own level (`Thread.review`, over the project's field by field), a stepped slider in a popover.
   The user layer of ADR 0061 waits.
5. **The review runs itself.** When a design turn that changed pages ends, the editor's review
   loop pictures them and asks the round's review models, each a fresh agent session that can
   only look: the repository read-only, every file, terminal and permission request refused. Each
   answers with findings and approval; the score is contracts' `review`. The thread is
   `reviewing` meanwhile; Stop stops it. Unless the review ends, the findings go to the designer
   as its next prompt, marked as the review's (`review` on the user item), and it fixes each or
   declines it with its reason. Each round is a `review` item in the transcript. A model that
   doesn't answer in five minutes has no score, and the next model in turn takes the round.
6. **The model menu** holds the agent, model, effort and the permission mode (Permissions); the
   mode's icon stays in its trigger. **New chats** in Settings › Agents sets the agent, model,
   effort and permissions a chat starts with, for this project on this computer.
7. **The chat reads like an assistant at work**: the plan said once; a run card for Outline,
   Build and Review, drawn from what the transcript holds (the agent's plan, its tool calls, the
   review items), no tool added; the end says where the result is, what might be unexpected,
   what wasn't checked, and asks one question at a time. The briefing tells a design thread so.
8. A settings section that applies at once says nothing of it: its footer is Done.

## Consequences

- A design turn costs at least one more agent session per round; Off is there, marked not
  recommended.
- Reviewers see what the editor pictures and the page's document, not the repository's other
  files; a check that needs the code waits for the checks at each edit (ADR 0061).
- The run card's Outline step shows only when the agent writes one, until the skill's outline
  step ships (review-loop plan, phase 4).

## Amended: the lighter review (2026-11-06)

In the lab (`~/Code/ultrapaint-data/runs/chat-compare/summary.md`), Codex designed three screens
without review and with Standard as first built (Opus and GPT-6.1-Sol in turn, fresh looks, six
rounds at most). With review, a panel of fresh reviewers (GPT-6.1-Sol and Grok 4.7) still found
36.3 problems a screen against 33.3 without, at 7× the time and 6× the tokens; no review ended
approved, each fresh look finding 2–4 new majors once the last were fixed. The person chose a
lighter review:

- Only blockers and majors go to the designer; minor findings and nits stay in the round, for the
  person to see. A review model with none to send approves.
- Round 1 is a first look by the round's model (in turn). Round 2 is a second look, by every review
  model when all are to approve, else by the first look's: told what the designer was sent, it
  gives back only what isn't fixed and any new blocker.
- Two rounds at most (contracts' `MAX_ROUNDS`). At the cap, blockers and majors left are sent once
  more and the review ends there.
- A finding the states of one screen share is given once, naming its pages.

The levels keep their names: Quick (the first model looks, then checks the fixes), Standard (one
model looks, in turn; then all check the fixes), Thorough (all look, then all check).

## As built

- **A model the account refuses is passed over** (UP-222). A review model whose agent says why it
  can't review shows that error on its line of the round, in the agent's words; "Its answer
  couldn't be read" is said only of an answer that came and isn't the asked JSON. Codex says a
  failed turn as an ended one, its error as text after its thread's status turns to a system
  error (codex-acp 2.2.2), and the reviewer reads it as the error. With no review models chosen,
  a model the agent says the account can't use (not supported, not found, no access) is passed
  over for the server's session: its agent's next model reviews in its place, in that round and
  from then on, and each round lists the passed-over model with "Passed over:" and the error. An
  agent with no model left drops out. A model the person chose is never swapped: it shows its
  error each round. A restart tries the strongest model again, and so does signing the agent in
  from Settings › Agents or the review models' picker, which tells the server (`agents.signedIn`):
  another account may have the model. A sign-in in a terminal is not seen; a restart covers it.
- **A second look is told what is true of the first** (UP-224). "Told what the designer was sent"
  takes in what it answered: the findings it fixed are listed to check, as before, and those it
  declined follow, each with its reason ("Declined by the user" when the person kept it). A
  declined one comes back only as a blocker, its title kept and its `problem` saying why the
  reason doesn't hold; given back as anything less, the decline stands and the designer isn't
  sent it again. That is the second look's protocol, which the server's prompt keeps (ADR 0111):
  of what the designer didn't leave open it keeps only blockers, as it did before. With nothing fixed or declined (the closing round after a satisfied first look),
  every model is told "A first look found nothing the designer had to fix", the first look's own
  included: no model is told another looked first.
- **A page with no picture is reviewed for what its document shows** (UP-221). When the editor
  draws no picture of a page (no editor open, or one that couldn't), the round goes ahead from
  its document rather than wait: waiting would hold the designer's turn on the person reloading,
  and a review put off to the next turn waits on a prompt only the person sends (ADR 0074). The
  review model is told to judge what the document shows for certain (its words, states,
  components, labels, the colour values a contrast is computed from) and to give how the page
  looks at most as minor. Its answer is read that way: a finding in a category of how a page looks
  (contracts' `VISUAL_CATEGORIES`, `picture` among them) on such a page counts as minor, so it
  stays in the round and is never sent, and the score is computed from what is kept. The round
  lists those pages with why (`withoutPictures`), its card says "Reviewed without pictures", the
  designer's findings prompt names them, and the findings log marks each such finding
  `withoutPicture` (ADR 0066).
- **A change that sets a rule of the product goes on every page that has it** (UP-247). The
  briefing's "How you work in this chat" tells a design thread told the design skills (and one
  told them later, `skillsOn`) that a change setting a rule of the product rather than of one
  screen (a content width, what a colour is for, a control every page's header carries) goes on
  every page and state of the canvas that has the same thing, found with `read_page`'s `match`
  and no `route` where it has the editor's tools and in the canvas's page files where it has not
  (`AgentWays.findShared`, with where each page's variations are listed). A change asked for one
  page stays there, and a doubt between the two goes to the question tool first. A variation not
  in use is left as it is unless the user asked for it: the tools can change one by its name
  (ADR 0167), but carrying a rule into the variations nobody asked about is a decision of its own.
  The closing message names the pages, states and variations left, and why. The design skill already says what the result must be (one action has one place across
  screens); this is the chat's way of working, which the briefing owns. A chat with no design
  skill is told nothing of it (ADR 0095).
- **A review of many pages is given to each model in parts** (UP-249). Every page of a round in one
  prompt had a model lose its whole score to the five minutes on reviews of 7 to 15 pages, never
  on five or fewer. A round of more than five pages is given to each model in parts of at most
  five, cut in the round's order (which keeps a screen's states mostly side by side; nothing in the
  page files says which pages are one screen's), each a session of its own with its own five
  minutes, one after another, so a model still has one session at a time. Each part is told the
  findings and fixes asked for before on its own pages. The parts' answers are merged as the
  model's one answer: one line, one score from the parts that answered, and a problem two parts
  share is one finding, as one two pages share is (`mergeFound`). A part that fails leaves its
  pages out of the score, as a page the model said nothing of is, and the line, keeping its score,
  says "Didn't review" and those pages, with the failure as a model's error is said
  (`RoundReviewer.unreviewed`). A model whose
  every part failed has no score and hands the round on, as before; a refusal of the model stops
  its other parts. A round of five pages or fewer is one prompt, as before.
