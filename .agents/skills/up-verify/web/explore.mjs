#!/usr/bin/env node
// Presses and types its way through a web app with Bombadil, and checks the rules after every action.
// It judges the run itself as well: one that pressed nothing, or missed a page it was sent to, is no
// pass. It lives in the skill and leaves the project alone: Bombadil is downloaded once per machine,
// into the user's cache.
//
//   node explore.mjs --self-test
//   node explore.mjs --look       prints the look of a walk: an expression to evaluate in the page
//   node explore.mjs <origin> [--start /path]... [--expect /path]... [--seconds 60] [--out <dir>]
//                    [--rules <file>] [--allow-host <host>] [-- <more options for bombadil>]
//
// Exit: 0 every rule held · 2 a rule was broken · 1 the run proves nothing.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { expression } from './look.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BOMBADIL_VERSION = '0.9.0'; // Its rule format still changes between versions, so general.ts goes with this one.
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const MIN_ACTIONS = 10; // Fewer presses and entries than this in a run means the app was barely touched.
const ENOUGH = 0.5; // The time limit counts Chrome's start too: below this share of it, the run was cut short.
const UNSETTLED_MS = 1000; // A run that ends this long into a blank or loading page leaves its rules undecided.
const SCREENS_NAMED = 15; // Of the screens that share a path, how many are printed.
const AT_ONCE = 3; // Browsers side by side: more of them slow each other, and time limits start to lie.

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'self-test': { type: 'boolean', default: false },
    look: { type: 'boolean', default: false },
    start: { type: 'string', multiple: true, default: [] },
    expect: { type: 'string', multiple: true, default: [] },
    seconds: { type: 'string', default: '60' },
    out: { type: 'string' },
    rules: { type: 'string' },
    'allow-host': { type: 'string', multiple: true, default: [] },
  },
});
const [origin, ...extra] = positionals;
let MODULES; // Set once the arguments make sense: a refused address downloads nothing.

function stop(message) {
  console.error(message);
  process.exit(1);
}

/** The node_modules folder that holds Bombadil, downloaded on the first use. */
function bombadil() {
  const cache = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'epicparty-skills');
  const home = join(cache, `bombadil-${BOMBADIL_VERSION}`);
  const modules = join(home, 'node_modules');
  if (existsSync(join(modules, '.bin', 'bombadil'))) return modules;
  console.error(`Downloading Bombadil ${BOMBADIL_VERSION} (about 50 MB, once per machine) into ${home}`);
  mkdirSync(cache, { recursive: true });
  // Beside its final place and then renamed, so that two agents starting at once never share half a download.
  const partial = mkdtempSync(join(cache, 'partial-'));
  writeFileSync(join(partial, 'package.json'), '{"private":true}');
  const { status, error, stderr } = spawnSync(
    'npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', `@antithesishq/bombadil@${BOMBADIL_VERSION}`],
    { cwd: partial, encoding: 'utf8' },
  );
  if (status !== 0) {
    rmSync(partial, { recursive: true, force: true });
    stop(`Bombadil could not be downloaded, so nothing was explored: walk the app instead.\n${error?.message ?? stderr.slice(-1000)}`);
  }
  try {
    renameSync(partial, home);
  } catch {
    rmSync(partial, { recursive: true, force: true }); // Another agent was first.
  }
  return modules;
}

/** Puts the rules in a folder where their imports resolve. Returns the file to explore with. */
function specIn(out) {
  const spec = join(out, 'spec');
  rmSync(spec, { recursive: true, force: true });
  mkdirSync(spec);
  symlinkSync(MODULES, join(spec, 'node_modules'));
  for (const file of ['general.ts', 'look.mjs', 'steer.ts']) cpSync(join(HERE, file), join(spec, file));
  if (!options.rules) return join(spec, 'general.ts');
  if (!existsSync(options.rules)) stop(`${options.rules} does not exist.`);
  if (!/from ["']\.\/general\.ts["']/.test(readFileSync(options.rules, 'utf8'))) {
    stop(`${options.rules} leaves the general rules and the explorer's actions out: start it with \`export * from "./general.ts";\`.`);
  }
  cpSync(options.rules, join(spec, 'rules.ts'));
  return join(spec, 'rules.ts');
}

function run(args, onLine) {
  return new Promise((done, fail) => {
    const child = spawn(join(MODULES, '.bin', 'bombadil'), args, { cwd: tmpdir(), stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '';
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', (line) => {
        if (/\b(error|warn|cannot)\b/i.test(line)) tail = `${tail}\n${line}`.slice(-2000);
        onLine?.(line);
      });
    }
    child.on('error', fail);
    child.on('close', (code) => done({ code, tail }));
  });
}

/** A screen's address inside the app. Some apps keep the screen in the query or the hash, on a single path. */
const screenOf = (url) => {
  const { pathname, search, hash } = new URL(url);
  return pathname + search + hash;
};

