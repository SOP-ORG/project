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
        deliveryCompanyId: '9',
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
      const saved = { ...structuredClone(item), id: String(data[type].length + 1) };
      data[type].push(saved);
      return saved;
    },
  };
  let purchase;
  const result = () => ({
    id: 'PP-1',
    status: pending ? 'APPROVED' : 'COMPLETED',
    purchase_units: [
      {
        ...purchase,
        payments: {
          captures: [
            {
              id: 'CAP-1',
              status: pending ? 'PENDING' : 'COMPLETED',
              amount: { currency_code: 'USD', value: wrongAmount ? '0.99' : purchase.amount.value },
            },
          ],
        },
      },
    ],
  });
  const paypal = {
    async create(body) {
      purchase = body.purchase_units[0];
      return { id: 'PP-1' };
    },
    async capture() {
      captures++;
      if (lostCaptureResponse) {
        lostCaptureResponse = false;
        throw new Error('response lost');
      }
      return result();
    },
    async get() {
      return captures ? result() : { id: 'PP-1', status: 'APPROVED' };
    },
  };
  const store = { data: txs, async save() {} };
  const engine = createPaymentEngine({
    repo,
    paypal,
    store,
    now: () => new Date('2030-01-01'),
    usdRate: 1.41,
  });
  return {
    engine,
    data,
    txs,
    get captures() {
      return captures;
    },
    pending: () => (pending = true),
    wrongAmount: () => (wrongAmount = true),
    failSave: () => (failSave = true),
    loseCaptureResponse: () => (lostCaptureResponse = true),
    restart: () =>
      createPaymentEngine({
        repo,
        paypal,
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
test('completed capture finalizes once, including inventory and delivery', async () => {
  const f = fixture();
  const order = await f.engine.create(buyer, 'order', '1');
  await f.engine.capture(buyer, order.orderId);
  await f.engine.capture(buyer, order.orderId);
  assert.equal(f.captures, 1);
  assert.equal(f.data.orders[0].status, 'Confirmed');
  assert.equal(f.data.orders[0].paymentMethod, 'PayPal');
  assert.equal(f.data.products[0].soldQuantity, 5);
  assert.equal(f.data.deliveries.length, 1);
  assert.equal(f.data.notifications.length, 2);
});
test('pending capture or wrong amount cannot mark a request paid', async () => {
  for (const mode of ['pending', 'wrongAmount']) {
    const f = fixture();
    const order = await f.engine.create(buyer, 'order', '1');
    f[mode]();
    await assert.rejects(
      f.engine.capture(buyer, order.orderId),
      /PAYMENT_NOT_COMPLETED|PAYMENT_MISMATCH/,
    );
    assert.equal(f.data.orders[0].status, 'AwaitingPayment');
    assert.equal(f.data.products[0].soldQuantity, 3);
  }
});
test('failed persistence can retry without another capture or inventory increment', async () => {
  const f = fixture();
  const order = await f.engine.create(buyer, 'order', '1');
  f.failSave();
  await assert.rejects(f.engine.capture(buyer, order.orderId), /storage unavailable/);
  await f.engine.capture(buyer, order.orderId);
  assert.equal(f.captures, 1);
  assert.equal(f.data.products[0].soldQuantity, 5);
  assert.equal(f.data.orders[0].status, 'Confirmed');
});
test('changed totals are rejected before collecting money', async () => {
  const f = fixture();
  const order = await f.engine.create(buyer, 'order', '1');
  f.data.orders[0].totalCost = 200;
  await assert.rejects(f.engine.capture(buyer, order.orderId), /REQUEST_CHANGED/);
  assert.equal(f.captures, 0);
});
test('rental due payment records only the due receipt, with no second delivery', async () => {
  const f = fixture();
  f.data.rentals.push({
    id: 'r',
    customerId: '11',
    companyId: '8',
    status: 'Returned',
    amountDue: 5,
  });
  const order = await f.engine.create(buyer, 'rental', 'r', 'due');
  await f.engine.capture(buyer, order.orderId);
  assert.ok(f.data.rentals[0].duePaidAt);
  assert.equal(f.data.rentals[0].status, 'Returned');
  assert.equal(f.data.deliveries.length, 0);
});

test('lost capture response recovers after restart without collecting again', async () => {
  const f = fixture();
  const order = await f.engine.create(buyer, 'order', '1');
  f.loseCaptureResponse();
  await assert.rejects(f.engine.capture(buyer, order.orderId), /response lost/);
  const restarted = f.restart();
  assert.equal((await restarted.quote(buyer, 'order', '1')).recoveryOrderId, order.orderId);
  await restarted.capture(buyer, order.orderId);
  assert.equal(f.captures, 1);
  assert.equal(f.data.orders[0].status, 'Confirmed');
});
test('a valid bundle is collected once and creates one delivery', async () => {
  const f = fixture();
  f.data.orders[0].bundleId = 'B';
  f.data.orders.push({
    ...structuredClone(f.data.orders[0]),
    id: '2',
    totalCost: 10,
    deliveryFee: 0,
  });
  assert.equal((await f.engine.quote(buyer, 'order', '1')).amountUsd, '42.30');
  const order = await f.engine.create(buyer, 'order', '1');
  await f.engine.capture(buyer, order.orderId);
  assert.equal(f.captures, 1);
  assert.equal(f.data.orders.filter((r) => r.status === 'Confirmed').length, 2);
  assert.equal(f.data.deliveries.length, 1);
  assert.equal(f.data.products[0].soldQuantity, 7);
});
test('an existing order cannot be captured by another customer', async () => {
  const f = fixture();
  const order = await f.engine.create(buyer, 'order', '1');
  await assert.rejects(f.engine.capture({ id: '12' }, order.orderId), /NOT_ALLOWED/);
  assert.equal(f.captures, 0);
});
test('malformed amounts and quantities are refused before checkout creation', async () => {
  const f = fixture();
  f.data.orders[0].totalCost = -1;
  await assert.rejects(f.engine.create(buyer, 'order', '1'), /INVALID_AMOUNT/);
  f.data.orders[0].totalCost = 20;
  f.data.orders[0].items[0].quantity = 0;
  await assert.rejects(f.engine.create(buyer, 'order', '1'), /INVALID_REQUEST/);
});
