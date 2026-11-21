#!/usr/bin/env node
/**
 * `pnpm doctor` – sprawdza, czy stacja robocza jest gotowa do pracy z YardSlot.
 * Działa na Windows, macOS i Linux (tylko wbudowane moduły Node, bez bash).
 *
 * Sprawdza: wersje narzędzi, działanie Dockera, plik .env, wolne porty
 * (port zajęty przez kontener YardSlot jest OK) oraz stan usług docker compose.
 * Kod wyjścia 1, jeśli którykolwiek warunek obowiązkowy nie jest spełniony.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

const REQUIRED_NODE_MAJOR = Number(readFileSync(join(ROOT, '.node-version'), 'utf8').trim());
const REQUIRED_PNPM = String(pkg.packageManager).replace(/^pnpm@/, '');

const results = [];
const ok = (name, detail) => results.push({ level: 'ok', name, detail });
const warn = (name, detail) => results.push({ level: 'warn', name, detail });
const fail = (name, detail) => results.push({ level: 'fail', name, detail });

/**
 * Uruchamia polecenie i zwraca stdout (lub null, gdy brak programu / błąd).
 * Na Windows pnpm/gh to pliki .cmd, więc potrzebna jest powłoka – przekazujemy wtedy
 * jedną linię polecenia (argumenty są stałymi z tego pliku, nie danymi od użytkownika).
 */
function run(cmd, args) {
  const opts = { cwd: ROOT, encoding: 'utf8', windowsHide: true };
  const res =
    process.platform === 'win32'
      ? spawnSync([cmd, ...args].join(' '), { ...opts, shell: true })
      : spawnSync(cmd, args, opts);
  if (res.error || res.status !== 0) return null;
  return res.stdout.trim();
}

function firstVersion(text) {
  return text?.match(/\d+\.\d+(\.\d+)?/)?.[0] ?? null;
}

function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function parseDotenv(path) {
  const env = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return env;
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, '127.0.0.1');
  });
}

// --- 1. Narzędzia --------------------------------------------------------
const nodeVersion = process.versions.node;
if (Number(nodeVersion.split('.')[0]) >= REQUIRED_NODE_MAJOR) {
  ok('Node.js', `v${nodeVersion}`);
} else {
  fail(
    'Node.js',
    `v${nodeVersion} – wymagany ${REQUIRED_NODE_MAJOR}.x (winget upgrade OpenJS.NodeJS.LTS)`,
  );
}

const pnpmVersion = firstVersion(run('pnpm', ['--version']));
if (!pnpmVersion) {
  fail('pnpm', 'brak – npm i -g corepack && corepack enable pnpm');
} else if (compareVersions(pnpmVersion, REQUIRED_PNPM) >= 0) {
  ok('pnpm', pnpmVersion);
} else {
  fail(
    'pnpm',
    `${pnpmVersion} – wymagany ${REQUIRED_PNPM} (corepack install -g pnpm@${REQUIRED_PNPM})`,
  );
}

const gitVersion = firstVersion(run('git', ['--version']));
if (gitVersion) ok('Git', gitVersion);
else fail('Git', 'brak – winget install Git.Git');

const autocrlf = run('git', ['config', '--get', 'core.autocrlf']);
if (autocrlf === 'true') {
  warn('Git core.autocrlf', 'true – zalecane false (końce linii LF wymusza .gitattributes)');
}

const ghVersion = firstVersion(run('gh', ['--version']));
if (ghVersion) ok('GitHub CLI', ghVersion);
else warn('GitHub CLI', 'brak (opcjonalne) – winget install GitHub.cli');

// --- 2. Docker -------------------------------------------------------------
const dockerVersion = firstVersion(run('docker', ['--version']));
let dockerRunning = false;
if (!dockerVersion) {
  fail('Docker', 'brak – winget install Docker.DockerDesktop');
} else {
  const engine = run('docker', ['info', '--format', '{{.ServerVersion}}']);
  if (engine) {
    dockerRunning = true;
    ok('Docker Engine', engine);
  } else {
    fail('Docker Engine', 'nie odpowiada – uruchom Docker Desktop i poczekaj na "Engine running"');
  }
  const compose = firstVersion(run('docker', ['compose', 'version', '--short']));
  if (compose) ok('Docker Compose', compose);
  else fail('Docker Compose', 'brak pluginu compose');
}

