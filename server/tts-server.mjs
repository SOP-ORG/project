// سيرفر محلي يحوّل نص السكرتيرة إلى صوت عبر Edge-TTS، دون مفتاح API.
// يمكن اختيار OpenAI اختيارياً عبر TTS_PROVIDER=openai؛ مفتاحه يبقى على الخادم.
// التشغيل: npm run tts:server — والواجهة تصل إليه عبر proxy على /api/tts.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { execFile, spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const envFile = resolve(root, 'server/.env.local');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const key = process.env['OPENAI_API_KEY']?.trim() ?? '';
const provider = process.env['TTS_PROVIDER'] || 'edge';
if (!['edge', 'openai'].includes(provider)) throw new Error('Invalid TTS provider.');
const python = process.env['TTS_PYTHON'] || resolve(root, 'server/.venv-tts', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const pythonReady = provider === 'edge' && existsSync(python) && spawnSync(python, ['-c', 'import edge_tts'], { windowsHide: true, timeout: 5000 }).status === 0;
// بدون Python (الحالة الشائعة على ويندوز): نفس الصوت عبر مكتبة Node، فلا حاجة لتثبيت Python.
let MsEdgeTTS;
let OUTPUT_FORMAT;
if (provider === 'edge' && !pythonReady) {
  try {
    ({ MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts'));
  } catch {
    MsEdgeTTS = undefined;
  }
}
const edgeReady = pythonReady || !!MsEdgeTTS;
const ready = provider === 'edge' ? edgeReady : !!key && !/REPLACE_ME|YOUR_/i.test(key);
const edgeVoice = { ar: process.env['EDGE_TTS_VOICE_AR'] || 'ar-JO-SanaNeural', en: process.env['EDGE_TTS_VOICE_EN'] || 'en-US-JennyNeural' };
// وضوح النطق: العربي أبطأ قليلاً وبصوت أعلى قليلاً، والصيغة 96kbps. تُعدَّل من .env.local (مثل -8%).
const deliveryValue = (name, fallback, unit) => {
  const v = process.env[name]?.trim();
  return v && new RegExp(`^[+-]\\d{1,3}${unit}$`).test(v) ? v : fallback;
};
const delivery = {
  ar: { rate: deliveryValue('EDGE_TTS_RATE_AR', '-6%', '%'), pitch: '+0Hz', volume: deliveryValue('EDGE_TTS_VOLUME', '+8%', '%') },
  en: { rate: '-4%', pitch: '+2Hz', volume: deliveryValue('EDGE_TTS_VOLUME', '+8%', '%') },
};
const port = Number(process.env['TTS_PORT'] || '3003');
const origin = process.env['TTS_APP_ORIGIN'] || 'http://localhost:4200';
const model = process.env['OPENAI_TTS_MODEL'] || 'gpt-4o-mini-tts';
const voice = process.env['OPENAI_TTS_VOICE'] || 'coral';
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
)
  throw new Error('Invalid local server configuration.');

const MAX_TEXT = 700;
const STYLE = {
  ar:
    'Speak in native everyday Jordanian Arabic, as spoken in Amman, as Riva, a warm young woman chatting with one person. ' +
    'Use a soft, relaxed conversational voice with a subtle smile and a lightly affectionate touch. ' +
    'Connect words smoothly in complete thoughts, with natural changes of stress and intonation and a normal, flowing pace. ' +
    'Let questions sound genuinely curious. Keep pauses brief and only where the meaning needs them. ' +
    'Use Jordanian colloquial pronunciation rather than formal Arabic or an English accent. ' +
    'Do not sound like an announcer, read word by word, over-enunciate, whisper, exaggerate pitch, add laughter, or insert artificial breaths. ' +
    'Read only the supplied text. Pronounce names and numbers clearly while staying conversational.',
  en:
    'Speak like a warm, playful, friendly young woman who is a personal assistant. Natural conversational pacing, a smile in the voice, expressive but never theatrical or robotic.',
};

// ذاكرة مؤقتة للجمل المتكررة (التحيات وما شابه) لتوفير التكلفة والزمن.
const cache = new Map();
const CACHE_MAX = 150;
let hits = [];

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw new Error('TOO_LARGE');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

/** حدّ بسيط: 60 طلباً في الدقيقة، حتى لا يستهلك خطأ برمجي رصيد الحساب. */
function limited() {
  const now = Date.now();
  hits = hits.filter((t) => now - t < 60_000);
  if (hits.length >= 60) return true;
  hits.push(now);
  return false;
}

const escapeXml = (t) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

/** Edge-TTS عبر مكتبة Node: نفس أصوات Python وبنفس ضبط السرعة والنبرة والصوت. */
async function edgeViaNode(text, lang) {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 8000, synthesisTimeoutMs: 20000 });
  try {
    await tts.setMetadata(edgeVoice[lang], OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text), delivery[lang]);
    const chunks = [];
    await new Promise((done, fail) => {
      audioStream.on('data', (d) => chunks.push(d));
      audioStream.on('close', done);
      audioStream.on('error', fail);
    });
    const audio = Buffer.concat(chunks);
    if (!audio.length) throw new Error('TTS_FAILED');
    return audio;
  } finally {
    tts.close();
  }
}

