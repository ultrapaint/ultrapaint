#!/usr/bin/env node
// The mechanical half of an agent-files audit (AUDIT.md § 2 and § 3): which files agents read,
// which of them load, their size, and the candidates the eye would otherwise have to find.
// Every row is a candidate: the audit confirms each one by reading the line.
//
//   node scan.mjs [repo root]          a Markdown report
//   node scan.mjs [repo root] --json   the same, as JSON
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, normalize, relative, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const json = args.includes('--json');
const root = resolve(args.find((a) => !a.startsWith('--')) ?? '.');

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.next', 'vendor', 'coverage']);
const ALWAYS = /^(CLAUDE|CLAUDE\.local|AGENTS|AGENTS\.override)\.md$/;
const SKILL_DIRS = ['.claude/skills', '.agents/skills', '.codex/skills'];
// Emphasis a current model over-applies (MODELS.md): intensifiers, and plain words shouted in capitals.
const BOOSTER = /\b(relentless(ly)?|extremely|absolutely|aggressively|ultrathink|think (very )?hard|be thorough|double-check|make sure to|at all costs|under no circumstances)\b/gi;
const SHOUT = /\b(IMPORTANT|CRITICAL|MUST|NEVER|ALWAYS|NOT|ONLY|DO NOT|DON'T|ANY|ALL|EVERY|EXACTLY|REQUIRED|WARNING|NOTE|STOP|YOU|MANDATORY)\b/g;

const posix = (p) => p.split(sep).join('/');
const rel = (from, p) => posix(normalize(join(dirname(from), p)));
// A link resolves from where the file really is: a skill folder is often a symlink.
const realDir = (f) => posix(relative(root, realpathSync(join(root, dirname(f)))) || '.');
const relReal = (f, p) => posix(normalize(join(realDir(f), p)));
const onDisk = (p) => existsSync(join(root, p));

function walk(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(path));
    else if (entry.isFile()) found.push(path);
    else if (entry.isSymbolicLink() && existsSync(path)) found.push(...(lstatSync(realpathSync(path)).isDirectory() ? walk(path) : [path]));
  }
  return found;
}

function listFiles() {
  let listed;
  try {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
    listed = out.split('\0').filter(Boolean);
  } catch {
    listed = walk(root).map((f) => relative(root, f));
  }
  // Installed skills are often ignored by git, or reached through a symlinked folder, yet the agent reads them.
  for (const dir of SKILL_DIRS) if (existsSync(join(root, dir))) listed.push(...walk(join(root, dir)).map((f) => relative(root, f)));
  return [...new Set(listed.map(posix))].filter((f) => existsSync(join(root, f)));
}

const all = listFiles();
const exists = new Set(all);
const isDir = (p) => {
  const prefix = `${p.replace(/\/$/, '')}/`;
  return all.some((f) => f.startsWith(prefix));
};
const lineCount = (text) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
const cache = new Map();
const read = (f) => cache.get(f) ?? cache.set(f, readFileSync(join(root, f), 'utf8')).get(f);
// Code blocks hold examples, not instructions: blank them, keeping the line numbers.
const prose = (f) => read(f).replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, ' '));
const eachLine = (f, fn) => prose(f).split('\n').forEach((line, i) => fn(line, i + 1));

// ---- Which skills are the project's own -------------------------------------------------------

