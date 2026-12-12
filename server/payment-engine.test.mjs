import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaymentEngine } from './payment-engine.mjs';

function fixture() {
  const data = {
    orders: [
      {
        id: '1',
        customerId: '11',
        companyId: '8',
        status: 'AwaitingPayment',
        paymentDeadline: '2030-01-02',
        totalCost: 20,
        deliveryFee: 2,
        setupFee: 0,
        deliveryCandidateIds: ['9', '10'],
        addressId: 'a',
        deliveryCity: 'عمّان',
        items: [{ productId: 'p', quantity: 2 }],
      },
    ],
    products: [{ id: 'p', companyId: '8', soldQuantity: 3 }],
    rentals: [],
    bookings: [],
    notifications: [],
    deliveries: [],
  };
  const txs = {};
  let captures = 0;
  let pending = false;
  let wrongAmount = false;
  let failSave = false;
  let failNotification = false;
  let lostCaptureResponse = false;
  const repo = {
    async get(type, id) {
      return structuredClone(data[type].find((x) => x.id === id));
    },
    async all(type, query = {}) {
      return structuredClone(
        data[type].filter((x) => Object.entries(query).every(([k, v]) => x[k] === v)),
      );
    },
    async save(type, item) {
      if (failSave && type === 'orders') {
        failSave = false;
        throw new Error('storage unavailable');
      }
      data[type][data[type].findIndex((x) => x.id === item.id)] = structuredClone(item);
      return item;
    },
    async add(type, item) {
      if (failNotification && type === 'notifications')
        throw new Error('notification storage unavailable');
      const saved = { ...structuredClone(item), id: String(data[type].length + 1) };
      data[type].push(saved);
      return saved;
    },
  };

  const sessions = new Map();
  const lookup = (id) =>
    [...sessions.values()].find((s) => s.payment_intent?.id === id).payment_intent;
  const stripe = {
    async create(tx) {
      const id = 'cs_test_' + (sessions.size + 1);
      const session = {
        id,
        status: 'open',
        mode: 'payment',
        livemode: false,
        currency: 'usd',
        amount_total: tx.quote.usdCents,
        client_reference_id: tx.key,
        client_secret: id + '_secret_fixture',
      };
      sessions.set(id, session);
      return structuredClone(session);
    },
    async get(id) {
      return structuredClone(sessions.get(id));
    },
    async expire(id) {
      const session = sessions.get(id);
      assert.equal(session.status, 'open');
      session.status = 'expired';
      return structuredClone(session);
    },
    async cancel(id) {
      const intent = lookup(id);
      assert.equal(intent.status, 'requires_capture');
      intent.status = 'canceled';
      return structuredClone(intent);
    },
    async capture(id) {
      const intent = lookup(id);
      captures++;
      intent.status = pending ? 'processing' : 'succeeded';
      intent.amount_received = wrongAmount ? 1 : intent.amount;
      if (lostCaptureResponse) {
        lostCaptureResponse = false;
        throw new Error('response lost');
      }
      return structuredClone(intent);
    },
  };
  function authorize(id, changes = {}) {
    const s = sessions.get(id);
    s.status = 'complete';
    s.payment_intent = {
      id: 'pi_' + id.split('_').pop(),
      status: 'requires_capture',
      capture_method: 'manual',
      currency: 'usd',
      livemode: false,
      amount: s.amount_total,
      amount_capturable: s.amount_total,
      amount_received: 0,
      metadata: { payment_key: s.client_reference_id },
      ...changes,
    };
  }
  const store = { data: txs, async save() {} };
  const engine = createPaymentEngine({
    repo,
    stripe,
    store,
    now: () => new Date('2030-01-01'),
    usdRate: 1.41,
  });
  return {
    engine,
    data,
    sessions,
    authorize,
    txs,
    get captures() {
      return captures;
    },
    pending: () => (pending = true),
    wrongAmount: () => (wrongAmount = true),
    failSave: () => (failSave = true),
    setNotificationUnavailable: (unavailable) => (failNotification = unavailable),
    loseCaptureResponse: () => (lostCaptureResponse = true),
    restart: () =>
      createPaymentEngine({
        repo,
        stripe,
        store: { ...store, data: structuredClone(txs) },
        now: () => new Date('2030-01-01'),
        usdRate: 1.41,
      }),
  };
}
const buyer = { id: '11' };
test('server calculates the quote and refuses another customer', async () => {
  const f = fixture();
  assert.equal((await f.engine.quote(buyer, 'order', '1')).amountUsd, '28.20');
  await assert.rejects(f.engine.quote({ id: '12' }, 'order', '1'), /NOT_ALLOWED/);
});
test('expiry, unsigned rental and mixed-owner bundles are rejected', async () => {
  const f = fixture();
  f.data.orders[0].paymentDeadline = '2029-01-01';
  await assert.rejects(f.engine.quote(buyer, 'order', '1'), /PAYMENT_EXPIRED/);
  f.data.rentals.push({ ...f.data.orders[0], paymentDeadline: '2030-01-02' });
  await assert.rejects(f.engine.quote(buyer, 'rental', '1'), /NOT_SIGNED/);
  f.data.orders[0].paymentDeadline = '2030-01-02';
  f.data.orders[0].bundleId = 'B';
  f.data.orders.push({ ...f.data.orders[0], id: '2', customerId: '12' });
  await assert.rejects(f.engine.quote(buyer, 'order', '1'), /NOT_ALLOWED/);
});

