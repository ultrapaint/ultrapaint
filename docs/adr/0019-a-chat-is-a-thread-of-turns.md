# A chat is a thread of turns

A chat is the editor's view of a thread with an agent (ADR 0002): a list of chats, a transcript
drawn turn by turn, a composer with its queue and attachments, and the marks an agent's work
leaves on the canvas. The editor draws the chat from its own components, not from the agent's
output, with every step one click away.

## An agent at work is paint in the person's accent

The canvas has one colour per meaning: blue (`--selection`) for a plain element, purple
(`--component`) for a component, the person's own accent (`--agent`) for an agent, and an orange-red
(`--measure`) for measuring (ADR 0024). An agent works for the person, so its work has their colour,
and it is shown one way wherever it shows: watercolour that falls in drops, spreads and dries
(`components/work-paint.tsx`).

| Moment | What moves |
| --- | --- |
| Nothing runs, or the pointer passes | Nothing |
| A message is sent | One drop, on Send, that floods the message box |
| The agent works | Drop after drop on the message box and on what it changes on the canvas, each on its own spot; as an icon in the chat, the list of chats and the frame's label, a drop that fills from its foot |
| Its change lands | One drop in the element's middle that floods it and fades out just past its edge; the paint dries in 1.4s |
| It asks, or is stopping | Nothing in the message box; the chat says which |

Paint has no direction: nothing crosses an element from side to side or at a slant, which over a
page of text reads as a glare and pulls the eye along.

The message box's paint leaves while the person types. `--agent` is the accent held at a middle
lightness, so that it shows on a white page and on a black one with white words on it; `--working` is the
accent as it reads on a panel. On the default colours both are near the selection's blue: the paint
and the tag with the agent's name tell them apart. An agent's brand colour is never used; every
agent's mark is drawn in the colour of the text beside it, and the tag names it.

## An agent's work shows on the elements it changes

`apply_operations` called from a thread publishes `agent.edited` with the nodes it touched
(`touchedBy`), and `focus` takes `nodes` and `action` to say what the agent is about to change. The
canvas outlines those nodes in `--agent` with the agent's name and action on the first one's edge, draws
text and images announced but not yet changed as skeletons, and says "Changed" for a moment when the
turn ends, as its paint dries.

Whether the paint moves is the person's **Agents at work** (`agentsAtWork` in `Preferences`,
Appearance › Motion): **Animated** (the default) or **Calm**. It moves only under Animated with
motion not reduced (`agentSweeps`, `useAgentSweeps`); otherwise it lies still and faint, and
sending shows nothing. `WorkPaint` decides in code, not in the stylesheet, so Calm leaves out what
would move and never shows a drop stopped as it spreads. A drop is a mask (`paint/drop.svg`) that moves by
scale and opacity alone (ADR 0008).

## A chat shows a turn as its prompt, one line and the agent's last message

A turn is a prompt of the person's and all that came of it up to their next
(`apps/web/src/lib/thread-turns.ts`). The prompt is a bubble at the right, the pictures sent with
it over it as themselves, each opening large (`PictureViewer`), and what else it named as chips; everything of the agent's stands on the chat's own ground, with no card and no avatar on
either side. While the agent works, the turn ends in one line: the drop that fills, what it does now
in words a light passes through, and for how long. The line opens the steps done so far, and once
the turn is over stands above the answer as "Took 5m · 9 steps · review 88–90", opening to one line per
tool call in words, then the review's rounds. The time runs from the prompt to the end, the person's
own time to answer included, so it says what the turn took and not how long the agent worked. A review that ended short of what it was for has a
line of its own, which says why. The run's progress and the chats the agent started are drawn only
when the turn has them. **Show every step** (`everyStep`, a preference kept in the browser) draws the
transcript as the agent reported it.

What can be done with a message is icons under it, with the time it was sent or received: under the
latest answer always, under any other with the pointer or the focus on it (`message-actions`). Their
room is kept, so nothing moves. They are the same with every step shown. The pages changed are one of those actions, not a line of text.

**A turn that failed says why and offers the way on** (`TurnFailed`). The agent's error is in view
when it is short and under Details when it is not, and one button follows from what the turn had
done (`afterFailure`): **Go on** where the agent had begun, **Try again** where it had done nothing,
and **Edit and send again** where that prompt had attachments: its text and its pictures go back to
the composer, where the person attaches the rest again, which the transcript only names. Nothing is
sent until the person presses (ADR 0002).

