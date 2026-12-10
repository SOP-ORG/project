import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const fixtureBase = '/api/stripe/fixtures';
export const fixtureProject = 'demo-rattiya-stripe';
export const emulatorIdentity = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com';
const email = 'buyer@rattiya.test';
const password = 'RattiyaSandbox42!';
const resourceNames = [
  'users',
  'categories',
  'products',
  'services',
  'orders',
  'rentals',
  'bookings',
  'events',
  'reviews',
  'comments',
  'messages',
  'notifications',
  'packages',
  'rfqs',
  'deliveries',
];

async function fixtureCustomer() {
  const signIn = () => emulatorRequest('signInWithPassword');
  const existing = await signIn();
  if (existing.localId) return existing.localId;
  const created = await emulatorRequest('signUp');
  if (created.localId) return created.localId;
  throw new Error('FIXTURE_AUTH_UNAVAILABLE');
}

async function emulatorRequest(action) {
  const response = await fetch(emulatorIdentity + '/v1/accounts:' + action + '?key=local-demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
    signal: AbortSignal.timeout(8_000),
  });
  return response.ok ? response.json() : {};
}

export async function openStripeFixtures(file) {
  const firebaseUid = await fixtureCustomer();
  const blank = Object.fromEntries(resourceNames.map((name) => [name, []]));
  let data;
  try {
    data = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    data = { ...blank, ...seed(firebaseUid) };
  }
  const profile = data.users.find((user) => user.id === 'stripe-buyer');
  if (!profile || profile.email !== email) throw new Error('INVALID_FIXTURE_DATA');
  profile.firebaseUid = firebaseUid;

  async function persist() {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file + '.tmp', JSON.stringify(data, null, 2), { mode: 0o600 });
    await rename(file + '.tmp', file);
  }
  await persist();

  const repo = {
    get(type, id) {
      return data[type].find((row) => row.id === id);
    },
    all(type, query = {}) {
      return data[type].filter((row) =>
        Object.entries(query).every(([key, value]) => String(row[key]) === String(value)),
      );
    },
    async save(type, record) {
      const index = data[type].findIndex((row) => row.id === record.id);
      if (index < 0) throw new Error('INVALID_REQUEST');
      data[type][index] = record;
      await persist();
      return record;
    },
    async add(type, record) {
      const created = { ...record, id: randomUUID() };
      data[type].push(created);
      await persist();
      return created;
    },
  };

  return {
    repo,
    async handle(request, url, readBody) {
      const [, type, id, ...extra] = url.pathname.slice(fixtureBase.length).split('/');
      if (!resourceNames.includes(type) || extra.length || (id && !/^[a-zA-Z0-9_-]+$/.test(id)))
        return [404, { code: 'INVALID_REQUEST' }];
      if (request.method === 'GET') {
        const result = id
          ? repo.get(type, id)
          : repo.all(type, Object.fromEntries(url.searchParams));
        return result ? [200, result] : [404, { code: 'INVALID_REQUEST' }];
      }
      if (request.method === 'POST' && !id)
        return [201, await repo.add(type, await readBody(request))];
      if (request.method === 'PUT' && id)
        return [200, await repo.save(type, { ...(await readBody(request)), id })];
      if (request.method === 'DELETE' && id) {
        data[type] = data[type].filter((row) => row.id !== id);
        await persist();
        return [200, { id }];
      }
      return [405, { code: 'INVALID_REQUEST' }];
    },
  };
}

function seed(firebaseUid) {
  const createdAt = new Date().toISOString();
  const paymentDeadline = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const date = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  const customerId = 'stripe-buyer';
  const companyId = 'stripe-company';
  const providerId = 'stripe-provider';
  const productId = 'stripe-lights';
  const serviceId = 'stripe-photography';
  const deliveryId = 'stripe-courier';
  const common = { customerId, status: 'AwaitingPayment', paymentDeadline, createdAt };
  const delivery = {
    companyId,
    deliveryFee: 2,
    setupFee: 0,
    deliveryCandidateIds: [deliveryId],
    addressId: 'stripe-address',
    deliveryCity: 'عمّان',
  };
  const booking = {
    ...common,
    providerId,
    serviceId,
    serviceType: 'Service',
    date,
    startTime: '15:00',
    endTime: '17:00',
    guests: 20,
    location: 'Amman',
    totalCost: 12,
    changes: [],
  };
  const business = (id, role, fullName) => ({
    id,
    role,
    fullName,
    status: 'Approved',
    email: id + '@rattiya.test',
    createdAt,
    business: { name: fullName, city: 'عمّان' },
  });
  return {
    users: [
      {
        id: customerId,
        firebaseUid,
        email,
        fullName: 'Stripe Test Customer',
        phone: '0790000000',
        role: 'Customer',
        status: 'Approved',
        createdAt,
        wishlist: [],
        addresses: [
          { id: 'stripe-address', label: 'Test venue', city: 'عمّان', street: 'Test address' },
        ],
      },
      business(companyId, 'Company', 'Rattiya Equipment'),
      business(providerId, 'ServiceProvider', 'Rattiya Photography'),
      business(deliveryId, 'DeliveryCompany', 'Rattiya Delivery'),
    ],
    products: [{ id: productId, companyId, name: 'Stage lights', soldQuantity: 0 }],
    services: [{ id: serviceId, providerId, name: 'Event photography', serviceType: 'Service' }],
    orders: [
      {
        ...common,
        ...delivery,
        id: 'stripe-order',
        totalCost: 10,
        items: [{ productId, name: 'Stage lights', quantity: 1, unitPrice: 8 }],
      },
    ],
    rentals: [
      {
        ...common,
        ...delivery,
        id: 'stripe-rental',
        productId,
        quantity: 1,
        startDate: date,
        endDate: date,
        totalCost: 15,
        rentalCost: 8,
        deposit: 5,
        contract: { terms: 'Synthetic test rental', customerSignature: 'Stripe Test Customer' },
      },
      {
        ...common,
        ...delivery,
        id: 'stripe-due',
        productId,
        quantity: 1,
        startDate: date,
        endDate: date,
        totalCost: 15,
        status: 'Returned',
        amountDue: 5,
      },
    ],
    bookings: [
      { ...booking, id: 'stripe-booking' },
      { ...booking, id: 'stripe-package-a', bundleId: 'stripe-package', totalCost: 12 },
      { ...booking, id: 'stripe-package-b', bundleId: 'stripe-package', totalCost: 8 },
    ],
  };
}