/** Whether a screen that was reached is the one named: the same path, with at least the query and the hash it names. */
function isScreen(reached, named) {
  const [at, wanted] = [reached, named].map((screen) => new URL(screen, 'http://app'));
  return at.pathname === wanted.pathname && (!wanted.hash || at.hash === wanted.hash) &&
    [...wanted.searchParams].every(([name, value]) => at.searchParams.getAll(name).includes(value));
}

/** The screens reached, one line a path. What was typed can end up in the address, so only the most seen are named. */
function list(reached) {
  const paths = {};
  for (const [screen, states] of Object.entries(reached)) {
    const path = screen.split(/[?#]/)[0];
    paths[path] ??= { states: 0, ways: [] };
    paths[path].states += states;
    if (screen !== path) paths[path].ways.push([screen.slice(path.length), states]);
  }
  return Object.entries(paths).sort().map(([path, { states, ways }]) => {
    const most = ways.sort((a, b) => b[1] - a[1]).slice(0, SCREENS_NAMED).map(([way, n]) => `${way} (${n})`);
    if (ways.length > SCREENS_NAMED) most.push(`${ways.length - SCREENS_NAMED} more`);
    return `  ${path} (${states})${most.length ? `: ${most.join(', ')}` : ''}`;
  }).join('\n') || '  none';
}

/** One exploration from one page: what it did, where it got to, and which rules broke. */
async function explore(url, rules, seconds, base) {
  const trace = `${base}.bin`;
  const log = [];
  const { code, tail } = await run(
    ['browser', 'test', url, rules, '--headless', '--time-limit', `${seconds}s`, '--output-path', trace, ...extra],
    (line) => log.push(line),
  );
  writeFileSync(`${base}.log`, log.join('\n'));

  const broken = {};
  log.forEach((line, i) => {
    const rule = /^(\w+) was violated:/.exec(line)?.[1];
    if (!rule) return;
    broken[rule] ??= { times: 0, first: log.slice(i + 1, i + 40).join('\n').split(/\n\d\d:\d\d\.\d+ |\n\w+ was violated:/)[0].trim() };
    broken[rule].times += 1;
  });

  const pages = {};
  const actions = {};
  let waiting = null; // Since when the page has been blank, loading or without a way on.
  let first = null;
  let last = 0;
  let at = url;
  if (existsSync(trace)) {
    await run(['trace', '--json', trace], (line) => {
      let state;
      try {
        state = JSON.parse(line).metadata;
      } catch {
        return;
      }
      if (!state?.state?.url) return;
      at = state.state.url;
      const inside = new URL(at).origin === new URL(url).origin;
      const screen = inside ? screenOf(at) : at;
      pages[screen] = (pages[screen] ?? 0) + 1;
      last = state.timestamp / 1000;
      first ??= last;
      const page = state.snapshots?.find(({ name }) => name === 'page')?.value;
      waiting = page && (page.blank || page.busy || page.controls === 0) ? (waiting ?? last) : null;
      const kind = typeof state.action === 'object' && state.action ? Object.keys(state.action)[0] : state.action;
      if (kind) actions[kind] = (actions[kind] ?? 0) + 1;
    });
  }
  // Outside the app the explorer has nothing to press, and gives up: what took it there is the finding.
  const strayed = code === 1 && new URL(at).origin !== new URL(url).origin;
  if (strayed) {
    const press = log.findLast((line) => /^\d\d:\d\d\.\d+ /.test(line));
    broken.staysInTheApp = { times: 1, first: `The app was left for ${at}, by: ${press}` };
  }
  return { url, strayed, explored: (last - (first ?? last)) / 1000, code: strayed ? 2 : code, tail, trace, broken, pages, actions, unsettled: waiting === null ? 0 : last - waiting, acted: (actions.Click ?? 0) + (actions.TypeText ?? 0) };
}

/** Runs the jobs a few at a time, and keeps their order. */
async function pool(jobs) {
  const results = [];
  const queue = jobs.entries();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const [i, job] of queue) results[i] = await job();
  }));
  return results;
}