**A question stays where it was asked.** Its card stands in the transcript where the agent
asked, what it did before above and what it does after below, one question at a time, with a row for an answer in the person's own words, Skip, and Send; the composer under it stays
free, and a message sent instead of an answer goes to the agent and lets its turn go on (ADR 0003), but for a
number alone, which names a row of the card, as it does in the card (`pick-by-number`).
Answered or ended, the questions become a record in the same place, each with its answer. Answers
that may not have reached the agent (`undelivered`) say so and ask the person to repeat them. When
the questions lapse unanswered, `ask_user` tells the agent to carry on with its own choices, say
each in a line, and not write the questions out.

**A permission stands in the question's frame.** What the agent wants to do, why in its own
sentence, the command or the input by itself (`permissionDetail`), then every answer at rest, the
one that allows it once last and primary. A long command is cut at its foot and opens whole with
**Show all**, as it is what the person allows. Answered or lapsed, it is one line: what was asked and
what came of it. While a card holds the turn (`waitsForPerson`) the paint leaves the message box, and
its placeholder points at the card: it is the person the chat waits for.

Rejected: the open question over the composer, which hid what it was about and held the composer
until it was answered.

## A chat chooses its own design skills

**Skills** and **Review** are rows of the composer's model menu, each with its value and a menu of
its own, as they are set once and not at every prompt. A chat that has other skills or another
review than its project says which beside Attach (`ChangedSkills`, `ChangedReview`), and that opens
the same menu; one that has the project's says nothing. What a prompt makes is read from its words
(ADR 0021). A chat's skills are `Thread.skills` (`threads.setSkills`): `ultrapaint` and project
skills by their files; null, or a choice equal to the project's defaults, is the defaults. The briefing tells exactly the chosen
skills, and a change after it went out leads the next prompt with a note (`Thread.toldSkills` is
what was told). **No skills** is briefed as a chat told no design method, and sets the chat's
review to Off; picking a skill again gives the review back to the project. A chat that writes code
has neither.

Rejected: a tray under the composer with both always in view, which said the project's own defaults
in every chat.

## A chat's row is its title, its state and the words that state turns on

A row has two lines (`chat-row.tsx`). The first is the title and, at its right, a mark for the
chat's state and its age, or while it works the time since the person's last prompt
(`summary.since`). The mark is the most urgent state (`rowState`): your turn, not responding
(ADR 0002), working or reviewing, stopped until opened, done until opened; its name is said to a
screen reader. A chat with none of them has its age alone and a quieter title.

The second line is what the person would open the chat to read: the question, on up to
three lines; why it stopped; an unsent draft; what the agent does now; else its last line. It is
empty where it would only say the title again. The page the chat works on stands at its right, with
the layer in its tooltip, on every row but one that asks: the question has its room. With the pointer or the focus on the row, its actions take the mark's
place, so no words are covered. By state, the chats that ask for the person come first, then those not responding, then those that
stopped, then the rest by age. Search finds a chat by the agent's last line, shown or not.

