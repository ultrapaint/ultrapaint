<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-white.svg">
    <img alt="Ultrapaint" height="72" src="docs/brand/lockup.svg">
  </picture>
</p>

<p align="center">
  <strong>Design in your repository. Ship it as code.</strong>
</p>

<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#desktop-app">Desktop app</a> ·
  <a href="#the-design-skill">Design skill</a> ·
  <a href="#license">License</a>
</p>

<br>

Ultrapaint is a design tool that lives in your repository. You design on a canvas with your own
design tokens and components, Claude Code and Codex design right next to you, and when a page is
ready an agent ships it as your application's code.

Designs are plain JSON files in your repo, reviewed and committed like any other code. Everything
runs on your machine.

Ultrapaint is also a [design skill](https://github.com/ultrapaint/skills) any agent can use on its
own, with or without the editor: the rules its agents design with, installed with
[one command](#the-design-skill).

## Why?

Design tools and codebases drift apart. Figma has one palette, the frontend has another, and
handing off a screen means redrawing it in code. Ultrapaint keeps one source of truth in the repo:

- **No design system yet?** It reads what your code actually uses and builds one with you.
- **Designs in Figma?** Import the `.fig` file: its variables become tokens, its frames become
  editable pages.
- **Code and design out of sync?** **Sync** shows what changed on each side and lets you pick.
- **Starting from scratch?** It sets up a React app with components ready to design with.

## Installation

> [!WARNING]
> The command needs [Node.js](https://nodejs.org) 24 or newer.
>
> Agents are optional. To use one, install it and sign in first:
>
> - Claude Code: install [Claude Code](https://claude.com/product/claude-code) and run `claude` once
> - Codex: install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`

### Command line

```bash
npx ultrapaint
```

Run it in the repository you want to design in. It opens the editor at `http://127.0.0.1:4770`;
`ultrapaint --help` lists every option. To keep the command, install it with
`npm install -g ultrapaint`, and run that again to update.

### Desktop app

On macOS (Apple silicon), with Homebrew:

```bash
brew install --cask ultrapaint/tap/ultrapaint
```

On Linux, download the AppImage (it updates itself) or the `.deb` from the
[latest release](https://github.com/ultrapaint/ultrapaint/releases/latest).

The macOS app is signed and notarized. Windows is not supported yet.

### The design skill

Ultrapaint tells its agents a design skill: how to design, review and word a screen, and how to
make a design system. It works without the editor, for any agent building a web interface: with
it installed, the agent designs a screen, a page or a component, its words and its design system
the way it would in Ultrapaint. To install it in a repository:

```bash
npx skills add ultrapaint/skills
```

The [skills installer](https://github.com/vercel-labs/skills) asks which agents to install it for
(Claude Code, Codex, Cursor and others); add `-g` to install it for every repository.

- **A version of your choice:** `npx skills add ultrapaint/skills@v0.1.0`. The versions are the
  skill's [releases](https://github.com/ultrapaint/skills/releases).
- **Update:** `npx skills update`.
- **Claude Code plugin:** `/plugin marketplace add ultrapaint/skills`, then
  `/plugin install ultrapaint@ultrapaint`.

The editor has the skill built in, at the release it was tested with. The skill lives in
[`ultrapaint/skills`](https://github.com/ultrapaint/skills); if it got a design wrong,
[open an issue there](https://github.com/ultrapaint/skills/issues/new/choose) with what you asked
for and a picture of what came out.

## Some notes

We are very early. Expect bugs and breaking changes.

It works with React, Vite and Tailwind v4 today. Other frameworks and styling systems are planned.

## Documentation

- [Install and start](docs/user/install.md)
- [First run](docs/user/first-run.md)
- [Agents](docs/user/agents.md)
- [Design documents](docs/user/designs.md)
- [Components](docs/user/components.md)
- [The design system and Sync](docs/user/design-system.md)
- [Importing a Figma file](docs/user/figma.md)
- [Pages, URLs and canvases](docs/user/pages.md)
- [Commands and settings](docs/user/reference.md)
- [Using it from another machine](docs/user/remote-access.md)
- [The desktop app](docs/user/desktop.md)
- [Development](docs/development.md)

## License

Ultrapaint is free software under the [GNU AGPL v3](LICENSE). Use it, change it, and run it for
your team as you like; if you distribute a changed version or offer one as a service, publish your
changes under the same licence. What you design and build with it is yours.

This licence covers every version of Ultrapaint in this repository, including the commits made
before the `LICENSE` file was added.