/** Serves broken.html, and says which general rules were never seen failing on it. */
async function selfTest(out) {
  MODULES = bombadil();
  const server = createServer((request, response) => {
    if (request.url !== '/') return response.writeHead(404, { 'content-type': 'text/html' }).end('<p>Not found</p>');
    response.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync(join(HERE, 'broken.html')));
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  const general = readFileSync(join(HERE, 'general.ts'), 'utf8');
  const all = [
    ...[...general.matchAll(/^export const (\w+) = always\(/gm)].map((m) => m[1]),
    ...(/export \{([^}]*)\} from "[^"]*\/properties"/.exec(general)?.[1].match(/\w+/g) ?? []),
  ];
  // Through the app's own rules when they are given, so that their imports are tried too, and a rule they leave out is named.
  const spec = specIn(out);
  const own = options.rules ? readFileSync(spec, 'utf8').replace(/^\s*\/\/.*$/gm, '') : '';
  const kept = /export \{([^}]*)\} from ["']\.\/general/.exec(own)?.[1].match(/\w+/g);
  const rules = kept ? all.filter((rule) => kept.includes(rule)) : all;
  for (const rule of all) if (!rules.includes(rule)) console.log(`left out      ${rule}`);
  const result = await explore(`http://127.0.0.1:${server.address().port}/`, spec, 45, join(out, 'self-test'));
  server.close();
  const silent = rules.filter((rule) => !result.broken[rule]);
  for (const rule of rules) console.log(`${silent.includes(rule) ? 'NEVER FAILED' : 'seen failing'}  ${rule}`);
  if (rules.length === 0 || silent.length) stop(`\n${silent.length} of ${rules.length} rules cannot be trusted yet. Log: ${join(out, 'self-test.log')}\n${result.tail}`);
  console.log(`\nAll ${rules.length} general rules can fail.`);
}

async function main() {
  if (options.look) return console.log(expression);
  const out = options.out ? resolve(options.out) : mkdtempSync(join(tmpdir(), 'explore-'));
  mkdirSync(out, { recursive: true });
  if (options['self-test']) return selfTest(out);

  if (!origin) stop('Name the origin to explore, such as http://127.0.0.1:4310.');
  const { hostname } = new URL(origin);
  if (!LOOPBACK.has(hostname) && !options['allow-host'].includes(hostname)) {
    stop(`${hostname} is not this machine. An exploration presses every button it finds, so it runs against a disposable copy.`);
  }
  await fetch(origin).catch(() => stop(`Nothing answers at ${origin}. Is the app still starting?`));
  const seconds = Number(options.seconds);
  if (!(seconds > 0)) stop('--seconds takes a number of seconds.');

  MODULES = bombadil();
  const spec = specIn(out);
  const starts = options.start.length ? options.start : ['/'];
  const stamp = new Date().toISOString().replace(/\W/g, '').slice(0, 15);
  const results = await pool(starts.map((start, i) => () =>
    explore(new URL(start, origin).href, spec, seconds, join(out, `${stamp}-${i + 1}`))));

  const reached = {};
  const doubts = [];
  for (const [i, result] of results.entries()) {
    for (const [path, states] of Object.entries(result.pages)) reached[path] = (reached[path] ?? 0) + states;
    console.log(`From ${starts[i]}: ${result.explored.toFixed(1)} s of exploring, ${JSON.stringify(result.actions)}\n  trace: ${result.trace}`);
    if (result.code !== 0 && result.code !== 2) doubts.push(`the run from ${starts[i]} ended with exit ${result.code}:\n${result.tail}`);
    if (result.unsettled > UNSETTLED_MS && !Object.keys(result.broken).length) {
      doubts.push(`the run from ${starts[i]} ended on a page that had been blank, loading or without a control for ${(result.unsettled / 1000).toFixed(1)} s: run it longer`);
    } else if (!result.strayed && result.explored < seconds * ENOUGH) {
      doubts.push(`the run from ${starts[i]} explored for ${result.explored.toFixed(1)} s of its ${seconds}: the rest went to starting Chrome. Give it more, or fewer runs at once`);
    }
    if (result.acted < MIN_ACTIONS) doubts.push(`the run from ${starts[i]} pressed or typed ${result.acted} times, under ${MIN_ACTIONS}`);
  }
  console.log(`\nPages reached:\n${list(reached)}`);
  for (const named of new Set([...options.start, ...options.expect].map((p) => screenOf(new URL(p, origin))))) {
    if (!Object.keys(reached).some((screen) => screen.startsWith('/') && isScreen(screen, named))) doubts.push(`${named} was never reached`);
  }

  const broken = results.flatMap((result) => Object.entries(result.broken).map(([rule, found]) => ({ rule, ...found, from: result })));
  for (const { rule, times, first, from } of broken) {
    console.log(`\nBROKEN ${rule}, ${times} time(s), from ${screenOf(from.url)}\n${first}`);
  }
  if (broken.length) {
    console.log(`\nSee the states of a trace, with pictures:\n  ${join(MODULES, '.bin', 'bombadil')} trace --json --state <from>..<to> --screenshots ${join(out, 'pictures')} <trace>`);
  }
  if (doubts.length) console.log(`\nThis run proves nothing about what it missed:\n${doubts.map((doubt) => `- ${doubt}`).join('\n')}`);
  if (broken.length) process.exitCode = 2;
  else if (doubts.length) process.exitCode = 1;
  else console.log('\nEvery rule held on the pages above.');
}

await main();
