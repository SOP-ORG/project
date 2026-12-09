import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import ts from 'typescript';
import { createPaymentEngine } from './payment-engine.mjs';
import { createPayPalGateway } from './paypal-gateway.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const envFile = resolve(root, 'server/.env.local');
if (existsSync(envFile)) process.loadEnvFile(envFile);
if (process.env['PAYPAL_MODE'] && process.env['PAYPAL_MODE'] !== 'sandbox')
  throw new Error('Only Sandbox is enabled.');
const clientId = process.env['PAYPAL_CLIENT_ID']?.trim() ?? '';
const secret = process.env['PAYPAL_CLIENT_SECRET']?.trim() ?? '';
const ready =
  !!clientId && !!secret && ![clientId, secret].some((v) => /REPLACE_ME|YOUR_/i.test(v));
const rate = Number(process.env['PAYPAL_USD_PER_JOD'] || '1.41');
const port = Number(process.env['PAYPAL_PORT'] || '3001');
const origin = process.env['PAYPAL_APP_ORIGIN'] || 'http://localhost:4200';
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
)
  throw new Error('Invalid local server configuration.');

// Read the same trusted project configuration as Angular, without copying credentials into server examples.
const configPath = resolve(root, 'src/environments/environment.local.ts');
const configSource = await readFile(
  existsSync(configPath) ? configPath : resolve(root, 'src/environments/environment.ts'),
  'utf8',
);
const compiled = ts.transpileModule(configSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { environment } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

async function jsonFetch(url, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 404 && init.emptyOn404) return [];
  if (!response.ok) throw new Error('STORAGE_UNAVAILABLE');
  return response.json();
}
function apiUrl(type, id) {
  const raw = environment.api[type];
  if (!raw || !/^https:\/\/[^/]+\.mockapi\.io\//.test(raw)) throw new Error('STORAGE_UNAVAILABLE');
  return `${raw}${id ? `/${encodeURIComponent(id)}` : ''}`;
}
const repo = {
  get: (type, id) => jsonFetch(apiUrl(type, id)),
  async all(type, query = {}) {
    const rows = await jsonFetch(`${apiUrl(type)}?${new URLSearchParams(query)}`, {
      emptyOn404: true,
    });
    if (!Array.isArray(rows)) throw new Error('STORAGE_UNAVAILABLE');
    return rows.filter((r) => Object.entries(query).every(([k, v]) => String(r[k]) === String(v)));
  },
  save: (type, item) =>
    jsonFetch(apiUrl(type, item.id), { method: 'PUT', body: JSON.stringify(item) }),
  add: (type, item) => jsonFetch(apiUrl(type), { method: 'POST', body: JSON.stringify(item) }),
};
const journalDir = resolve(root, 'server/.data');
const journal = resolve(journalDir, 'paypal-sandbox.json');
const store = {
  data: existsSync(journal) ? JSON.parse(await readFile(journal, 'utf8')) : {},
  async save() {
    await mkdir(journalDir, { recursive: true });
    await writeFile(`${journal}.tmp`, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    await rename(`${journal}.tmp`, journal);
  },
};
const engine = createPaymentEngine({
  repo,
  store,
  usdRate: rate,
  paypal: createPayPalGateway(clientId, secret),
});

async function authenticate(request) {
  const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.headers.authorization ?? '');
  if (!match || match[1].length > 8192) throw new Error('UNAUTHENTICATED');
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(environment.firebase.apiKey)}`,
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
    claims.aud !== environment.firebase.projectId ||
    claims.iss !== `https://securetoken.google.com/${environment.firebase.projectId}`
  )
    throw new Error('UNAUTHENTICATED');
  const users = await repo.all('users', { firebaseUid: identity.localId });
  if (users.length !== 1 || users[0].role !== 'Customer' || users[0].status !== 'Approved')
    throw new Error('NOT_ALLOWED');
  return { id: users[0].id };
}

async function readBody(request) {
  let data = '';
  for await (const part of request) {
    data += part;
    if (Buffer.byteLength(data) > 4096) throw new Error('INVALID_REQUEST');
  }
  try {
    return JSON.parse(data);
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
  'PAYMENT_NOT_COMPLETED',
  'PAYPAL_CREDENTIALS',
  'PAYPAL_UNAVAILABLE',
  'STORAGE_UNAVAILABLE',
  'PAYPAL_NOT_CONFIGURED',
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
      const host = request.headers.host ?? '';
      if (
        ![`localhost:${port}`, `127.0.0.1:${port}`].includes(host) ||
        (request.headers.origin && request.headers.origin !== origin)
      )
        return reply(403, { code: 'NOT_ALLOWED' });
      const url = new URL(request.url, 'http://localhost');
      if (request.method === 'GET' && url.pathname === '/api/paypal/config')
        return reply(200, {
          configured: ready,
          clientId: ready ? clientId : '',
          currency: 'USD',
          usdRate: rate,
          mode: 'sandbox',
        });
      if (!ready) return reply(503, { code: 'PAYPAL_NOT_CONFIGURED' });
      const user = await authenticate(request);
      let result;
      if (request.method === 'GET' && url.pathname === '/api/paypal/quote') {
        result = await engine.quote(
          user,
          url.searchParams.get('kind'),
          url.searchParams.get('id'),
          url.searchParams.get('purpose') || 'initial',
        );
      } else if (request.method === 'POST' && url.pathname === '/api/paypal/orders') {
        if (!request.headers['content-type']?.startsWith('application/json'))
          throw new Error('INVALID_REQUEST');
        const body = await readBody(request);
        if (!/^[A-Za-z0-9_-]{1,80}$/.test(body.id ?? '')) throw new Error('INVALID_REQUEST');
        result = await engine.create(user, body.kind, body.id, body.purpose || 'initial');
      } else if (
        request.method === 'POST' &&
        /^\/api\/paypal\/orders\/[A-Za-z0-9-]{1,80}\/capture$/.test(url.pathname)
      ) {
        if (!request.headers['content-type']?.startsWith('application/json'))
          throw new Error('INVALID_REQUEST');
        result = await engine.capture(user, url.pathname.split('/')[4]);
      } else return reply(404, { code: 'INVALID_REQUEST' });
      reply(200, result);
    } catch (err) {
      const code = codes.has(err.message) ? err.message : 'PAYPAL_UNAVAILABLE';
      // No credentials, tokens or raw upstream response bodies in logs or responses.
      console.error(`PayPal local: ${code}`);
      reply(code === 'UNAUTHENTICATED' ? 401 : code === 'NOT_ALLOWED' ? 403 : 409, { code });
    }
  };
  queue = queue.then(run, run);
});
server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.listen(port, '127.0.0.1', () =>
  console.log(
    `PayPal Sandbox server: http://127.0.0.1:${port} (${ready ? 'credentials configured' : 'waiting for credentials'})`,
  ),
);
