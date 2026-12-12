import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { get } from 'node:http';

test('local HTTP server is inert without keys and rejects foreign origins/hosts', async () => {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const child = spawn(process.execPath, ['server/stripe-server.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env,
      STRIPE_PORT: String(port),
      STRIPE_LOAD_ENV: '0',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
      STRIPE_APP_ORIGIN: 'http://localhost:4200',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('server startup timed out')), 10000);
      child.stdout.on('data', () => {
        clearTimeout(timeout);
        resolve();
      });
      child.once('error', reject);
      child.once('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`server exited ${code}`));
      });
    });
    const url = `http://127.0.0.1:${port}/api/stripe`;
    const config = await (await fetch(`${url}/config`)).json();
    assert.equal(config.configured, false);
    assert.deepEqual(config, { configured: false });
    assert.equal(Object.hasOwn(config, 'secret'), false);
    assert.equal(
      (
        await fetch(`${url}/sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        })
      ).status,
      503,
    );
    assert.equal(
      (await fetch(`${url}/config`, { headers: { Origin: 'https://other.example' } })).status,
      403,
    );
    const foreignHost = await new Promise((resolve, reject) =>
      get(`${url}/config`, { headers: { Host: 'evil.example' } }, (response) => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject),
    );
    assert.equal(foreignHost, 403);
  } finally {
    child.kill();
  }
});