const lock = (() => {
  try {
    return JSON.parse(read('skills-lock.json')).skills ?? {};
  } catch {
    return {};
  }
})();
const skillOf = (f) => /^((?:.*\/)?(?:\.claude|\.agents|\.codex)\/skills\/[^/]+|(?:.*\/)?skills\/[^/]+)\//.exec(f)?.[1] ?? null;
function sourceOf(dir) {
  // Only an installed copy comes from elsewhere: a pack's own repository holds its source.
  if (!/(^|\/)\.(claude|agents|codex)\/skills\//.test(`${dir}/`)) return null;
  const skill = existsSync(join(root, dir, 'SKILL.md')) ? read(`${dir}/SKILL.md`) : '';
  const pack = /\n {2}pack: (\S+)/.exec(skill)?.[1];
  if (pack) return pack;
  const entry = lock[basename(dir)];
  return entry ? `${entry.source} (skills-lock.json)` : null;
}

// One copy of each file: a skill folder reached through a symlink is the same skill.
const seen = new Map();
for (const f of all) {
  if (!f.endsWith('.md')) continue;
  const real = realpathSync(join(root, f));
  if (!seen.has(real) || f.startsWith('.claude/')) seen.set(real, f);
}
const md = [...seen.values()];

const foreign = new Map();
const inventory = new Set();
for (const f of md) {
  const dir = skillOf(f);
  if (dir && existsSync(join(root, dir, 'SKILL.md'))) {
    const source = sourceOf(dir);
    if (source) {
      foreign.set(source, (foreign.get(source) ?? new Set()).add(basename(dir)));
      continue;
    }
    inventory.add(f);
  } else if (ALWAYS.test(basename(f)) || /(^|\/)docs\/agents\//.test(f)) inventory.add(f);
}

// ---- Checks ------------------------------------------------------------------------------------

function links(f) {
  const found = [];
  eachLine(f, (line, n) => {
    for (const m of line.replace(/`[^`]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1];
      if (/^[a-z][\w+.-]*:/i.test(target)) continue;
      const [path, anchor] = target.split('#');
      found.push({ line: n, target, file: path ? relReal(f, decodeURI(path)) : f, anchor });
    }
  });
  return found;
}
// A path as a file names it: from its own folder, from any folder above it, or from the root.
function resolveFrom(f, p) {
  const tries = [p];
  for (let dir = dirname(f); dir !== '.'; dir = dirname(dir)) tries.push(`${dir}/${p}`);
  return tries.map((c) => posix(normalize(c)).replace(/\/$/, '')).find((c) => exists.has(c) || isDir(c) || onDisk(c)) ?? null;
}
const spans = (line) => [...line.matchAll(/`([^`\s]+)`/g)].map((m) => m[1].replace(/[,.;]$/, '').replace(/:\d+(-\d+)?$/, ''));
// The paths a line names outside its links: a link's text is checked through its target.
const pathSpans = (line) => spans(line.replace(/\[[^\]]*\]\([^)\s]+\)/g, ''));
function namedDocs(f) {
  const found = links(f).map((l) => l.file);
  // A skill's bare `README.md` is any project's README, not this one's: from a skill, follow only paths.
  const own = !skillOf(f);
  eachLine(f, (line) => {
    for (const p of spans(line))
      if (p.endsWith('.md') && (own || p.includes('/')) && !/[<>*{}$~|()[\]=@:"'\\]/.test(p)) found.push(resolveFrom(f, p));
  });
  // A generated file, such as a vendor's guidelines under `_generated/`, is not the project's to audit,
  // and a changelog is history: the paths in it were true when it was written.
  return found.filter((d) => d?.endsWith('.md') && exists.has(d) && !skillOf(d) && !/(^|\/)_?generated\//.test(d) && !/(^|\/)CHANGELOG\.md$/i.test(d));
}
// Pull in the docs the inventory names, by a link or in a code span, and the docs those name in turn:
// a rule behind a pointer is still a rule.
for (const queue = [...inventory]; queue.length; ) {
  for (const d of namedDocs(queue.pop())) {
    if (inventory.has(d)) continue;
    inventory.add(d);
    queue.push(d);
  }
}

const slug = (h) => h.trim().toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-');
function anchors(f) {
  const count = new Map();
  const out = new Set();
  for (const m of prose(f).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const base = slug(m[1].replace(/[`*_]/g, ''));
    const n = count.get(base) ?? 0;
    count.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}
const brokenLinks = (f) =>
  links(f)
    .filter((l) => (l.target.split('#')[0] && !exists.has(l.file) && !isDir(l.file) && !onDisk(l.file)) || (l.anchor && exists.has(l.file) && l.file.endsWith('.md') && !anchors(l.file).has(l.anchor)))
    .map(({ line, target }) => ({ line, target }));

