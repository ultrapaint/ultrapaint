#!/usr/bin/env node
// The mechanical half of an agent-files audit (AUDIT.md § 2 and § 3): which files agents read,
// which of them load, their size, and the candidates the eye would otherwise have to find.
// Every row is a candidate: the audit confirms each one by reading the line.
//
//   node scan.mjs [repo root]          a Markdown report
//   node scan.mjs [repo root] --json   the same, as JSON
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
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
// Pull in the docs the inventory links to: a rule behind a pointer is still a rule.
for (const f of [...inventory]) for (const l of links(f)) if (l.file.endsWith('.md') && exists.has(l.file) && !skillOf(l.file)) inventory.add(l.file);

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

// A code span naming a repository path: a file with an extension, or a folder ending in `/`.
function missingPaths(f) {
  const found = [];
  eachLine(f, (line, n) => {
    for (const m of line.matchAll(/`([^`\s]+)`/g)) {
      const p = m[1].replace(/[,.;]$/, '').replace(/:\d+(-\d+)?$/, '');
      if (/[<>*{}$~|()[\]=@:"'\\]/.test(p) || p.startsWith('/') || p.startsWith('-') || /(^|\/)path\/to\//.test(p)) continue;
      if (!/\.[a-z]{1,5}$/i.test(p) && !p.endsWith('/')) continue;
      if (!p.includes('/') && !/\.(md|mjs|cjs|js|ts|tsx|json|sh|py|ya?ml|toml)$/.test(p)) continue;
      // A nested file may name paths from its own folder or from any folder above it.
      const tries = [p];
      for (let dir = dirname(f); dir !== '.'; dir = dirname(dir)) tries.push(`${dir}/${p}`);
      if (tries.map((c) => posix(normalize(c)).replace(/\/$/, '')).some((c) => exists.has(c) || isDir(c) || onDisk(c))) continue;
      if (!p.includes('/') && all.some((a) => a.endsWith(`/${p}`))) continue;
      found.push({ line: n, path: p });
    }
  });
  return found;
}

const scripts = (() => {
  try {
    return Object.keys(JSON.parse(read('package.json')).scripts ?? {});
  } catch {
    return null;
  }
})();
function missingScripts(f) {
  if (!scripts) return [];
  const found = [];
  // Commands sit in code: a code span, or a line of a code block.
  const raw = read(f).split('\n');
  let fenced = false;
  raw.forEach((line, i) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      return;
    }
    const code = fenced ? [line] : [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const n = i + 1;
    for (const m of code.join('\n').matchAll(/\b(npm run|pnpm run|yarn run|bun run|pnpm|yarn)\s+([a-z][\w:.-]*\w)/g)) {
      const name = m[2];
      if (!m[1].endsWith('run') && /^(install|add|remove|dlx|exec|create|up|update|why|i|x|init|link|publish|test|run|store|workspace|recursive|outdated|audit|list|ls|env|import|rebuild|patch|config|version)$/.test(name)) continue;
      if (!scripts.includes(name)) found.push({ line: n, script: name });
    }
  });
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
    missingScripts: own ? missingScripts(f) : [],
    boosters: boosters(f),
    prohibitions: prohibitions(f),
  };
});

if (json) {
  console.log(JSON.stringify({ root, installed: Object.fromEntries([...foreign].map(([k, v]) => [k, [...v]])), files }, null, 2));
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
section('Paths that do not resolve', files.flatMap((e) => e.missingPaths.map((p) => `- ${e.file}:${p.line} \`${p.path}\``)));
section('Scripts package.json does not have', files.flatMap((e) => e.missingScripts.map((s) => `- ${e.file}:${s.line} \`${s.script}\``)));
section('Boosters and capitals', files.flatMap((e) => e.boosters.map((b) => `- ${e.file}:${b.line} ${b.words.join(', ')}`)));
section('Prohibitions: is each scoped, with its reason?', files.flatMap((e) => e.prohibitions.map((p) => `- ${e.file}:${p.line} ${p.text}`)));
console.log(out.join('\n'));