async function synthesize(text, lang) {
  const id = createHash('sha256').update(`${provider}|${model}|${voice}|${edgeVoice[lang]}|${JSON.stringify(delivery[lang])}|${lang}|${text}`).digest('hex');
  const cached = cache.get(id);
  if (cached) return cached;
  if (provider === 'edge') {
    const audio = pythonReady ? await new Promise((resolveAudio, reject) => {
      const child = execFile(python, [resolve(root, 'server/edge-tts.py')], {
        encoding: 'buffer', windowsHide: true, timeout: 30_000, maxBuffer: 4 * 1024 * 1024,
      }, (error, stdout) => {
        if (error || !stdout.length) reject(new Error('TTS_FAILED'));
        else resolveAudio(stdout);
      });
      child.stdin.on('error', () => {});
      child.stdin.end(JSON.stringify({ text, voice: edgeVoice[lang], ...delivery[lang] }));
    }) : await edgeViaNode(text, lang).catch((e) => {
      console.warn(`Edge-TTS (Node) failed: ${e instanceof Error ? e.message.slice(0, 120) : 'unknown'}`);
      throw new Error('TTS_FAILED');
    });
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(id, audio);
    return audio;
  }
  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      voice,
      input: text,
      instructions: STYLE[lang],
      response_format: 'mp3',
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    const upstreamCode = detail?.error?.code;
    const safeCode = ['insufficient_quota', 'credit_balance_exhausted', 'rate_limit_exceeded', 'invalid_api_key', 'model_not_found', 'billing_hard_limit_reached'].includes(upstreamCode) ? upstreamCode : 'upstream_error';
    console.warn(`OpenAI TTS failed: HTTP ${response.status}, ${safeCode}`);
    throw new Error(response.status === 401 || response.status === 403 ? 'BAD_KEY' : 'TTS_FAILED');
  }
  const audio = Buffer.from(await response.arrayBuffer());
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(id, audio);
  return audio;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname !== '/api/tts') return send(res, 404, { error: 'NOT_FOUND' });
  if (req.method === 'GET') return send(res, 200, { configured: ready });
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  // الطلبات من الموقع المحلي فقط.
  const from = req.headers.origin;
  if (from && from !== origin) return send(res, 403, { error: 'FORBIDDEN' });
  if (!ready) return send(res, 503, { error: 'NOT_CONFIGURED' });
  if (limited()) return send(res, 429, { error: 'RATE_LIMITED' });
  try {
    const body = await readBody(req);
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';
    if (!text || text.length > MAX_TEXT) return send(res, 400, { error: 'INVALID_TEXT' });
    const audio = await synthesize(text, lang);
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'Cache-Control': 'no-store' });
    return res.end(audio);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'TTS_FAILED';
    const known = ['BAD_KEY', 'TOO_LARGE', 'TTS_FAILED'].includes(code) ? code : 'TTS_FAILED';
    return send(res, known === 'TOO_LARGE' ? 413 : 502, { error: known });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`TTS server on http://127.0.0.1:${port} — ${ready ? `ready (${provider === 'edge' ? `Edge-TTS, ${edgeVoice.ar}` : `${model}, ${voice}`})` : provider === 'edge' ? 'install server/requirements-tts.txt into server/.venv-tts' : 'waiting for OPENAI_API_KEY in server/.env.local'}`);
});