// A code span naming a path: a file with an extension, or a folder ending in `/`.
// One that does not resolve from the file's folder, a folder above it or the root is a candidate:
// - it names nothing, or one file under a longer path: a partial path makes the reader search, so say where it is;
// - a bare file name that is one file elsewhere goes to its own list, as a path the reader must search for;
// - a name or an ending that several files share names each package's own copy: no finding.
const OUTSIDE = /^(~\/|\$HOME\/|\/(home|Users|etc|opt|usr|var|srv|mnt)\/)/;
const ending = (p) => {
  const end = `/${p.replace(/\/$/, '')}`;
  return [...new Set(all.filter((a) => a.endsWith(end) || (p.endsWith('/') && a.includes(`${end}/`))).map((a) => (p.endsWith('/') ? a.slice(0, a.indexOf(`${end}/`) + end.length) : a)))];
};
const bare = new Map();
function missingPaths(f) {
  const found = [];
  eachLine(f, (line, n) => {
    for (const p of pathSpans(line)) {
      if (OUTSIDE.test(p) || (p.startsWith('../') && posix(normalize(join(dirname(f), p))).startsWith('../'))) continue;
      if (/[<>*{}$~|()[\]=@:"'\\]/.test(p) || p.startsWith('/') || p.startsWith('-') || /(^|\/)path\/to\//.test(p)) continue;
      if (!/\.[a-z]{1,5}$/i.test(p) && !p.endsWith('/')) continue;
      // An extension alone (`.tsx`) or a one-letter stand-in (`x.native.ts`) names a kind of file, not a file.
      if (/^\.[a-z]+$/i.test(p) || /(^|\/)[a-z]\.[\w.]+$/i.test(p)) continue;
      if (!p.includes('/') && !/\.(md|mjs|cjs|js|ts|tsx|json|sh|py|ya?ml|toml)$/.test(p)) continue;
      if (resolveFrom(f, p)) continue;
      const hits = ending(p);
      if (hits.length > 1) continue;
      if (hits.length && !p.includes('/')) (bare.get(f) ?? bare.set(f, []).get(f)).push({ line: n, path: p, at: hits[0] });
      else found.push({ line: n, path: p, ...(hits.length && { at: hits[0] }) });
    }
  });
  return found;
}

// A path outside the repository: a home folder, a system folder, or `../` past the root.
// It may exist on another machine, so each one is a question for the owner.
function outsidePaths(f) {
  const found = [];
  eachLine(f, (line, n) => {
    for (const p of pathSpans(line)) {
      const up = p.startsWith('../') ? posix(normalize(join(dirname(f), p))) : null;
      if (!OUTSIDE.test(p) && !up?.startsWith('../')) continue;
      if (/[<>*{}|()[\]=@"'\\]/.test(p.replace(/^\$HOME/, '')) || /(^|\/)path\/to\//.test(p)) continue;
      const abs = p.startsWith('~/') ? join(homedir(), p.slice(2)) : p.startsWith('$HOME/') ? join(homedir(), p.slice(6)) : up ? join(root, up) : p;
      if (!existsSync(abs)) found.push({ line: n, path: p });
    }
  });
  return found;
}

// ---- Scripts and tasks -----------------------------------------------------------------------------

// The keys of the object literal that opens at `start`: enough of a parser for `run: { tasks: { … } }`.
function objectKeys(text, start) {
  const keys = [];
  let depth = 0;
  let expectKey = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') i = text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i);
    else if (c === '/' && text[i + 1] === '*') i = text.indexOf('*/', i) < 0 ? text.length : text.indexOf('*/', i) + 1;
    else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1;
      if (depth === 1 && expectKey && /^\s*:/.test(text.slice(j + 1, j + 40))) keys.push(text.slice(i + 1, j));
      expectKey = false;
      i = j;
    } else if ('{[('.includes(c)) {
      depth++;
      expectKey = depth === 1;
    } else if ('}])'.includes(c)) {
      if (--depth === 0) break;
    } else if (c === ',') expectKey = depth === 1;
    else if (/[\w$]/.test(c)) {
      const word = /^[\w$]+/.exec(text.slice(i))[0];
      if (depth === 1 && expectKey && /^\s*:/.test(text.slice(i + word.length, i + word.length + 40))) keys.push(word);
      expectKey = false;
      i += word.length - 1;
    } else if (!/\s/.test(c)) expectKey = false;
  }
  return keys;
}
// What `<runner> run <name>` can run in a package: its `package.json` scripts and the Vite+ tasks in its `vite.config`.
const packages = new Map();
for (const f of all.filter((f) => basename(f) === 'package.json' && !f.includes('node_modules/'))) {
  let pkg;
  try {
    pkg = JSON.parse(read(f));
  } catch {
    continue;
  }
  const dir = dirname(f);
  const scripts = { ...pkg.scripts };
  for (const name of ['vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs']) {
    const config = dir === '.' ? name : `${dir}/${name}`;
    if (!exists.has(config)) continue;
    const text = read(config);
    const run = /\brun\s*:\s*\{/.exec(text);
    const tasks = run && /\btasks\s*:\s*\{/.exec(text.slice(run.index));
    if (tasks) for (const key of objectKeys(text, run.index + tasks.index + tasks[0].length - 1)) scripts[key] ??= '(vite.config task)';
  }
  packages.set(dir, { name: pkg.name, scripts });
}
const byName = new Map([...packages].filter(([, p]) => p.name).map(([dir, p]) => [p.name, dir]));
function nearestPackage(f) {
  for (let dir = dirname(f); ; dir = dirname(dir)) {
    if (packages.has(dir)) return dir;
    if (dir === '.') return null;
  }
}
const BUILTIN = /^(install|add|remove|dlx|exec|create|up|update|why|i|x|init|link|publish|test|run|store|workspace|recursive|outdated|audit|list|ls|env|import|rebuild|patch|config|version)$/;
const unquote = (w) => w.replace(/^['"]|['"]$/g, '');
// A command names a script: `pnpm run x`, `pnpm x`, `vp run x`, `pnpm --filter pkg x`, and `pnpm run app x`
// where the script `app` is `… run --filter pkg`, which runs `x` in that package.
function missingScripts(f) {
  if (!packages.size) return [];
  const here = [...new Set([nearestPackage(f), '.'])].filter((d) => packages.has(d));
  const found = [];
  const report = (n, script, dirs) => {
    const at = [...packages].filter(([, p]) => script in p.scripts).map(([d]) => (d === '.' ? 'package.json' : `${d}/package.json`));
    found.push({ line: n, script, where: dirs.map((d) => (d === '.' ? 'package.json' : `${d}/package.json`)), ...(at.length && { at: at.length > 3 ? `${at.length} packages` : at.join(', ') }) });
  };
  // Commands sit in code: a code span, or a line of a code block.
  let fenced = false;
  read(f).split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      return;
    }
    const n = i + 1;
    const code = fenced ? [line] : [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    for (const command of code.flatMap((c) => c.split(/&&|\|\||;|\|/))) {
      const m = /(?:^|\s)(npm|pnpm|yarn|bun|vp)\s+(.*)$/.exec(command);
      if (!m) continue;
      const words = m[2].trim().split(/\s+/);
      let filter = null;
      const rest = [];
      for (let k = 0; k < words.length; k++) {
        const w = words[k];
        if (w === '--filter' || w === '-F') filter = unquote(words[++k] ?? '');
        else if (w.startsWith('--filter=')) filter = unquote(w.slice(9));
        else if (/^(-r|--recursive|-ws|--workspaces)$/.test(w)) filter = '*';
        else if (!w.startsWith('-')) rest.push(w);
        else if (/^-(C|-dir|-prefix|w)$/.test(w)) k++;
      }
      let [name, arg] = rest;
      if (name === 'run') [, name, arg] = rest;
      else if (m[1] === 'npm' || m[1] === 'bun' || m[1] === 'vp' || BUILTIN.test(name ?? '')) continue;
      if (!name || !/^[a-z][\w:.-]*\w$/i.test(name)) continue;
      if (filter) {
        const dir = byName.get(filter);
        if (dir !== undefined && !(name in packages.get(dir).scripts)) report(n, name, [dir]);
        continue;
      }
      if (!here.length) continue;
      const owner = here.find((d) => name in packages.get(d).scripts);
      if (owner === undefined) {
        report(n, name, here);
        continue;
      }
      // A script that runs a task in one other package: its argument is that package's task.
      const target = /\brun\s+(?:--filter|-F)[\s=]+['"]?([^'"\s*]+)['"]?\s*$/.exec(packages.get(owner).scripts[name])?.[1];
      const dir = target && byName.get(target);
      if (dir !== undefined && dir !== null && arg && /^[a-z][\w:.-]*\w$/i.test(arg) && !(arg in packages.get(dir).scripts)) report(n, `${name} ${arg}`, [dir]);
    }
  });
  return found;
}

// ---- Skill names -------------------------------------------------------------------------------

// A skill is invoked by the name its folder is linked as; a frontmatter `name` that differs is a second name.
function skillNames() {
  const bySkill = new Map();
  for (const f of all) {
    if (basename(f) !== 'SKILL.md') continue;
    const dir = dirname(f);
    if (sourceOf(dir)) continue;
    const real = realpathSync(join(root, dir));
    const entry = bySkill.get(real) ?? { files: [], links: new Set() };
    entry.files.push(f);
    if (/(^|\/)\.(claude|agents|codex)\/skills\/[^/]+$/.test(dir)) entry.links.add(basename(dir));
    bySkill.set(real, entry);
  }
  const found = [];
  for (const { files: copies, links: named } of bySkill.values()) {
    const file = copies.find((c) => c.startsWith('.claude/')) ?? copies[0];
    const fm = /^---\n([\s\S]*?)\n---/.exec(read(file))?.[1] ?? '';
    const name = /^name:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(fm)?.[1];
    const expected = named.size ? [...named] : [basename(dirname(file))];
    if (name && !expected.includes(name)) found.push({ file, name, expected });
  }
  return found;
}

function boosters(f) {
  const found = [];
  eachLine(f, (line, n) => {
    const text = line.replace(/`[^`]*`/g, '').replace(/\]\([^)]*\)/g, ']');
    const words = new Set([...text.matchAll(BOOSTER), ...text.matchAll(SHOUT)].map((m) => m[0]));
    if (words.size) found.push({ line: n, words: [...words] });
  });
  return found;
}

// A prohibition opening a sentence or a list item: check that it is scoped and gives its reason.
function prohibitions(f) {
  const found = [];
  eachLine(f, (line, n) => {
    if (/(^|[.!:]\s+|^\s*[-*]\s+(\*\*)?|^\s*\d+\.\s+(\*\*)?)(Never|Do not|Don't|Avoid)\b/.test(line)) found.push({ line: n, text: line.trim().replace(/^[-*\d.]+\s+/, '').slice(0, 140) });
  });
  return found;
}

const hasContents = (text) => {
  const head = text.split('\n').slice(0, 40).join('\n');
  return /^#{1,6}\s+(contents|table of contents|toc)\b/im.test(head) || (head.match(/\]\(#[^)]+\)/g) ?? []).length >= 3;
};

function description(f) {
  const fm = /^---\n([\s\S]*?)\n---/.exec(read(f))?.[1] ?? '';
  const m = /^description:\s*(?:>-?|\|-?)?\s*([\s\S]*?)(?=\n[\w-]+:|$)/m.exec(fm);
  return m ? m[1].replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, '') : null;
}

// ---- Who loads what (MODELS.md § Who loads what) -----------------------------------------------

const imports = (f) => [...prose(f).matchAll(/(^|\s)@([^\s`]+\.md)\b/g)].map((m) => rel(f, m[2]));
function claudeAbove(f) {
  for (let dir = dirname(f); ; dir = dirname(dir)) {
    for (const name of ['CLAUDE.md', 'CLAUDE.local.md']) {
      const c = dir === '.' ? name : `${dir}/${name}`;
      if (!exists.has(c)) continue;
      const linked = lstatSync(join(root, c)).isSymbolicLink() && realpathSync(join(root, c)) === realpathSync(join(root, f));
      return { by: c, through: linked || imports(c).includes(f) };
    }
    if (dir === '.') return null;
  }
}
function loads(f) {
  const nested = dirname(f) !== '.';
  const when = nested ? `when a file under ${dirname(f)}/ is read` : 'every turn';
  if (basename(f).startsWith('CLAUDE')) return { claude: when, codex: 'no' };
  const above = claudeAbove(f);
  const claude = !above ? when : above.through ? `${when}, through ${above.by}` : `**no**: ${above.by} sits at or above it`;
  return { claude, codex: nested ? 'when working at or under its folder' : 'every turn' };
}

// ---- Report ------------------------------------------------------------------------------------

const files = [...inventory].sort().map((f) => {
  const text = read(f);
  const lines = lineCount(text);
  const always = ALWAYS.test(basename(f));
  const own = !skillOf(f);
  return {
    file: f,
    lines,
    words: text.split(/\s+/).filter(Boolean).length,
    kind: always ? 'always' : skillOf(f) ? (basename(f) === 'SKILL.md' ? 'skill' : 'skill file') : 'doc',
    noContents: !always && basename(f) !== 'SKILL.md' && lines > 100 && !hasContents(text),
    description: basename(f) === 'SKILL.md' ? description(f) : undefined,
    loads: always ? loads(f) : null,
    imports: always ? imports(f).map((i) => ({ file: i, lines: exists.has(i) ? lineCount(read(i)) : null })) : [],
    brokenLinks: brokenLinks(f),
    // A skill speaks of paths in the projects it serves; only the project's own files must resolve here.
    missingPaths: own ? missingPaths(f) : [],
    bareNames: bare.get(f) ?? [],
    outsidePaths: own ? outsidePaths(f) : [],
    missingScripts: own ? missingScripts(f) : [],
    boosters: boosters(f),
    prohibitions: prohibitions(f),
  };
});

const names = skillNames();
if (json) {
  console.log(JSON.stringify({ root, installed: Object.fromEntries([...foreign].map(([k, v]) => [k, [...v]])), skillNames: names, files }, null, 2));
  process.exit(0);
}

const out = [`# Agent files in ${root}`, '', 'Every row is a candidate: read the line before you report it.', ''];
if (foreign.size) {
  out.push('## Installed from elsewhere', '', 'Edits to these copies are overwritten on update. Audit them at their source.', '');
  for (const [source, names] of foreign) out.push(`- ${source}: ${[...names].sort().join(', ')}`);
  out.push('');
}
out.push('## Inventory', '', '| File | Lines | Words | Claude Code loads it | Codex loads it |', '| --- | --- | --- | --- | --- |');
for (const e of files) out.push(`| ${e.file} | ${e.lines} | ${e.words} | ${e.loads?.claude ?? (e.kind === 'skill' ? 'description every turn, body when it fires' : 'when pointed to')} | ${e.loads?.codex ?? (e.kind === 'skill' ? 'description every turn, body when it fires' : 'when pointed to')} |`);
const rootLoaded = files.filter((e) => e.loads && !e.loads.claude.startsWith('**no') && dirname(e.file) === '.');
if (rootLoaded.length) {
  const total = rootLoaded.reduce((n, e) => n + e.lines + e.imports.reduce((m, i) => m + (i.lines ?? 0), 0), 0);
  out.push('', `Claude Code loads ${total} lines from the root every turn, imports included (aim for about 200).`);
}
const section = (title, rows) => rows.length && out.push('', `## ${title}`, '', ...rows);
section('Imports', files.flatMap((e) => e.imports.map((i) => `- ${e.file} imports ${i.file}${i.lines === null ? ': **missing**' : ` (${i.lines} lines, loaded with it)`}`)));
section('Size', [
  ...files.filter((e) => e.kind === 'skill' && e.lines > 500).map((e) => `- ${e.file}: ${e.lines} lines, over 500`),
  ...files.filter((e) => e.noContents).map((e) => `- ${e.file}: ${e.lines} lines and no contents list`),
  ...files.filter((e) => e.description && e.description.length > 1024).map((e) => `- ${e.file}: description of ${e.description.length} characters, over 1024`),
  ...files.filter((e) => e.kind === 'skill' && e.description === null).map((e) => `- ${e.file}: no description`),
]);
section('Broken links', files.flatMap((e) => e.brokenLinks.map((l) => `- ${e.file}:${l.line} → ${l.target}`)));
section('Paths that do not resolve', files.flatMap((e) => e.missingPaths.map((p) => `- ${e.file}:${p.line} \`${p.path}\`${p.at ? `: is ${p.at}?` : ''}`)));
section('Bare file names: write the path?', files.flatMap((e) => e.bareNames.map((p) => `- ${e.file}:${p.line} \`${p.path}\` is ${p.at}`)));
section('Paths outside the repository that are not on this machine', files.flatMap((e) => e.outsidePaths.map((p) => `- ${e.file}:${p.line} \`${p.path}\``)));
section('Scripts and tasks that do not exist', files.flatMap((e) => e.missingScripts.map((s) => `- ${e.file}:${s.line} \`${s.script}\`, not in ${s.where.join(' or ')}${s.at ? `; it is in ${s.at}` : ''}`)));
section('Skill names that differ from their folder', names.map((n) => `- ${n.file}: \`name: ${n.name}\`, linked as ${n.expected.map((x) => `\`${x}\``).join(', ')}`));
section('Boosters and capitals', files.flatMap((e) => e.boosters.map((b) => `- ${e.file}:${b.line} ${b.words.join(', ')}`)));
section('Prohibitions: is each scoped, with its reason?', files.flatMap((e) => e.prohibitions.map((p) => `- ${e.file}:${p.line} ${p.text}`)));
console.log(out.join('\n'));
