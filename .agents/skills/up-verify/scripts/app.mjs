#!/usr/bin/env node
// Runs a disposable copy of an app, from the `json run` block of its harness file. It lives in the
// skill: a project holds the file, never this script. macOS and Linux.
//
//   node app.mjs start <harness file>    builds, seeds and serves a copy; prints url=, run=, evidence=
//   node app.mjs doctor <run folder>     says whether the copy can be trusted; exit 1 when it cannot
//   node app.mjs stop <run folder>       ends the copy and removes its data; keeps the log and evidence
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const KEYS = ['cwd', 'build', 'seed', 'serve', 'up', 'address', 'ready', 'wait', 'check', 'stop', 'env', 'pass'];
// What commands need to work at all. Anything else in the shell may be a real key, so it is named or left out.
const PASSED = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TMPDIR', 'TERM'];
const KEPT = ['app.log', 'evidence', 'copy.json'];

function fail(message) {
  console.error(message);
  process.exit(1);
}

const tail = (file) => readFileSync(file, 'utf8').split('\n').slice(-40).join('\n');

function readConfig(file) {
  if (!existsSync(file)) fail(`${file} does not exist.`);
  const block = /^```json run[^\n]*\n([\s\S]*?)^```/m.exec(readFileSync(file, 'utf8'))?.[1];
  if (!block) fail(`${file} has no \`\`\`json run block.`);
  let config;
  try {
    config = JSON.parse(block);
  } catch (error) {
    fail(`The json run block of ${file} does not parse: ${error.message}`);
  }
  const unknown = Object.keys(config).filter((key) => !KEYS.includes(key));
  if (unknown.length) fail(`${file} sets ${unknown.join(', ')}, which is not one of ${KEYS.join(', ')}.`);
  if (config.up && config.serve) fail(`${file} sets both \`up\` and \`serve\`: \`serve\` when this script runs the app, \`up\` when a tool of the project does.`);
  if (config.up && !config.stop) fail(`${file} sets \`up\` without \`stop\`: only the tool that runs the app can end it.`);
  if (config.address && !config.up) fail(`${file} sets \`address\` without \`up\`: an app that \`serve\` runs answers at {url}.`);
  const early = config.address ? ['build', 'seed', 'up', 'address', 'stop', 'env'].filter((key) => JSON.stringify(config[key] ?? '').includes('{url}')) : [];
  if (early.length) fail(`${file} uses {url} in ${early.join(', ')}: with \`address\` it is known only to \`ready\` and \`check\`.`);
  return config;
}

