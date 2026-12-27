# The app harness

What `/up-verify` writes into a project: one Markdown file per app, by default `docs/agents/apps/<app>.md`. Its run block says how to make a copy of the app, and this skill's script makes it.

**Contents:** [The script](#the-script) · [The run block](#the-run-block) · [The project's file](#the-projects-file)

## The script

```sh
node <this skill's folder>/scripts/app.mjs start docs/agents/apps/web.md
node <this skill's folder>/scripts/app.mjs doctor <run folder>
node <this skill's folder>/scripts/app.mjs stop <run folder>
```

- **`start`** builds the app, fills its data, serves it on a free port — or has the project's own tool run it — and waits until it answers. It leaves the app running and prints where everything is:

  ```
  url=http://127.0.0.1:41873
  run=/tmp/web-verify-x7Qk
  evidence=/tmp/web-verify-x7Qk/evidence
  ```

- **`doctor`** says in a few seconds whether the copy can be trusted, and exits 1 when it cannot: the process it started is running, the app answers, the code is unchanged since the build, and the block's own `check` passes. A stale server is the most common false pass, so after an edit start a new copy.
- **`stop`** ends that copy, with every process it started, and removes its data. The log and the evidence stay. Running it twice is harmless.

It runs on macOS and Linux. Elsewhere, run the block's commands by hand to the same rules.

## The run block

A fenced block in the app's file, tagged `json run`. Every key is optional:

| Key | What it says |
| --- | --- |
| `cwd` | The folder the commands run in, from the root of the repository. Default: the root |
| `build` | Builds what ships |
| `seed` | Fills this copy's data |
| `serve` | Serves the app, and stays in the foreground. Leave it out for a CLI: `start` then builds and seeds, and prints no address |
| `up` | Instead of `serve`: starts the app through [a tool that runs it](#an-app-that-another-tool-runs), and returns |
| `address` | With `up`: prints the app's address as its last line, when the tool picks it. Without it, the app is expected at `{port}` |
| `ready` | The path, or address, that answers once the app is up. Default `/` |
| `wait` | The most seconds to wait for it. Default 60 |
| `check` | A command that fails when the copy is no use: the seeded data is missing, the test user cannot sign in |
| `stop` | Removes what lives outside the run folder, such as a database made by `seed`. With `up`, ends the app |
| `env` | Variables for **every** command above, `build` and `seed` included. One that only the app may see goes in front of its own command: `PATH={run}/bin:/usr/bin:/bin node server.mjs` |
| `pass` | Names of variables to take from the shell |

Commands and `env` values can use `{run}`, the copy's own folder; `{port}`, a free port; `{port:<name>}`, one more, the same wherever it is named; and `{url}`, the copy's address.

- **Everything the app writes goes under `{run}`**: its data, its uploads, and its build folder where the tool can move it. Two copies that share a build folder break each other, so where it cannot move, write that under **Watch out**.
- **Nothing real is passed.** The commands get `PATH`, `HOME` and the like, and nothing else of the shell, because a developer's shell often holds real keys. A name goes in `pass` only when its value opens nothing real; put no secret in `env`, since the file is committed.
- **`HOME` is the person's real one.** An app that keeps data, settings or logins there, or that runs a tool which does (`git`, `gh`, `aws`, a coding agent), would read and change theirs. Give it a home of its own: `"HOME": "{run}/home"` in `env`, with `mkdir -p {run}/home` first in `build`. When the build needs the real one for its caches, set it in front of `seed`, `serve` and `check` instead. A system keyring is reached without `HOME`: put a stand-in for it.
- **An app that loads a `.env` file loads it here too.** Set each real key that file may hold to an empty value or a stand-in in `env`, then look in the running app that it won.
- **The app listens on `127.0.0.1` at `{port}`.** Some servers need to be told both, such as `--host 127.0.0.1 --port {port}`.
- **A backend of its own** — start it in the same `serve` with a port of its own, `API_PORT={port:api}`, and end the line with the app in the foreground. Two apps on the same backend name the same project command.
- **A native app** serves its bundler here, or nothing. Installing and opening the app belongs under **Drive it**.

### An app that another tool runs

Some projects have a tool that owns how an app runs: its port, its address, its data. Use it, through `up`, rather than going around it:

```json
{
  "up": "lane start shop && npm run build",
  "address": "lane url shop",
  "stop": "lane stop shop",
  "check": "curl -sf {url}/api/me -H 'cookie: session=ada'"
}
```

- **It is found by its address.** `start` waits until `ready` answers there with a 2xx or a 3xx, since the proxy in front of such an app answers a 404 for one that is down. `{url}` is known only then, so with `address` only `ready` and `check` can use it.
- **`start` refuses an app that already runs.** Someone else may be using it, and `stop` would end it under them.
- **Often one checkout runs one copy.** Say so under **Watch out**; two at once then need two checkouts.
- **What it reaches is the tool's doing.** Look up which services it switches off, and which are shared or live: those decide between **Walk and explore** and **Walk**.
- A tool that takes a port needs no `address`: `"up": "PORT={port} docker compose -p shop-{port} up -d --wait"`, with `"stop": "docker compose -p shop-{port} down -v"`.

## The project's file

An agent reads it before using the app, so keep to what it cannot see for itself.

````md
# <App>

How agents run and use this app. Read before using it. `/up-verify` keeps it true.

## Run it

```json run
{
  "cwd": "apps/web",
  "build": "npm run build -- --outDir {run}/dist",
  "seed": "npm run seed",
  "serve": "node server.mjs {run}/dist",
  "ready": "/health",
  "check": "curl -sf {url}/api/me -H 'cookie: session=ada'",
  "env": { "PORT": "{port}", "DATABASE_FILE": "{run}/data.db", "MAIL_KEY": "" }
}
```

- Takes about <n> seconds.
- Data: <what the seed holds>
- Sign in: <the test user, and the steps or the call that signs it in>
- Switched off or replaced: <mail, payments, push, the home folder…, and by what>
- Shares with other apps: <package or API, and the apps that use it too>
- Watch out: <what this copy shares with another one, or cannot do>

## Drive it

- Walk with <tool>: `<one command that worked, copied from a real run>`
- <what surprised you: a wait that is needed, a control that needs hovering first>

## Features

| Feature | How to get there | What shows it works | Watch out for |
| --- | --- | --- | --- |
| Invite a friend | Friends → "Invite", as `ada` | The invited person appears under "Pending", also after a reload | The button is disabled until the address is valid |

## Rules

| Rule | Comes from | How it shows on the page | Seen failing |
| --- | --- | --- | --- |
| The badge shows the number of lines in the basket | `docs/basket.md` | `[data-testid=basket-count]` equals the count of `[data-testid=basket-line]`, on `/basket` | With the count off by one, <date> |

Broken today: <a rule the app breaks, general or its own, or a control that leaves the app, with its issue. Runs leave it out until that is fixed>
````

**What shows it works** is what a person would see, and see again after a reload: that a click raised no error is not it. Past about 30 features, give each area its own file beside this one and keep one line per area in the table.
