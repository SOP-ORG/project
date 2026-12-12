import { createHmac, timingSafeEqual } from 'node:crypto';

export function isTestSecret(secret) {
  return /^sk_test_[A-Za-z0-9]+$/.test(secret);
}

export function createStripeGateway(secret, request = fetch) {
  async function call(path, fields, key) {
    if (!isTestSecret(secret)) throw new Error('STRIPE_NOT_CONFIGURED');
    const response = await request(`https://api.stripe.com/v1/${path}`, {
      method: fields ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Stripe-Version': '2026-11-18.endive',
        ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: fields ? new URLSearchParams(fields) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const { type, code, param } = body?.error ?? {};
      const label = (value) =>
        typeof value === 'string' && /^[a-zA-Z0-9_[\].-]{1,80}$/.test(value) ? value : undefined;
      console.warn('Stripe test API rejected a request', {
        status: response.status,
        type: label(type),
        code: label(code),
        parameter: label(param),
      });
      throw new Error('STRIPE_UNAVAILABLE');
    }
    return response.json();
  }
  const session = (id) => `checkout/sessions/${encodeURIComponent(id)}`;
  const intent = (id) => `payment_intents/${encodeURIComponent(id)}`;
  return {
    create(tx) {
      return call(
        'checkout/sessions',
        {
          mode: 'payment',
          ui_mode: 'embedded_page',
          redirect_on_completion: 'never',
          expires_at: String(tx.expiresAt),
          client_reference_id: tx.key,
          'adaptive_pricing[enabled]': 'false',
          'allowed_payment_method_types[0]': 'card',
          'wallet_options[link][display]': 'never',
          billing_address_collection: 'auto',
          'branding_settings[button_color]': '#4C2030',
          'branding_settings[background_color]': '#FFFFFF',
          'branding_settings[border_style]': 'rounded',
          'branding_settings[display_name]': 'Rattiva',
          'payment_intent_data[capture_method]': 'manual',
          'payment_intent_data[metadata][payment_key]': tx.key,
          'line_items[0][quantity]': '1',
          'line_items[0][price_data][currency]': 'usd',
          'line_items[0][price_data][unit_amount]': String(tx.quote.usdCents),
          'line_items[0][price_data][product_data][name]': 'Rattiva',
        },
        `${tx.key}:create`,
      );
    },
    get: (id) => call(`${session(id)}?expand[]=payment_intent`),
    expire: (id, key) => call(`${session(id)}/expire`, {}, `${key}:expire`),
    cancel: (id, key) => call(`${intent(id)}/cancel`, {}, `${key}:cancel`),
    capture: (id, tx) =>
      call(
        `${intent(id)}/capture`,
        {
          amount_to_capture: String(tx.quote.usdCents),
        },
        `${tx.key}:capture`,
      ),
  };
}

export function verifyStripeEvent(raw, header, secret, now = Date.now()) {
  const fields = (header ?? '').split(',').map((part) => part.trim().split('='));
  const timestamps = fields.filter(([name]) => name === 't');
  const timestamp = timestamps[0]?.[1] ?? '';
  if (
    timestamps.length !== 1 ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300 ||
    !secret.startsWith('whsec_')
  ) {
    throw new Error('INVALID_SIGNATURE');
  }
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(raw).digest();
  if (
    !fields.some(
      ([name, value]) =>
        name === 'v1' &&
        /^[a-f0-9]{64}$/i.test(value ?? '') &&
        timingSafeEqual(expected, Buffer.from(value, 'hex')),
    )
  ) {
    throw new Error('INVALID_SIGNATURE');
  }
  try {
    const event = JSON.parse(raw);
    if (event.livemode !== false) throw new Error();
    return event;
  } catch {
    throw new Error('INVALID_REQUEST');
  }
}
