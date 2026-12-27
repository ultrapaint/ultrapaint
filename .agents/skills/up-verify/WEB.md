# A web app

How `/up-verify` walks and explores an app in the browser. Read it before § 4.

**Contents:** [The explorer](#the-explorer) · [The app's own rules](#the-apps-own-rules) · [Explore](#explore) · [Read the result](#read-the-result) · [Walk](#walk)

## The explorer

[Bombadil](https://github.com/antithesishq/bombadil) drives a real Chrome, picks its next action from what is on the page, and checks the rules after each one. This skill's [`explore.mjs`](./web/explore.mjs) runs it with the general rules in [`general.ts`](./web/general.ts), and judges the run itself. Nothing is copied into the project or installed there: Bombadil is downloaded on the first use, once per machine, into the user's cache. It needs Chrome or Chromium on the machine. Where either is missing, walk the app and say that it was not explored.

On a machine's first use, see the general rules fail, which takes about a minute:

```sh
node <this skill's folder>/web/explore.mjs --self-test
```

It opens a page that breaks every general rule, and lists each as **seen failing** or **NEVER FAILED**. It proves that the browser, the explorer and the rules work together on this machine.

## The app's own rules

The app's file states them in words. For a run, write the ones that concern its screens as a TypeScript file in the run folder, never in the project:

```ts
export * from "./general.ts";
import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";

// docs/basket.md: "The badge shows the number of lines in the basket."
const basket = extract(({ document }) => ({
  badge: Number(document.querySelector("[data-testid=basket-count]")?.textContent ?? 0),
  lines: document.querySelectorAll("[data-testid=basket-line]").length,
  open: document.querySelector("[data-testid=basket]") !== null,
}));
export const badgeCountsLines = always(() => !basket.current.open || basket.current.badge === basket.current.lines);
```

- **Keep the first line.** It brings the general rules and the way the explorer acts, and the runner refuses a file without it. To leave out one general rule the app breaks today, export the others by name from `"./general.ts"`, and name the rule with its issue in the app's file.
- **A rule that gives something time** — "a save ends within 5 seconds" — needs the explorer to stay and see. It acts many times a second, and leaving the screen ends the wait, so without this the rule holds however broken the app is:

  ```ts
  import { eventually, now } from "@antithesishq/bombadil";
  import { lingerWhile } from "./steer.ts";

  const saving = extract(({ document }) => document.querySelector("[aria-label=Saving]") !== null);
  lingerWhile(() => saving.current);
  export const savingEnds = always(now(() => saving.current).implies(eventually(() => !saving.current).within(5, "seconds")));
  ```

  It stays for 16 seconds at most, so give a rule 15 or less.
- **A control the run must not press** — `avoid("[aria-label=Back]")`, from the same `"./steer.ts"`, for a known defect that leaves the app and so ends every run. Name it with its issue under **Broken today** in the app's file.
- **See each one fail before trusting it**, since the words were just turned into code: break what it guards in a scratch change, start a copy, explore from that screen, read the rule's name in the result, then revert. A selector that matches nothing passes for ever.

## Explore

```sh
node <this skill's folder>/web/explore.mjs <url> --rules <run folder>/rules.ts --out <evidence folder>/explore \
  --start /friends --start /settings --expect /friends/search --seconds 60
```

- **`--start`** — one run from each page named, up to three side by side. Name **every screen the change touches**: a run from the front page can miss a page three clicks away, however broken it is.
- **`--expect`** — a page the runs should reach by themselves. One they miss makes the result doubtful.
- **Screens that share a path** — name the query or the hash that tells them apart, `--expect '/?panel=settings'`. It counts as reached when the address has at least that.
- **`--seconds`** — per run, with Chrome's start in it. The result says how long each really explored.
- **`--rules`** — the file above. Without it, the general rules alone.
- **Signed in** — pass the test user's session through to the explorer after `--`: `-- --cookie "session=<value>"`. Take the value from the local copy; it ends up in the shell's history.
- **`--allow-host`** — any address other than this machine is refused. Allow one only for a disposable copy that runs elsewhere, such as a container.

A phone-sized run is worth having when people use the app on a phone: `-- --width 390 --height 844`.

## Read the result

| Exit | Means |
| --- | --- |
| 0 | Every rule held, on the pages listed |
| 2 | A rule was broken. Each is printed once with the page state that broke it; handle it per `SKILL.md` [A finding](./SKILL.md#a-finding) |
| 1 | The run proves nothing: it hardly pressed anything, was cut short by a slow start, missed a page it was sent to, ended in the middle of a wait, or the explorer failed. The reason is printed |

After a broken rule the runner prints the command that shows what led to it. Give it the last ten states or so, and look at the pictures it writes.

- **It pressed almost nothing** — the page is still loading, a dialog covers it, or its controls are `div`s that no role marks as a button. The last is a defect of the app.
- **One general rule breaks everywhere** — read the first case. When the app is at fault, it is one finding, not one per screen: file it, then leave that rule out as above, so the others can be heard.
- **`staysInTheApp`** — not in `general.ts`, since the runner sees it: a press left the app for another address or a blank tab, and the run ended there. Follow the press by hand. Once it is filed, `avoid` that control, so that later runs get past it.
- **It breaks while loading only** — a rule about a moment that passes needs "within some seconds", and with it `lingerWhile`, as above.

## Walk

Drive the page with the project's end-to-end runner or the browser tool you have, finding controls by role and visible name, as a person does. Take the screenshot after the state you claim is on the page, and reload before claiming that something was saved.

**Look at each screen for the general rules too**, above all under **Walk**, where no explorer does it. This prints an expression to evaluate in the page, with the browser tool or `page.evaluate`:

```sh
node <this skill's folder>/web/explore.mjs --look
```

It returns `broken`, the names of the general rules the screen breaks, and `page`, what was seen. Evaluate it once the screen is ready, since it takes a page that still loads for one that never ends, and first on this skill's [`broken.html`](./web/broken.html), where it must name five right after it opens. It cannot see two things: read the console for errors, and press Escape on each popup.
