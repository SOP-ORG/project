// سيرفر محلي للبحث عن أسعار المنتجات في الأردن عبر Ollama Web Search.
// المفتاح يبقى هنا في server/.env.local (مستثنى من git) ولا يصل للمتصفح.
// التشغيل: npm run price:server — والواجهة تصل إليه عبر proxy على /api/price-search.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { buildPriceReport, searchQueries } from './price-extract.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const envFile = resolve(root, 'server/.env.local');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const key = process.env['OLLAMA_API_KEY']?.trim() ?? '';
const ready = !!key && !/REPLACE_ME|YOUR_/i.test(key);
const port = Number(process.env['PRICE_SEARCH_PORT'] || '3002');
const origin = process.env['PAYPAL_APP_ORIGIN'] || 'http://localhost:4200';
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
)
  throw new Error('Invalid local server configuration.');

const SEARCH_URL = 'https://ollama.com/api/web_search';

async function webSearch(query) {
  const response = await fetch(SEARCH_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, max_results: 10 }),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 401 || response.status === 403) throw new Error('BAD_KEY');
  if (!response.ok) throw new Error('SEARCH_FAILED');
  const data = await response.json();
  return Array.isArray(data?.results) ? data.results : [];
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) throw new Error('TOO_LARGE');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname !== '/api/price-search') return send(res, 404, { error: 'NOT_FOUND' });
  if (req.method === 'GET') return send(res, 200, { configured: ready });
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  // الطلبات من الموقع المحلي فقط.
  const from = req.headers.origin;
  if (from && from !== origin) return send(res, 403, { error: 'FORBIDDEN' });
  if (!ready) return send(res, 503, { error: 'NOT_CONFIGURED' });
  try {
    const body = await readBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const mode = body.mode === 'rent' ? 'rent' : 'sale';
    if (name.length < 2 || name.length > 100) return send(res, 400, { error: 'INVALID_NAME' });
    const results = (await Promise.all(searchQueries(name, mode).map(webSearch))).flat();
    return send(res, 200, buildPriceReport(results));
  } catch (err) {
    const code = err instanceof Error ? err.message : 'SEARCH_FAILED';
    const known = ['BAD_KEY', 'TOO_LARGE', 'SEARCH_FAILED'].includes(code) ? code : 'SEARCH_FAILED';
    return send(res, known === 'TOO_LARGE' ? 413 : 502, { error: known });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(
    `Price search server on http://127.0.0.1:${port} — ${ready ? 'ready' : 'waiting for OLLAMA_API_KEY in server/.env.local'}`,
  );
});