function freePort() {
  return new Promise((done, failed) => {
    const server = createServer().on('error', failed);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** Fills {run}, {port} and {url}; {port:api} is one more free port, the same wherever it is named. */
async function filler(config, run) {
  const text = JSON.stringify(config);
  const values = { run };
  for (const [, name] of text.matchAll(/\{(port(?::\w+)?)\}/g)) values[name] ??= await freePort();
  values.port ??= await freePort();
  values.url = `http://127.0.0.1:${values.port}`;
  const fill = (value) => String(value).replace(/\{(run|url|port(?::\w+)?)\}/g, (_, name) => values[name]);
  return { fill, values };
}

/**
 * A fingerprint of the code in the checkout, committed or not. Markdown is left out: writing in the
 * harness file does not make a running copy stale. Null outside git.
 */
function codeOf(root) {
  if (!root) return null;
  const scratch = mkdtempSync(join(tmpdir(), 'tree-'));
  try {
    const git = (args, env = {}) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...env } });
    const path = (name) => resolve(root, git(['rev-parse', '--git-path', name]).trim());
    // An index and an object store of its own, so the user's staging area and repository stay as they are.
    const env = { GIT_INDEX_FILE: join(scratch, 'index'), GIT_OBJECT_DIRECTORY: join(scratch, 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: path('objects') };
    mkdirSync(env.GIT_OBJECT_DIRECTORY);
    if (existsSync(path('index'))) cpSync(path('index'), env.GIT_INDEX_FILE);
    git(['add', '-A'], env);
    return Object.fromEntries(
      git(['ls-files', '-s', '-z'], env).split('\0').filter(Boolean).map((line) => line.split('\t')).filter(([, file]) => !file.endsWith('.md')).map(([entry, file]) => [file, entry.split(' ')[1]]),
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const rootOf = (dir) => {
  const { status, stdout } = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8' });
  return status === 0 ? stdout.trim() : null;
};

const startedAt = (pid) => spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).stdout.trim();

/** Whether anything of the copy still runs. The system reuses process ids, so the start time must match. */
function alive({ pid, since }) {
  if (!pid) return false;
  const now = startedAt(pid);
  if (now && now !== since) return false;
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Whether the app is up. In front of an app that a tool runs there is often a proxy, whose 404 means "not running". */
const answers = async ({ ready, up }) => {
  try {
    return (await fetch(ready, { redirect: 'manual', signal: AbortSignal.timeout(5000) })).status < (up ? 400 : 500);
  } catch {
    return false;
  }
};

/** Ends the copy's whole process group: a package manager that dies alone leaves the server behind. */
async function end(copy) {
  for (const [signal, tries] of [['SIGTERM', 50], ['SIGKILL', 20]]) {
    if (!alive(copy)) return;
    process.kill(-copy.pid, signal);
    for (let i = 0; i < tries && alive(copy); i++) await sleep(100);
  }
}

async function start(file) {
  if (!file) fail('Name the harness file, such as docs/agents/apps/web.md.');
  const path = resolve(file);
  const config = readConfig(path);
  const root = rootOf(dirname(path));
  const cwd = resolve(root ?? dirname(path), config.cwd ?? '.');
  if (!existsSync(cwd)) fail(`${cwd} does not exist: \`cwd\` is read from the root of the repository.`);

  const run = mkdtempSync(join(tmpdir(), `${basename(path, '.md')}-verify-`));
  const evidence = join(run, 'evidence');
  mkdirSync(evidence);
  const { fill, values } = await filler(config, run);
  const env = Object.fromEntries([...PASSED, ...(config.pass ?? [])].filter((name) => name in process.env).map((name) => [name, process.env[name]]));
  for (const [name, value] of Object.entries(config.env ?? {})) env[name] = fill(value);

  const logFile = join(run, 'app.log');
  const log = openSync(logFile, 'a');
  const copy = { root, cwd, env: Object.keys(env), up: Boolean(config.up), url: config.serve || config.up ? values.url : null };
  const save = () => writeFileSync(join(run, 'copy.json'), JSON.stringify(copy, null, 2));
  copy.values = Object.fromEntries(Object.entries(config.env ?? {}).map(([name, value]) => [name, fill(value)]));
  copy.stop = config.stop ? fill(config.stop) : null;
  const at = (url) => {
    values.url = url;
    if (copy.url) copy.url = url;
    copy.check = config.check ? fill(config.check) : null;
    copy.ready = new URL(fill(config.ready ?? '/'), url).href;
    save();
  };
  at(values.url);
  const giveUp = async (why) => {
    console.error(`${why}\n${tail(logFile)}\nLog: ${logFile}`);
    await stop(run);
    process.exit(1);
  };
  /** Where the project's tool put the app; null while it does not say. */
  const address = () => {
    const { status, stdout } = spawnSync('sh', ['-c', fill(config.address)], { cwd, env, encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', log] });
    const last = stdout?.trim().split('\n').at(-1) ?? '';
    return status === 0 && /^https?:\/\//.test(last) && URL.canParse(last) ? last.replace(/\/$/, '') : null;
  };

  // The tool may already be running this app for someone else: ending or rebuilding it would be theirs to decide.
  const before = config.address ? address() : null;
  if (before) {
    at(before);
    if (await answers(copy)) {
      rmSync(run, { recursive: true, force: true });
      fail(`The app already runs at ${before}, and this script did not start it here. If it is yours, stop it with \`${copy.stop}\` and start again. If it may be someone else's, leave it.`);
    }
  }

  for (const step of ['build', 'seed']) {
    if (!config[step]) continue;
    const { status } = spawnSync('sh', ['-c', fill(config[step])], { cwd, env, stdio: ['ignore', log, log] });
    if (status !== 0) await giveUp(`\`${step}\` failed: ${config[step]}`);
  }
  if (config.up) {
    const { status } = spawnSync('sh', ['-c', fill(config.up)], { cwd, env, stdio: ['ignore', log, log] });
    if (status !== 0) await giveUp(`\`up\` failed: ${config.up}`);
    const url = config.address ? address() : values.url;
    if (!url) await giveUp(`\`address\` printed no http address: ${config.address}`);
    at(url);
  }
  copy.code = codeOf(root);
  save();

  if (config.serve) {
    const child = spawn('sh', ['-c', fill(config.serve)], { cwd, env, detached: true, stdio: ['ignore', log, log] });
    child.unref();
    copy.pid = child.pid;
    copy.since = startedAt(child.pid);
    save();
  }
  if (copy.url) {
    const limit = Date.now() + (config.wait ?? 60) * 1000;
    while (!(await answers(copy))) {
      if (config.serve && !alive(copy)) await giveUp('`serve` ended before the app answered.');
      if (Date.now() > limit) await giveUp(`Nothing answered at ${copy.ready} within ${config.wait ?? 60} s.`);
      await sleep(200);
    }
  }
  closeSync(log);
  console.log(`${copy.url ? `url=${copy.url}\n` : ''}run=${run}\nevidence=${evidence}`);
}

function readCopy(run) {
  if (!run) fail('Name the run folder that `start` printed.');
  const file = join(run, 'copy.json');
  // A folder without the record is not a copy's: `stop` removes what it is given.
  if (!isAbsolute(run) || !existsSync(file)) fail(`${run} is not a run folder of this script.`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const envOf = (copy) => ({ ...Object.fromEntries(copy.env.filter((name) => name in process.env).map((name) => [name, process.env[name]])), ...copy.values });

async function doctor(run) {
  const copy = readCopy(run);
  const say = (good, text) => {
    if (!good) process.exitCode = 1;
    console.log(`${good ? 'ok  ' : 'FAIL'}  ${text}`);
  };
  if (copy.stopped) return say(false, 'the copy was stopped: start a new one');
  if (copy.url) {
    if (!copy.up) say(alive(copy), 'the process this copy started is running');
    say(await answers(copy), `${copy.ready} answers`);
  }
  if (copy.code) {
    const now = codeOf(copy.root);
    const changed = [...new Set([...Object.keys(copy.code), ...Object.keys(now)])].filter((name) => copy.code[name] !== now[name]);
    say(!changed.length, changed.length ? `the code changed since this copy was built, so start a new one: ${changed.slice(0, 5).join(', ')}${changed.length > 5 ? ` and ${changed.length - 5} more` : ''}` : "it is this checkout's code");
  } else console.log('--    outside git: whether it is the current code was not checked');
  if (copy.check) {
    const { status, stdout, stderr } = spawnSync('sh', ['-c', copy.check], { cwd: copy.cwd, env: envOf(copy), encoding: 'utf8', timeout: 60_000 });
    say(status === 0, `check: ${copy.check}${status === 0 ? '' : `\n${`${stdout}${stderr}`.trim().slice(-1000)}`}`);
  }
}

async function stop(run) {
  const copy = readCopy(run);
  if (copy.stop && !copy.stopped) {
    const { status, stderr } = spawnSync('sh', ['-c', copy.stop], { cwd: copy.cwd, env: envOf(copy), encoding: 'utf8', timeout: 120_000 });
    if (status !== 0) console.error(`\`stop\` failed: ${copy.stop}\n${stderr}`);
    if (copy.up) {
      for (let i = 0; status === 0 && i < 50 && (await answers(copy)); i++) await sleep(200);
      if (status !== 0 || (await answers(copy))) fail(`The app may still run at ${copy.url}: its data is left in place. End it with the project's tool, then run \`stop\` again.`);
    }
  }
  await end(copy);
  if (alive(copy)) fail(`The copy still runs, as process group ${copy.pid}: its data is left in place.`);
  for (const entry of readdirSync(run)) if (!KEPT.includes(entry)) rmSync(join(run, entry), { recursive: true, force: true });
  writeFileSync(join(run, 'copy.json'), JSON.stringify({ ...copy, code: null, stopped: true }, null, 2));
}

const [job, target] = process.argv.slice(2);
const jobs = { start, doctor, stop };
if (!jobs[job]) fail('Usage: node app.mjs start <harness file> | doctor <run folder> | stop <run folder>');
await jobs[job](target);