**A settled chat is put aside and comes back when it needs the person.** Its row is its title and
its age alone. `Thread.settledAt` is set
by `threads.settle` and cleared by a prompt sent to the chat, a question or permission card, or a
failed turn; nothing settles a chat on its own. Settling and renaming (`threads.rename`, which sets
`named` so the agent's suggested titles leave it) keep `updatedAt` (`ThreadStore.update` with `news:
false`), so the row neither moves nor reads Done; every change moves `changedAt`, which is what
tells the later of two copies of a thread. How the list groups is the person's **Group chats**
(`chatGrouping`, in `profile.json`, ADR 0004): By state (the default), By day, By page or None,
Settled last in each.

## A chat follows its thread by sequence, and a request sent again acts once

`ThreadStore` numbers every change to a thread (its `sequence`, kept in its file) and tells a change
in the same step it numbers it. The editor follows only the thread open in the chat
(`threads.follow`): given `afterSequence`, the stream sends the changes after it while the store
still holds them all (the last 128 since the server started, up to 1 MB), else a `snapshot`; then
`synchronized` and each change live. It subscribes before it reads, so nothing falls between. The
editor drops a change at or below the last it `applied`. Other threads take the `agent` events for
their list rows and are put right by a snapshot when opened. A list read keeps a row whose
`updatedAt` is newer, so a reconnect never takes a status back.

Numbers belong to a server's run (`run`): a server killed outright loses up to a quarter second of
changes and reuses their numbers, so a resume from another run always gets a snapshot. A request
that changes a thread (`commandRequests`) carries a command id the editor made, is resent with it
after a dropped socket, and `ThreadSessions.command` answers a repeat with the first result, keeping
the last 256 in memory: after a restart a resent request acts again. An event log in SQLite was
considered; the per-thread JSON files stay.

## A queued prompt is sent now, edited or reordered

A prompt sent while the agent works waits in the thread's `queued` list, docked on the
composer's top edge: a line each, cut short, its first picture and how many more before its words, with Send now, Edit and Remove, in the order the person
drags them (`threads.moveQueued`); past three it folds to the first two and any being edited. A prompt on its way to the agent reads
**Sent**, one open in a composer **Editing**. The transcript holds only
what was sent. The turn's end sends the first, unless the turn was stopped or failed, or a prompt is being edited.

**Send now** (`threads.sendQueued`, `ThreadSession.sendNow`) steers when a turn runs: the prompt
goes into it through ACP's `_session/steering`, for an agent whose `initialize` says it steers,
delivered only once no tool call of the turn is running (`Turn.stepEnded`), so nothing in flight is
cut off. Until delivered it heads the queue marked `steering`, then joins its turn as a user item
marked `steer`. An agent that does not steer has its turn stopped and the prompt starts the next; a
running review round stops and the prompt goes to the designer instead; with no turn running it
starts one. While the agent works, Enter sends now and ⌘Enter queues (`followUp: "steer" |
"queue"`), swappable in settings.

Editing happens in the composer (`threads.editQueued`: `start`, `save`, `cancel`), and a prompt
being edited holds the whole queue, one edit per thread; a restart lets every edit and waiting steer
go (`queueAtRest`), and a stop read off the transcript still holds it (`heldAtStart`). A steer is a
prompt the person sent: `agent.steer` is listed beside `agent.prompt` in the guard of ADR 0002.

## Files from disk reach the agent as pictures or as text

A file from disk is a picture (any `image/*`) or text (UTF-8 without a NUL, whatever its name says),
read in the editor (`attach-files`) and sent in the prompt: text as a block naming the file, which
every agent over ACP takes. Anything else (a PDF, a document) is refused
with what to do instead: put it in the project's folder and name it, where the agent reads it with
its own tools. Limits: 100 KB a text file (`TEXT_ATTACHMENT_LIMIT`, checked again on the wire), 200
KB of text and 10 pictures a prompt, 50 MB a picture read.

**A sent picture is kept with its chat.** The transcript names what a prompt carried, and a
picture's name says nothing of it, so the pictures sent are kept as files in the state directory
(`sent-pictures/<chat>`, `SentPictures`), and the prompt's item says which attachment each is
(`pictures`). They are named by what they hold: one sent twice is one file, and the address the
editor draws it from (`GET /api/sent-picture`) can be cached for good. They stay out of the
thread's own file, which every editor on the chat reads whole. Deleting the chat deletes them. A
picture that could not be written holds no prompt back, and one without its file, as in a chat from
before they were kept, is a chip with its name.

## What is named in a prompt is a token of its text

`@`, `#` and `/` open a list at the caret: the pages, the design system, the agent's commands. What
is picked is written as a token, copied and deleted whole, and what it names is attached; the token
taken out, the attachment goes too. A draft and a sent prompt stay plain text: the token is its
name in that text (`@Home`), read back as one while the attachment, or the command, is there
(`lib/prompt-tokens.ts`). The cost: an attachment removed anywhere else leaves its name behind as
text.

## An element goes to the chat only when it is added

The selection no longer goes along with a prompt unattached: a designer selects for reasons
unrelated to the chat. An element is added by the chat button on the selection's edge, by the
composer's Attach, or by a click with **S** held (`addsToChat`, `useChatKey`; S alone, outside a
field, matched by `KeyS`), which adds it to the open chat or a new one; a second one takes it out.
The innermost select is Alt everywhere and ⌘ on a Mac or Ctrl elsewhere (`deep`). A Mac's Ctrl-click
is the system's secondary click, so it opens the menu and nothing else.
