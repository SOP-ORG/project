import test from 'node:test';
import assert from 'node:assert/strict';
import { createPayPalGateway } from './paypal-gateway.mjs';

test('gateway uses Sandbox only and separate stable create/capture request IDs', async () => {
  const calls = [];
  const gateway = createPayPalGateway('local-id', 'local-secret', async (url, options) => {
    calls.push({ url, options });
    return Response.json(
      url.endsWith('/token') ? { access_token: 'test-token', expires_in: 300 } : { id: 'PP-1' },
    );
  });
  await gateway.create({ intent: 'CAPTURE' }, 'create-id');
  await gateway.capture('PP-1', 'capture-id');
  await gateway.capture('PP-1', 'capture-id');
  assert.equal(calls.filter((c) => c.url.endsWith('/token')).length, 1);
  assert.ok(calls.every((c) => c.url.startsWith('https://api-m.sandbox.paypal.com/')));
  assert.equal(calls[1].options.headers['PayPal-Request-Id'], 'create-id');
  assert.equal(calls[2].options.headers['PayPal-Request-Id'], 'capture-id');
  assert.equal(calls[3].options.headers['PayPal-Request-Id'], 'capture-id');
});
test('gateway sanitizes credential failures without exposing upstream bodies', async () => {
  const gateway = createPayPalGateway('local-id', 'local-secret', async () =>
    Response.json({ secret: 'sensitive-response' }, { status: 401 }),
  );
  await assert.rejects(gateway.create({}, 'id'), (error) => error.message === 'PAYPAL_CREDENTIALS');
});
