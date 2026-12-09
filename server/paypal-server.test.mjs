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
  const child = spawn(process.execPath, ['server/paypal-server.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env,
      PAYPAL_PORT: String(port),
      PAYPAL_CLIENT_ID: '',
      PAYPAL_CLIENT_SECRET: '',
      PAYPAL_MODE: 'sandbox',
      PAYPAL_APP_ORIGIN: 'http://localhost:4200',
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
    const url = `http://127.0.0.1:${port}/api/paypal`;
    const config = await (await fetch(`${url}/config`)).json();
    assert.equal(config.configured, false);
    assert.equal(config.clientId, '');
    assert.equal(Object.hasOwn(config, 'secret'), false);
    assert.equal(
      (
        await fetch(`${url}/orders`, {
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