for (const [kind, resource, count] of [
  ['order', 'orders', 1],
  ['rental', 'rentals', 1],
  ['booking', 'bookings', 1],
  ['order', 'orders', 2],
  ['rental', 'rentals', 2],
  ['booking', 'bookings', 2],
]) {
  test(kind + ' initial Checkout for ' + count + ' request(s) fulfills once', async () => {
    const f = fixture();
    const base = f.data.orders[0];
    if (kind === 'rental')
      f.data.rentals.push({ ...base, contract: { customerSignature: 'signed' } });
    if (kind === 'booking')
      f.data.bookings.push({ ...base, providerId: 'provider', serviceId: 's' });
    if (count > 1) {
      f.data[resource][0].bundleId = 'bundle';
      f.data[resource].push({ ...structuredClone(f.data[resource][0]), id: '2' });
    }
    const { sessionId } = await f.engine.create(buyer, kind, '1');
    if (count > 1) assert.equal((await f.engine.create(buyer, kind, '2')).sessionId, sessionId);
    assert.equal((await f.engine.status(buyer, sessionId)).receipt, undefined);
    assert.equal((await f.engine.status(buyer, sessionId)).state, 'pending');
    f.authorize(sessionId);
    const event = {
      type: 'checkout.session.completed',
      data: { object: f.sessions.get(sessionId) },
    };
    await f.engine.complete(event);
    await f.restart().complete(event);
    const result = await f.engine.status(buyer, sessionId);
    assert.equal(result.state, 'paid');
    assert.deepEqual(Object.keys(result.receipt).sort(), ['amountUsd', 'capturedAt']);
    assert.ok(Number(result.receipt.amountUsd) > 0);
    assert.ok(Number.isFinite(Date.parse(result.receipt.capturedAt)));
    assert.equal(f.captures, 1);
    for (const r of f.data[resource]) {
      assert.equal(r.status, 'Confirmed');
      assert.equal(r.paymentMethod, 'Stripe');
      assert.equal(r.stripePayment.sessionId, sessionId);
      assert.ok(r.paidAt);
    }
    assert.equal(f.data.products[0].soldQuantity, 3 + (kind === 'order' ? 2 * count : 0));
    assert.equal(f.data.deliveries.length, kind === 'booking' ? 0 : 1);
    if (kind !== 'booking') {
      assert.deepEqual(f.data.deliveries[0].candidateIds, ['9', '10']);
      assert.equal(f.data.deliveries[0].deliveryCompanyId, undefined);
      assert.equal(f.data.deliveries[0].requestIds.length, count);
    }
    assert.equal(f.data.notifications.length, kind === 'booking' ? 1 : 3);
  });
}

test('returned rental dues keep Returned status and create no delivery', async () => {
  const f = fixture();
  f.data.rentals.push({
    id: 'r',
    customerId: '11',
    companyId: '8',
    status: 'Returned',
    amountDue: 5,
    bundleId: 'b',
  });
  const { sessionId } = await f.engine.create(buyer, 'rental', 'r', 'due');
  f.authorize(sessionId);
  assert.equal((await f.engine.status(buyer, sessionId)).state, 'paid');
  assert.ok(f.data.rentals[0].duePaidAt);
  assert.equal(f.data.rentals[0].stripeDuePayment.sessionId, sessionId);
  assert.equal(f.data.rentals[0].status, 'Returned');
  assert.equal(f.data.deliveries.length, 0);
});

