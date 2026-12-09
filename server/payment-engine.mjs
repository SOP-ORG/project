import { createHash, randomUUID } from 'node:crypto';

const resources = { order: 'orders', rental: 'rentals', booking: 'bookings' };
const fail = (code) => {
  throw new Error(code);
};
const money = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1_000_000)
    fail('INVALID_AMOUNT');
  return Math.round((value + Number.EPSILON) * 100);
};
const owner = (kind, r) => (kind === 'booking' ? r.providerId : r.companyId);
const memberHash = (kind, purpose, r) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        id: r.id,
        customerId: r.customerId,
        ownerId: owner(kind, r),
        total: purpose === 'due' ? r.amountDue : r.totalCost,
        items: r.items,
        productId: r.productId,
        serviceId: r.serviceId,
        bundleId: r.bundleId,
        deliveryCompanyId: r.deliveryCompanyId,
        addressId: r.addressId,
        deliveryCity: r.deliveryCity,
        deliveryFee: r.deliveryFee,
        setupFee: r.setupFee,
        contract: r.contract,
      }),
    )
    .digest('hex');

/** Local Sandbox only. The HTTP adapter serializes mutations; MockAPI is not a transactional payment database. */
export function createPaymentEngine({ repo, paypal, store, usdRate, now = () => new Date() }) {
  if (!Number.isFinite(usdRate) || usdRate <= 0) fail('INVALID_RATE');
  const transactions = () => Object.values(store.data);
  const target = (t, user, kind, id, purpose) =>
    t.customerId === user.id &&
    t.kind === kind &&
    t.requestIds.includes(id) &&
    t.purpose === purpose;

  async function inspect(user, kind, id, purpose) {
    const resource = resources[kind];
    if (
      !Object.hasOwn(resources, kind) ||
      !['initial', 'due'].includes(purpose) ||
      (purpose === 'due' && kind !== 'rental')
    )
      fail('INVALID_REQUEST');
    const first = await repo.get(resource, id);
    if (!first || first.customerId !== user.id) fail('NOT_ALLOWED');
    const members =
      purpose === 'initial' && first.bundleId
        ? await repo.all(resource, { bundleId: first.bundleId })
        : [first];
    if (!members.length || !members.some((r) => r.id === id)) fail('INVALID_REQUEST');
    for (const r of members) {
      if (r.customerId !== user.id || owner(kind, r) !== owner(kind, first)) fail('NOT_ALLOWED');
      if (purpose === 'due') {
        if (r.status !== 'Returned' || r.duePaidAt || !(r.amountDue > 0))
          fail('INVALID_TRANSITION');
      } else {
        if (r.status !== 'AwaitingPayment' || r.paidAt) fail('INVALID_TRANSITION');
        const deadline = Date.parse(r.paymentDeadline);
        if (!Number.isFinite(deadline) || deadline <= now().getTime()) fail('PAYMENT_EXPIRED');
        if (kind === 'rental' && !r.contract?.customerSignature) fail('NOT_SIGNED');
        if (
          kind !== 'booking' &&
          (!r.deliveryCompanyId ||
            !r.addressId ||
            !r.deliveryCity ||
            r.deliveryCompanyId !== first.deliveryCompanyId ||
            r.addressId !== first.addressId ||
            r.deliveryCity !== first.deliveryCity)
        )
          fail('NO_DELIVERY_COMPANY');
        if (kind === 'order') {
          if (!Array.isArray(r.items) || !r.items.length) fail('INVALID_REQUEST');
          for (const item of r.items) {
            if (!item.productId || !Number.isInteger(item.quantity) || item.quantity <= 0)
              fail('INVALID_REQUEST');
            const product = await repo.get('products', item.productId);
            if (!product || product.companyId !== r.companyId) fail('REQUEST_CHANGED');
          }
        }
      }
    }
    members.sort((a, b) => a.id.localeCompare(b.id));
    const totalCents = members.reduce(
      (sum, r) => sum + money(purpose === 'due' ? r.amountDue : r.totalCost),
      0,
    );
    if (totalCents > 100_000_000) fail('INVALID_AMOUNT');
    const quote = {
      amountJod: (totalCents / 100).toFixed(2),
      amountUsd: (Math.round(totalCents * usdRate) / 100).toFixed(2),
      currency: 'USD',
      usdRate,
      count: members.length,
    };
    const memberHashes = Object.fromEntries(
      members.map((r) => [r.id, memberHash(kind, purpose, r)]),
    );
    const fingerprint = createHash('sha256').update(JSON.stringify(memberHashes)).digest('hex');
    return { members, quote, fingerprint, memberHashes };
  }

  async function quote(user, kind, id, purpose = 'initial') {
    const recovery = transactions().find(
      (t) => target(t, user, kind, id, purpose) && t.captureStarted && !t.finalized,
    );
    if (recovery) return { ...recovery.quote, recoveryOrderId: recovery.orderId };
    return (await inspect(user, kind, id, purpose)).quote;
  }

  async function create(user, kind, id, purpose = 'initial') {
    const locked = transactions().find(
      (t) => target(t, user, kind, id, purpose) && t.captureStarted && !t.finalized,
    );
    if (locked) return { orderId: locked.orderId };
    const checked = await inspect(user, kind, id, purpose);
    let tx = transactions().find(
      (t) =>
        target(t, user, kind, id, purpose) &&
        !t.finalized &&
        t.fingerprint === checked.fingerprint &&
        Date.parse(t.expiresAt) > now().getTime(),
    );
    if (!tx) {
      tx = {
        key: randomUUID(),
        customerId: user.id,
        kind,
        purpose,
        requestIds: checked.members.map((r) => r.id),
        fingerprint: checked.fingerprint,
        memberHashes: checked.memberHashes,
        quote: checked.quote,
        createKey: randomUUID(),
        captureKey: randomUUID(),
        expiresAt: new Date(now().getTime() + 3 * 3600_000).toISOString(),
      };
      store.data[tx.key] = tx;
      await store.save();
    }
    if (!tx.orderId) {
      const order = await paypal.create(
        {
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: 'default',
              custom_id: tx.key,
              amount: { currency_code: 'USD', value: tx.quote.amountUsd },
            },
          ],
          payment_source: {
            paypal: {
              experience_context: { shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' },
            },
          },
        },
        tx.createKey,
      );
      if (!order.id) fail('PAYPAL_UNAVAILABLE');
      tx.orderId = order.id;
      await store.save();
    }
    return { orderId: tx.orderId };
  }

  function verify(tx, result) {
    const units = result.purchase_units;
    const captures = units?.[0]?.payments?.captures;
    if (
      result.id !== tx.orderId ||
      units?.length !== 1 ||
      units[0].custom_id !== tx.key ||
      captures?.length !== 1
    )
      fail('PAYMENT_MISMATCH');
    const cap = captures[0];
    if (result.status !== 'COMPLETED' || cap.status !== 'COMPLETED') fail('PAYMENT_NOT_COMPLETED');
    if (!cap.id || cap.amount?.currency_code !== 'USD' || cap.amount.value !== tx.quote.amountUsd)
      fail('PAYMENT_MISMATCH');
    return {
      orderId: tx.orderId,
      captureId: cap.id,
      currency: 'USD',
      amount: cap.amount.value,
      amountJod: tx.quote.amountJod,
      usdRate: tx.quote.usdRate,
      capturedAt: cap.create_time ?? now().toISOString(),
    };
  }

  async function notify(tx, userId, type, link, id) {
    const paymentKey = `${tx.orderId}:${type}:${userId}`;
    if ((await repo.all('notifications', { paypalPaymentKey: paymentKey })).length) return;
    await repo.add('notifications', {
      userId,
      type,
      title: `notifications.${type}.title`,
      body: `notifications.${type}.body`,
      link,
      params: { id },
      read: false,
      createdAt: now().toISOString(),
      paypalPaymentKey: paymentKey,
    });
  }

  async function finalize(tx) {
    const resource = resources[tx.kind];
    const list = [];
    for (const id of tx.requestIds) {
      const r = await repo.get(resource, id);
      if (!r || r.customerId !== tx.customerId) fail('REQUEST_CHANGED');
      const existing = tx.purpose === 'due' ? r.paypalDuePayment : r.paypalPayment;
      if (existing?.orderId === tx.orderId) {
        list.push(r);
        continue;
      }
      if (memberHash(tx.kind, tx.purpose, r) !== tx.memberHashes[id]) fail('REQUEST_CHANGED');
      if (
        (tx.purpose === 'initial' && (r.paidAt || r.status !== 'AwaitingPayment')) ||
        (tx.purpose === 'due' && (r.duePaidAt || r.status !== 'Returned'))
      )
        fail('REQUEST_CHANGED');
      if (tx.kind === 'order' && tx.purpose === 'initial') {
        const quantities = new Map();
        for (const item of r.items ?? []) {
          if (!Number.isInteger(item.quantity) || item.quantity <= 0 || !item.productId)
            fail('INVALID_REQUEST');
          quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
        }
        for (const [productId, quantity] of quantities) {
          const product = await repo.get('products', productId);
          const marker = `${tx.orderId}:${id}`;
          if (!(product.paypalSales ?? []).includes(marker)) {
            await repo.save('products', {
              ...product,
              soldQuantity: (product.soldQuantity ?? 0) + quantity,
              paypalSales: [...(product.paypalSales ?? []), marker],
            });
          }
        }
      }
      const changes =
        tx.purpose === 'due'
          ? { duePaidAt: tx.receipt.capturedAt, paypalDuePayment: tx.receipt }
          : {
              status: 'Confirmed',
              paymentMethod: 'PayPal',
              paidAt: tx.receipt.capturedAt,
              paypalPayment: tx.receipt,
            };
      const updated = await repo.save(resource, { ...r, ...changes });
      list.push(updated);
    }
    const first = list[0];
    if (tx.purpose === 'initial' && tx.kind !== 'booking') {
      let delivery = (await repo.all('deliveries', { paypalOrderId: tx.orderId }))[0];
      if (!delivery)
        delivery = await repo.add('deliveries', {
          purpose: 'delivery',
          kind: tx.kind,
          requestIds: tx.requestIds,
          bundleId: first.bundleId,
          customerId: tx.customerId,
          ownerId: first.companyId,
          deliveryCompanyId: first.deliveryCompanyId,
          addressId: first.addressId,
          city: first.deliveryCity,
          fee: Math.round(list.reduce((s, r) => s + r.deliveryFee, 0) * 100) / 100,
          setupRequired: list.some((r) => r.setupFee > 0),
          status: 'Requested',
          history: [{ status: 'Requested', at: now().toISOString() }],
          rejectedBy: [],
          createdAt: now().toISOString(),
          paypalOrderId: tx.orderId,
        });
      await notify(
        tx,
        first.deliveryCompanyId,
        'DeliveryRequested',
        '/delivery/requests',
        delivery.id,
      );
    }
    const ownerLink = tx.kind === 'booking' ? '/provider/bookings' : `/company/${resource}`;
    await notify(tx, owner(tx.kind, first), 'PaymentReceived', ownerLink, first.id);
    tx.finalized = true;
    await store.save();
    return { completed: true, kind: tx.kind, requestId: first.id, receipt: tx.receipt };
  }

  async function capture(user, orderId) {
    const tx = transactions().find((t) => t.orderId === orderId && t.customerId === user.id);
    if (!tx) fail('NOT_ALLOWED');
    if (tx.finalized)
      return { completed: true, kind: tx.kind, requestId: tx.requestIds[0], receipt: tx.receipt };
    if (!tx.receipt) {
      let result = await paypal.get(orderId);
      if (
        !result.purchase_units?.[0]?.payments?.captures?.length &&
        result.status !== 'COMPLETED'
      ) {
        const current = await inspect(user, tx.kind, tx.requestIds[0], tx.purpose);
        if (current.fingerprint !== tx.fingerprint) fail('REQUEST_CHANGED');
        if (Date.parse(tx.expiresAt) <= now().getTime()) fail('PAYMENT_EXPIRED');
        // Persist before collecting: a lost response must reuse this order and idempotency key.
        tx.captureStarted = true;
        await store.save();
        result = await paypal.capture(orderId, tx.captureKey);
      }
      tx.receipt = verify(tx, result);
      tx.captureStarted = true;
      await store.save();
    }
    return finalize(tx);
  }

  return { quote, create, capture };
}
