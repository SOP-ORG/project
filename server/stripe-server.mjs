import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import ts from 'typescript';
import { createPaymentEngine } from './payment-engine.mjs';
import { createStripeGateway, isTestSecret, verifyStripeEvent } from './stripe-gateway.mjs';
import {
  emulatorIdentity,
  fixtureBase,
  fixtureProject,
  openStripeFixtures,
} from './stripe-fixtures.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const envFile = resolve(root, 'server/.env.local');
if (process.env.STRIPE_LOAD_ENV !== '0' && existsSync(envFile)) process.loadEnvFile(envFile);
const secret = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY?.trim() ?? '';
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '';
if (secret && !isTestSecret(secret)) throw new Error('A Stripe test secret key is required.');
const rate = Number(process.env.STRIPE_USD_PER_JOD || '1.41');
const port = Number(process.env.STRIPE_PORT || '3001');
const origin = process.env.STRIPE_APP_ORIGIN || 'http://localhost:4200';
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
)
  throw new Error('Invalid local server configuration.');

async function loadEnvironment(name) {
  const configSource = await readFile(resolve(root, 'src/environments', name), 'utf8');
  const compiled = ts.transpileModule(configSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = await import(
    'data:text/javascript;base64,' + Buffer.from(compiled).toString('base64')
  );
  return module.environment;
}
const configPath = resolve(root, 'src/environments/environment.stripe-test.local.ts');
const environment = await loadEnvironment(
  existsSync(configPath) ? 'environment.stripe-test.local.ts' : 'environment.ts',
);

const resources = [
  'users',
  'orders',
  'rentals',
  'bookings',
  'products',
  'deliveries',
  'notifications',
];
const allowedHosts = new Set(
  (process.env.STRIPE_TEST_MOCKAPI_HOSTS ?? '').split(',').map((s) => s.trim()),
);
const apiResources = Object.fromEntries(resources.map((type) => [type, environment.api[type]]));
const localFixtures =
  process.env.STRIPE_LOCAL_FIXTURES === '1' &&
  origin === 'http://localhost:4201' &&
  !environment.production &&
  environment.stripeTestPayments === true &&
  environment.firebase.projectId === fixtureProject &&
  resources.every((type) => apiResources[type] === fixtureBase + '/' + type);
const isolated =
  localFixtures ||
  (environment.stripeTestPayments === true &&
    !!process.env.STRIPE_TEST_FIREBASE_PROJECT &&
    environment.firebase.projectId === process.env.STRIPE_TEST_FIREBASE_PROJECT &&
    resources.every((type) => {
      try {
        const url = new URL(apiResources[type]);
        return (
          url.protocol === 'https:' &&
          url.hostname.endsWith('.mockapi.io') &&
          allowedHosts.has(url.hostname) &&
          !url.username &&
          !url.password &&
          !url.port &&
          !url.search &&
          !url.hash &&
          !url.pathname.endsWith('/')
        );
      } catch {
        return false;
      }
    }));
const credentialsReady =
  isTestSecret(secret) &&
  /^pk_test_[A-Za-z0-9]+$/.test(publishableKey) &&
  /^whsec_[A-Za-z0-9]+$/.test(webhookSecret);
const ready = isolated && credentialsReady;
const datasetId = createHash('sha256')
  .update(JSON.stringify([environment.firebase.projectId, apiResources]))
  .digest('hex')
  .slice(0, 16);

async function jsonFetch(url, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 404 && init.emptyOn404) return [];
  if (!response.ok) {
    const problem = await response.text().catch(() => '');
    const quota = /limit|quota|maximum|capacity/i.test(problem);
    console.warn('Payment storage request failed', { status: response.status, quota });
    throw new Error('STORAGE_UNAVAILABLE');
  }
  return response.json();
}
function remoteRepository(endpoints) {
  function apiUrl(type, id) {
    const raw = endpoints[type];
    if (!raw || !/^https:\/\/[^/]+\.mockapi\.io\//.test(raw))
      throw new Error('STORAGE_UNAVAILABLE');
    return `${raw}${id ? `/${encodeURIComponent(id)}` : ''}`;
  }
  return {
    get: (type, id) => jsonFetch(apiUrl(type, id)),
    async all(type, query = {}) {
      const rows = await jsonFetch(`${apiUrl(type)}?${new URLSearchParams(query)}`, {
        emptyOn404: true,
      });
      if (!Array.isArray(rows)) throw new Error('STORAGE_UNAVAILABLE');
      return rows.filter((r) =>
        Object.entries(query).every(([k, v]) => String(r[k]) === String(v)),
      );
    },
    save: (type, item) =>
      jsonFetch(apiUrl(type, item.id), { method: 'PUT', body: JSON.stringify(item) }),
    add: (type, item) => jsonFetch(apiUrl(type), { method: 'POST', body: JSON.stringify(item) }),
  };
}
const journalDir = resolve(root, 'server/.data');
const fixtures = localFixtures
  ? await openStripeFixtures(resolve(journalDir, 'stripe-fixtures.json'))
  : null;

const stripe = createStripeGateway(secret);
function createWorkspaceEngine(repo, filename) {
  const journal = resolve(journalDir, filename);
  const store = {
    data: existsSync(journal) ? JSON.parse(readFileSync(journal, 'utf8')) : {},
    async save() {
      await mkdir(journalDir, { recursive: true });
      await writeFile(journal + '.tmp', JSON.stringify(this.data, null, 2), { mode: 0o600 });
      await rename(journal + '.tmp', journal);
    },
  };
  return createPaymentEngine({ repo, store, usdRate: rate, stripe });
}
const repo = fixtures?.repo ?? remoteRepository(apiResources);
const engine = createWorkspaceEngine(repo, 'stripe-test-' + datasetId + '.json');
const primary = await primaryWorkspace();

async function primaryWorkspace() {
  if (!credentialsReady || process.env.STRIPE_PRIMARY_ENABLED !== '1') return null;
  const primaryEnv = await loadEnvironment('environment.local.ts');
  if (primaryEnv.firebase.projectId === fixtureProject)
    throw new Error('Invalid primary Firebase project');
  const endpoints = Object.fromEntries(resources.map((type) => [type, primaryEnv.api[type]]));
  const workspaceKey = createHash('sha256')
    .update(JSON.stringify([primaryEnv.firebase.projectId, endpoints]))
    .digest('hex')
    .slice(0, 16);
  const database = remoteRepository(endpoints);
  return {
    engine: createWorkspaceEngine(database, 'stripe-primary-' + workspaceKey + '.json'),
    env: primaryEnv,
    repo: database,
  };
}

async function authenticate(request, env, userRepo, identityHost) {
  const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.headers.authorization ?? '');
  if (!match || match[1].length > 8192) throw new Error('UNAUTHENTICATED');
  const response = await fetch(
    identityHost + '/v1/accounts:lookup?key=' + encodeURIComponent(env.firebase.apiKey),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: match[1] }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) throw new Error('UNAUTHENTICATED');
  const identity = (await response.json()).users?.[0];
  let claims;
  try {
    claims = JSON.parse(Buffer.from(match[1].split('.')[1], 'base64url').toString());
  } catch {
    throw new Error('UNAUTHENTICATED');
  }
  if (
    !identity?.localId ||
    identity.disabled ||
    claims.sub !== identity.localId ||
    claims.aud !== env.firebase.projectId ||
    claims.iss !== 'https://securetoken.google.com/' + env.firebase.projectId
  )
    throw new Error('UNAUTHENTICATED');
  const users = await userRepo.all('users', { firebaseUid: identity.localId });
  if (users.length !== 1 || users[0].role !== 'Customer' || users[0].status !== 'Approved')
    throw new Error('NOT_ALLOWED');
  return { id: users[0].id };
}