for (const method of ['CashOnDelivery', 'Card', 'Wallet']) {
  test(method + ' expires open Stripe Checkout to prevent duplicate payments', async () => {
    const f = fixture();
    const { sessionId } = await f.engine.create(buyer, 'order', '1');
    assert.equal((await f.engine.create(buyer, 'order', '1')).sessionId, sessionId);
    const result = await f.engine.settle(buyer, 'order', '1', 'initial', method);
    const cash = method === 'CashOnDelivery';
    assert.equal(result.cash, cash);
    assert.equal(f.sessions.get(sessionId).status, 'expired');
    assert.equal((await f.engine.status(buyer, sessionId)).state, 'cancelled');
    assert.equal(f.data.orders[0].paymentMethod, method);
    assert.equal(!!f.data.orders[0].paidAt, !cash);
    assert.equal(f.data.products[0].soldQuantity, cash ? 3 : 5);
    assert.equal(f.captures, 0);
    await assert.rejects(f.engine.create(buyer, 'order', '1'), /INVALID_TRANSITION/);
  });
}

for (const mode of ['pending', 'wrongAmount']) {
  test(mode + ' capture cannot mark a request paid', async () => {
    const f = fixture();
    const { sessionId } = await f.engine.create(buyer, 'order', '1');
    f.authorize(sessionId);
    f[mode]();
    await assert.rejects(f.engine.status({ id: '12' }, sessionId), /NOT_ALLOWED/);
    if (mode === 'pending')
      assert.equal((await f.engine.status(buyer, sessionId)).state, 'pending');
    else await assert.rejects(f.engine.status(buyer, sessionId), /PAYMENT_MISMATCH/);
    assert.equal(f.data.orders[0].status, 'AwaitingPayment');
    assert.equal(f.data.products[0].soldQuantity, 3);
  });
}

for (const change of ['totalCost', 'paymentDeadline']) {
  test('changed ' + change + ' cancels authorization before capture', async () => {
    const f = fixture();
    const { sessionId } = await f.engine.create(buyer, 'order', '1');
    f.authorize(sessionId);
    f.data.orders[0][change] = change === 'totalCost' ? 21 : '2029-01-01';
    assert.equal((await f.engine.status(buyer, sessionId)).state, 'cancelled');
    assert.equal(f.sessions.get(sessionId).payment_intent.status, 'canceled');
    assert.equal(f.captures, 0);
  });
}

test('storage failure and a lost capture response recover without duplicate inventory', async () => {
  const f = fixture();
  const { sessionId } = await f.engine.create(buyer, 'order', '1');
  f.authorize(sessionId);
  f.loseCaptureResponse();
  await assert.rejects(f.engine.status(buyer, sessionId), /response lost/);
  f.failSave();
  await assert.rejects(f.restart().status(buyer, sessionId), /storage unavailable/);
  assert.equal(f.data.products[0].soldQuantity, 5);
  assert.equal((await f.engine.status(buyer, sessionId)).state, 'paid');
  assert.equal(f.captures, 1);
  assert.equal(f.data.products[0].soldQuantity, 5);
  assert.equal(f.data.deliveries.length, 1);
});

test('confirmed payment and delivery remain visible when notifications must retry', async () => {
  const f = fixture();
  const { sessionId } = await f.engine.create(buyer, 'order', '1');
  f.authorize(sessionId);
  f.setNotificationUnavailable(true);
  assert.equal((await f.engine.status(buyer, sessionId)).state, 'paid');
  assert.equal(f.data.orders[0].status, 'Confirmed');
  assert.equal(f.data.deliveries.length, 1);
  assert.equal(f.data.notifications.length, 0);
  const retry = f.restart();
  const event = { type: 'checkout.session.completed', data: { object: f.sessions.get(sessionId) } };
  await assert.rejects(retry.complete(event), /notification storage unavailable/);
  f.setNotificationUnavailable(false);
  await retry.complete(event);
  assert.equal((await retry.status(buyer, sessionId)).state, 'paid');
  assert.equal(f.data.notifications.length, 3);
  assert.equal(f.data.products[0].soldQuantity, 5);
  assert.equal(f.data.deliveries.length, 1);
  assert.equal(f.captures, 1);
});

test('rejects a live Checkout Session, malformed purchase and unsupported COD', async () => {
  const f = fixture();
  const { sessionId } = await f.engine.create(buyer, 'order', '1');
  f.authorize(sessionId);
  f.sessions.get(sessionId).livemode = true;
  await assert.rejects(f.engine.status(buyer, sessionId), /PAYMENT_MISMATCH/);
  assert.equal(f.captures, 0);
  await assert.rejects(
    f.engine.settle(buyer, 'rental', '1', 'initial', 'CashOnDelivery'),
    /INVALID_REQUEST/,
  );
  f.data.orders[0].items[0].quantity = 0;
  await assert.rejects(f.engine.quote(buyer, 'order', '1', 'bad'), /INVALID_REQUEST/);
});