// --- 3. Plik .env ------------------------------------------------------------
const envPath = join(ROOT, '.env');
const exampleEnv = parseDotenv(join(ROOT, '.env.example'));
let env = exampleEnv;
if (existsSync(envPath)) {
  env = { ...exampleEnv, ...parseDotenv(envPath) };
  const missing = Object.keys(exampleEnv).filter((k) => !(k in parseDotenv(envPath)));
  if (missing.length) warn('.env', `brakuje kluczy z .env.example: ${missing.join(', ')}`);
  else ok('.env', 'obecny, zawiera wszystkie klucze z .env.example');
} else {
  fail('.env', 'brak – skopiuj wzór: Copy-Item .env.example .env');
}

// --- 4. Porty i usługi docker compose ---------------------------------------
/** Porty publikowane przez działające kontenery projektu (compose project "yardslot"). */
const ourPorts = new Set();
const serviceState = new Map();
if (dockerRunning) {
  // `docker ps` zamiast `docker compose ps`: działa także bez pliku .env
  // (compose odmawia pracy, gdy brakuje wymaganych zmiennych, np. POSTGRES_PASSWORD).
  const ps = run('docker', [
    'ps',
    '--all',
    '--filter',
    'label=com.docker.compose.project=yardslot',
    '--format',
    'json',
  ]);
  for (const line of (ps ?? '').split(/\r?\n/).filter(Boolean)) {
    try {
      const c = JSON.parse(line);
      const service = /com\.docker\.compose\.service=([^,]+)/.exec(c.Labels ?? '')?.[1];
      const health = /\((healthy|unhealthy|health: starting)\)/.exec(c.Status ?? '')?.[1];
      if (service) serviceState.set(service, health ?? c.State);
      for (const m of String(c.Ports ?? '').matchAll(/:(\d+)->/g)) ourPorts.add(Number(m[1]));
    } catch {
      /* nieoczekiwany format – pomijamy */
    }
  }
}

const ports = [
  ['PostgreSQL', Number(env.POSTGRES_PORT ?? 5432), 'postgres'],
  ['Redis', Number(env.REDIS_PORT ?? 6379), 'redis'],
  ['Mailpit SMTP', Number(env.MAILPIT_SMTP_PORT ?? 1025), 'mailpit'],
  ['Mailpit UI', Number(env.MAILPIT_UI_PORT ?? 8025), 'mailpit'],
  ['API', Number(env.API_PORT ?? 3000), null],
  ['Web (Vite)', Number(env.WEB_PORT ?? 5173), null],
];
for (const [label, port, service] of ports) {
  if (await isPortFree(port)) {
    ok(`Port ${port}`, `${label} – wolny`);
  } else if (service && ourPorts.has(port)) {
    ok(`Port ${port}`, `${label} – zajęty przez kontener YardSlot (OK)`);
  } else if (!service) {
    warn(
      `Port ${port}`,
      `${label} – zajęty (może to działające \`pnpm dev\`); inaczej zmień w .env`,
    );
  } else {
    fail(`Port ${port}`, `${label} – zajęty przez inny program; zmień port w .env`);
  }
}

if (dockerRunning) {
  for (const service of ['postgres', 'redis', 'mailpit']) {
    const state = serviceState.get(service);
    if (state === 'healthy') ok(`Usługa ${service}`, 'healthy');
    else if (!state) warn(`Usługa ${service}`, 'nie działa – pnpm infra:up');
    else warn(`Usługa ${service}`, `${state} – sprawdź: docker compose logs ${service}`);
  }
}

// --- Raport ---------------------------------------------------------------
const icon = { ok: '✔', warn: '!', fail: '✖' };
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const color = useColor
  ? { ok: '\x1b[32m', warn: '\x1b[33m', fail: '\x1b[31m' }
  : { ok: '', warn: '', fail: '' };
const reset = useColor ? '\x1b[0m' : '';
const width = Math.max(...results.map((r) => r.name.length));

console.log('\nYardSlot – kontrola środowiska\n');
for (const r of results) {
  console.log(`  ${color[r.level]}${icon[r.level]}${reset} ${r.name.padEnd(width)}  ${r.detail}`);
}

const failures = results.filter((r) => r.level === 'fail').length;
const warnings = results.filter((r) => r.level === 'warn').length;
console.log(
  `\n${failures ? color.fail : color.ok}${failures} błędów${reset}, ${warnings} ostrzeżeń\n`,
);
process.exitCode = failures ? 1 : 0;
