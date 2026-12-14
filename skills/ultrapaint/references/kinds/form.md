# Forms

The anatomy of sign-in, sign-up, reset and verify pages, onboarding steps and contact forms, and
the parts any form reaches for: field rows, a code, a password's rules, choice cards.

Open with it, before the first element: `references/components.md`, `references/states.md`,
`references/words/interface.md`.

## The page

- **Split screen** (the default on a wide screen): the form column, about `360px` (`340–480px`),
  centred in its half; the logo pinned top left; the legal line or the switch-flow line pinned
  to the bottom. The other half holds a photograph, one testimonial (a large quote, then name,
  role and company) or a live preview of the product.
- **Single column**: the same form column centred on the page, the logo above it.
- On a phone the second half goes.
- Spacing: padding `32px`, fields `16px` apart, groups `32px`.
- A form in a side panel of a working screen (the properties of the selected item beside the
  document it belongs to) is compact: controls at the system's compact height, `32px` in a
  technical product, fields `8px` apart, padding `12–16px`. The spacing above is
  for a form that is the whole page.

## Fields

- A field's width follows its expected length. Fields that share a row size by what they hold:
  town, region and postcode wide, narrow, narrow; expiry and CVC side by side.
- Helper text carries a rule or live data (the password's rules, an available balance), never
  how to use the field.
- The placeholder shows an example of the format: `name@example.com`, never "Enter your email".
- Repeated inputs of one kind (inviting several emails) share one label above the stack.
- A detail whose use the task doesn't make plain (a date of birth on a booking, a phone number on
  a checkout) says it in its hint: "We'll text you a reminder the day before".

## Actions

- The primary is full width, as wide as the fields, at the form's end.
- On every form, short or long, in a page or in an app, the primary sits after the last field,
  never above the fields or in a panel beside the form; fixed to the bottom only on a phone. A
  form that is itself a side panel ends in its primary like any other. A draft saved
  on its own needs no Save draft button, only its line ("Draft saved 40 seconds ago").
- Other ways in follow it: one full-width outline button per provider stacked under it, or a
  row of equal logo-only buttons after an "or" set in a rule. A word in a rule ("or") stands in
  for a heading.
- "Keep me signed in" and "Forgot password" share one row, one at each end.
- The switch between flows ("Already have an account? Log in") is one centred muted line with
  the link underlined.
- On a long form on a phone, the primary stays reachable, fixed to the bottom; a full-width
  button keeps the page's margins and its radius.

## A long form

A form of more than about twelve fields (registering a patient, a customer, an order by hand) is
in steps, one or two sections each, wherever it is filled in and however fast: a vertical stepper
beside the form names every step and what is left in each, so nothing missing is hidden; Back and
Continue follow each step's last field, so Tab reaches Continue and Enter opens the next step with
its first field focused; any step reopens from the stepper. The last step ends in the primary,
which checks every step and opens the first with a problem. A form this long is never one page, even for someone who types fast.

Before what can't be undone, a review shows every answer with Change beside it; Change opens its
step and Continue returns to the review.

Each step has its own address, so the browser's Back is the flow's Back and keeps every answer.
Once a payment, booking or submission is made, its earlier steps say so and offer nothing to do
again. A flow longer than a sitting keeps its answers across a reload.

## The end of a flow

A payment, order, booking or application ends on its own page: the outcome as the heading, its
reference, what happens next and when, who to contact, and a way to keep it. Its address still
shows it later.

## Password

- Every password field has Show, the password hidden at first; no maximum length, and no
  reminder hint to recall it by.
- Its rules as a checklist under the field, each check filling as it is met, or a meter of four
  segments with one word ("Strong"); not both.

## One-time code

- Four or six square cells, the six split three and three by a dash. Digits in the foreground;
  the active cell takes the focus ring and a caret; an empty cell is blank or holds a faint "0".
- A line above says where the code went; the resend link sits under the cells.

## Onboarding

- Progress is a vertical stepper in a side panel a step off the page, or a row of pill dots
  with the current one stretched. One of them, never a "Step 2 of 5" beside it.
- "Skip for now" is a ghost or outline button stacked under the primary.
- A step that sets up the product shows its live preview beside the choices.

## Choice cards

- For a few options that need a line each (a plan, a workspace type, a role). Each card: the
  name in the label style, at most one muted line, a radio mark at the top right.
- Selected: a `2px` border in the accent and a filled check in that corner; the card's fill
  stays. Unselected: the system's border and an empty circle in the same spot. Nothing else
  changes: no tint, no coloured text.
- One option likely: it leads, and is preselected only when it is a setting, not an answer about
  the person.

## Check

| You see | Fix |
| --- | --- |
| A field drawn as an underline only | The system's field, its label above |
| A form of more than about twelve fields on one page | In steps, a stepper beside naming what's left in each |
| A long form's primary in a bar fixed to a desktop window, above the fields or in a panel beside the form | After the last field |
| A selected card tinted, bordered, coloured and checked | The border and the check only |
| Code digits or the active step in the accent | Digits in the foreground; the ring marks the active cell |
| A password checklist and a meter together | One |
| A form in a side panel spaced like a whole page | Controls at the compact height, fields `8px` apart, padding `12–16px` |
