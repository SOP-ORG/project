import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createStripeGateway, verifyStripeEvent } from './stripe-gateway.mjs';

test('embedded Checkout uses test credentials and disables redirects', async () => {
  const calls = [];
  const gateway = createStripeGateway('sk_test_fixture', async (url, init) => {
    calls.push({ url, init });
    return Response.json({});
  });
  const tx = {
    key: 'journal',
    kind: 'rental',
    purpose: 'due',
    requestIds: ['r1'],
    expiresAt: 1_900_000_000,
    quote: { usdCents: 705 },
  };
  await gateway.create(tx);
  await gateway.capture('pi_1', tx);
  const { url, init } = calls[0];
  assert.equal(url, 'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(init.headers.Authorization, 'Bearer sk_test_fixture');
  assert.equal(init.headers['Idempotency-Key'], 'journal:create');
  assert.equal(init.body.get('allowed_payment_method_types[0]'), 'card');
  assert.equal(init.body.get('wallet_options[link][display]'), 'never');
  assert.equal(init.body.get('branding_settings[button_color]'), '#4C2030');
  assert.equal(init.body.get('billing_address_collection'), 'auto');
  assert.equal(init.body.get('payment_intent_data[capture_method]'), 'manual');
  assert.equal(init.body.get('line_items[0][price_data][unit_amount]'), '705');
  assert.equal(init.body.get('line_items[0][price_data][currency]'), 'usd');
  assert.equal(init.body.get('ui_mode'), 'embedded_page');
  assert.equal(init.body.get('redirect_on_completion'), 'never');
  for (const field of ['success_url', 'cancel_url', 'return_url']) {
    assert.equal(init.body.has(field), false);
  }
  assert.equal(calls[1].init.headers['Idempotency-Key'], 'journal:capture');
  assert.equal(calls[1].init.body.get('amount_to_capture'), '705');
});

test('a live secret is rejected before any Stripe request', async () => {
  const gateway = createStripeGateway('sk_live_fixture', () => {
    assert.fail('network must not be called');
  });
  await assert.rejects(gateway.get('cs_test_1'), /STRIPE_NOT_CONFIGURED/);
});

test('webhooks require a fresh signature over the exact raw test event', () => {
  const secret = 'whsec_fixture';
  const seconds = 1_900_000_000;
  const signed = (body) =>
    't=' +
    seconds +
    ',v1=' +
    createHmac('sha256', secret)
      .update(seconds + '.')
      .update(body)
      .digest('hex');
  const raw = Buffer.from('{"type": "checkout.session.completed", "livemode": false}');
  const header = signed(raw);
  const now = seconds * 1000;
  assert.equal(verifyStripeEvent(raw, header, secret, now).type, 'checkout.session.completed');
  assert.throws(
    () => verifyStripeEvent(raw, 't=' + seconds + ',v1=' + '0'.repeat(64), secret, now),
    /INVALID_SIGNATURE/,
  );
  assert.throws(
    () => verifyStripeEvent(Buffer.concat([raw, Buffer.from(' ')]), header, secret, now),
    /INVALID_SIGNATURE/,
  );
  assert.throws(() => verifyStripeEvent(raw, header, secret, now + 301_000), /INVALID_SIGNATURE/);
  const live = Buffer.from('{"livemode":true}');
  assert.throws(() => verifyStripeEvent(live, signed(live), secret, now), /INVALID_REQUEST/);
});
