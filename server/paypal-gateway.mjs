const base = 'https://api-m.sandbox.paypal.com';

export function createPayPalGateway(clientId, secret, request = fetch) {
  let token;
  let expiresAt = 0;
  async function accessToken() {
    if (token && Date.now() < expiresAt) return token;
    const response = await request(`${base}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error('PAYPAL_CREDENTIALS');
    const data = await response.json();
    if (!data.access_token) throw new Error('PAYPAL_CREDENTIALS');
    token = data.access_token;
    expiresAt = Date.now() + Math.max(0, data.expires_in - 60) * 1000;
    return token;
  }
  async function call(path, method = 'GET', body, key) {
    const response = await request(`${base}/v2/checkout/orders${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(key ? { 'PayPal-Request-Id': key } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error('PAYPAL_UNAVAILABLE');
    return response.json();
  }
  return {
    create: (body, key) => call('', 'POST', body, key),
    get: (id) => call(`/${encodeURIComponent(id)}`),
    capture: (id, key) => call(`/${encodeURIComponent(id)}/capture`, 'POST', {}, key),
  };
}