async function readRaw(request, maxBytes) {
  const parts = [];
  let length = 0;
  for await (const part of request) {
    length += part.length;
    if (length > maxBytes) throw new Error('INVALID_REQUEST');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function readBody(request) {
  if (!request.headers['content-type']?.startsWith('application/json'))
    throw new Error('INVALID_REQUEST');
  try {
    const body = JSON.parse(await readRaw(request, 4096));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new Error('INVALID_REQUEST');
  }
}
const codes = new Set([
  'NOT_ALLOWED',
  'UNAUTHENTICATED',
  'INVALID_REQUEST',
  'INVALID_AMOUNT',
  'INVALID_TRANSITION',
  'PAYMENT_EXPIRED',
  'NOT_SIGNED',
  'NO_DELIVERY_COMPANY',
  'REQUEST_CHANGED',
  'PAYMENT_MISMATCH',
  'INVALID_SIGNATURE',
  'PAYMENT_PENDING',
  'STRIPE_UNAVAILABLE',
  'STORAGE_UNAVAILABLE',
  'STRIPE_NOT_CONFIGURED',
]);
let queue = Promise.resolve();
const server = createServer((request, response) => {
  // One writer for this local journal and MockAPI side effects, including simultaneous double clicks.
  const run = async () => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (status, body) => {
      response.writeHead(status);
      response.end(JSON.stringify(body));
    };
    try {
      const url = new URL(request.url, 'http://localhost');
      const primaryPrefix = '/api/stripe/primary/';
      const onPrimary = url.pathname.startsWith(primaryPrefix);
      const path = onPrimary
        ? '/api/stripe/' + url.pathname.slice(primaryPrefix.length)
        : url.pathname;
      const host = request.headers.host ?? '';
      const allowedOrigin = onPrimary ? 'http://localhost:4200' : origin;
      if (
        !['localhost:' + port, '127.0.0.1:' + port].includes(host) ||
        (request.headers.origin && request.headers.origin !== allowedOrigin)
      )
        return reply(403, { code: 'NOT_ALLOWED' });
      if (fixtures && url.pathname.startsWith(fixtureBase + '/')) {
        const [status, body] = await fixtures.handle(request, url, readBody);
        return reply(status, body);
      }
      const configured = onPrimary ? !!primary : ready;
      if (request.method === 'GET' && path === '/api/stripe/config')
        return reply(200, { configured, ...(configured ? { publishableKey } : {}) });
      if (request.method === 'POST' && url.pathname === '/api/stripe/webhook') {
        if (!credentialsReady || (!isolated && !primary))
          return reply(503, { code: 'STRIPE_NOT_CONFIGURED' });
        const raw = await readRaw(request, 256 * 1024);
        const event = verifyStripeEvent(raw, request.headers['stripe-signature'], webhookSecret);
        await engine.complete(event);
        if (primary) await primary.engine.complete(event);
        return reply(200, { received: true });
      }
      if (onPrimary ? !primary : !isolated || (!ready && path !== '/api/stripe/settle'))
        return reply(503, { code: 'STRIPE_NOT_CONFIGURED' });

      const workspace = onPrimary ? primary : { engine, env: environment, repo };
      const identityHost =
        localFixtures && !onPrimary ? emulatorIdentity : 'https://identitytoolkit.googleapis.com';
      const user = await authenticate(request, workspace.env, workspace.repo, identityHost);

      let result;
      if (request.method === 'GET' && path === '/api/stripe/quote') {
        const kind = url.searchParams.get('kind');
        const id = url.searchParams.get('id');
        const purpose = url.searchParams.get('purpose') ?? 'initial';
        result = await workspace.engine.quote(user, kind, id, purpose);
      } else if (request.method === 'POST' && path === '/api/stripe/sessions') {
        const body = await readBody(request);
        result = await workspace.engine.create(user, body.kind, body.id, body.purpose ?? 'initial');
      } else if (request.method === 'POST' && path === '/api/stripe/settle') {
        const body = await readBody(request);
        result = await workspace.engine.settle(
          user,
          body.kind,
          body.id,
          body.purpose ?? 'initial',
          body.method,
        );
      } else if (
        request.method === 'GET' &&
        /^\/api\/stripe\/sessions\/cs_test_[A-Za-z0-9]+$/.test(path)
      ) {
        result = await workspace.engine.status(user, path.split('/')[4]);
      } else return reply(404, { code: 'INVALID_REQUEST' });
      reply(200, result);
    } catch (err) {
      const code = codes.has(err.message) ? err.message : 'STRIPE_UNAVAILABLE';
      // No credentials, tokens or raw upstream response bodies in logs or responses.
      console.error(`Stripe test: ${code}`);
      const status =
        {
          UNAUTHENTICATED: 401,
          NOT_ALLOWED: 403,
          INVALID_SIGNATURE: 400,
          INVALID_REQUEST: 400,
          STRIPE_UNAVAILABLE: 503,
          STORAGE_UNAVAILABLE: 503,
        }[code] ?? (request.url === '/api/stripe/webhook' ? 503 : 409);
      reply(status, { code });
    }
  };
  queue = queue.then(run, run);
});
server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.listen(port, '127.0.0.1', () =>
  console.log(
    `Stripe Test Mode server: http://127.0.0.1:${port} (${ready ? 'credentials configured' : 'waiting for test configuration'})`,
  ),
);
