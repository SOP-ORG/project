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
        deliveryCandidateIds: r.deliveryCandidateIds,
        addressId: r.addressId,
        deliveryCity: r.deliveryCity,
        deliveryFee: r.deliveryFee,
        setupFee: r.setupFee,
        startDate: r.startDate,
        endDate: r.endDate,
        quantity: r.quantity,
        date: r.date,
        startTime: r.startTime,
        endTime: r.endTime,
        guests: r.guests,
        tierName: r.tierName,
        menuName: r.menuName,
        location: r.location,
        contract: r.contract,
      }),
    )
    .digest('hex');

/** Local Sandbox only. The HTTP adapter serializes mutations; MockAPI is not a transactional payment database. */
export function createPaymentEngine({ repo, stripe, store, usdRate, now = () => new Date() }) {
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
      typeof id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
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
          (!Array.isArray(r.deliveryCandidateIds) ||
            !r.deliveryCandidateIds.length ||
            !r.addressId ||
            !r.deliveryCity ||
            JSON.stringify([...r.deliveryCandidateIds].sort()) !==
              JSON.stringify([...first.deliveryCandidateIds].sort()) ||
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
      usdCents: Math.round(totalCents * usdRate),
    };
    const memberHashes = Object.fromEntries(
      members.map((r) => [r.id, memberHash(kind, purpose, r)]),
    );
    const fingerprint = createHash('sha256').update(JSON.stringify(memberHashes)).digest('hex');
    return { members, quote, fingerprint, memberHashes };
  }

  const active = (tx) => !tx.closed && !tx.finalized;
  const find = (user, kind, id, purpose) =>
    transactions().find((tx) => active(tx) && target(tx, user, kind, id, purpose));
  const outcome = (tx) => ({
    state: tx.fulfilled || tx.finalized ? 'paid' : tx.closed ? 'cancelled' : 'pending',
    kind: tx.kind,
    requestId: tx.requestIds[0],
    purpose: tx.purpose,
    cash: tx.method === 'CashOnDelivery',
    ...((tx.fulfilled || tx.finalized) && tx.method === 'Stripe' && tx.receipt
      ? { receipt: { amountUsd: tx.receipt.amount, capturedAt: tx.receipt.capturedAt } }
      : {}),
  });

  async function quote(user, kind, id, purpose = 'initial') {
    const existing = find(user, kind, id, purpose);
    if (existing?.sessionId) return { ...existing.quote, sessionId: existing.sessionId };
    return (await inspect(user, kind, id, purpose)).quote;
  }

  async function newAttempt(user, kind, id, purpose, method) {
    const checked = await inspect(user, kind, id, purpose);
    const ids = checked.members.map((r) => r.id);
    if (
      transactions().some(
        (tx) =>
          active(tx) &&
          tx.kind === kind &&
          tx.purpose === purpose &&
          tx.requestIds.some((member) => ids.includes(member)),
      )
    )
      fail('PAYMENT_PENDING');
    // Stripe requires an expiry at least 30 minutes away. Capture separately so
    // an earlier Rattiya deadline still applies.
    const deadline = Math.min(...checked.members.map((r) => Date.parse(r.paymentDeadline)));
    const earliest = Math.floor(now().getTime() / 1000) + 31 * 60;
    const latest = Math.floor(now().getTime() / 1000) + 3 * 3600;
    const expiresAt =
      purpose === 'due'
        ? latest
        : Math.min(latest, Math.max(earliest, Math.floor(deadline / 1000)));
    if (method === 'Stripe' && (checked.quote.usdCents < 50 || checked.quote.usdCents > 99_999_999))
      fail('INVALID_AMOUNT');
    const tx = {
      key: randomUUID(),
      customerId: user.id,
      kind,
      purpose,
      method,
      requestIds: ids,
      fingerprint: checked.fingerprint,
      memberHashes: checked.memberHashes,
      quote: checked.quote,
      expiresAt,
    };
    store.data[tx.key] = tx;
    try {
      await store.save();
    } catch (error) {
      delete store.data[tx.key];
      throw error;
    }
    return tx;
  }

  function verifySession(tx, session) {
    if (
      !/^cs_test_[A-Za-z0-9]+$/.test(session.id ?? '') ||
      (tx.sessionId && session.id !== tx.sessionId) ||
      session.livemode !== false ||
      session.mode !== 'payment' ||
      session.client_reference_id !== tx.key ||
      session.currency !== 'usd' ||
      session.amount_total !== tx.quote.usdCents
    )
      fail('PAYMENT_MISMATCH');
  }

  function verifyIntent(tx, intent, id = intent?.id) {
    if (
      !intent ||
      !/^pi_[A-Za-z0-9]+$/.test(id ?? '') ||
      id !== intent.id ||
      intent.livemode !== false ||
      intent.capture_method !== 'manual' ||
      intent.metadata?.payment_key !== tx.key ||
      intent.currency !== 'usd' ||
      intent.amount !== tx.quote.usdCents
    )
      fail('PAYMENT_MISMATCH');
  }

  async function close(tx) {
    tx.closed = true;
    try {
      await store.save();
    } catch (error) {
      tx.closed = false;
      throw error;
    }
    return outcome(tx);
  }

  async function collect(tx, session, abandon = false) {
    verifySession(tx, session);
    if (tx.closed || tx.finalized) return outcome(tx);
    if (tx.receipt) {
      await store.save();
      return finalize(tx);
    }
    if (session.status === 'expired') return close(tx);
    if (session.status === 'open') {
      if (!abandon) return outcome(tx);
      const expired = await stripe.expire(session.id, tx.key);
      verifySession(tx, expired);
      if (expired.status !== 'expired') fail('PAYMENT_PENDING');
      return close(tx);
    }
    if (session.status !== 'complete') fail('PAYMENT_PENDING');
    let intent = session.payment_intent;
    verifyIntent(tx, intent);
    const intentId = intent.id;
    if (intent.status === 'canceled') return close(tx);
    if (intent.status === 'requires_capture') {
      try {
        const current = await inspect({ id: tx.customerId }, tx.kind, tx.requestIds[0], tx.purpose);
        if (current.fingerprint !== tx.fingerprint) fail('REQUEST_CHANGED');
        if (abandon && !tx.captureStarted) fail('CHECKOUT_CANCELLED');
      } catch (error) {
        if (
          ![
            'REQUEST_CHANGED',
            'PAYMENT_EXPIRED',
            'INVALID_TRANSITION',
            'NOT_ALLOWED',
            'NOT_SIGNED',
            'INVALID_REQUEST',
            'INVALID_AMOUNT',
            'NO_DELIVERY_COMPANY',
            'CHECKOUT_CANCELLED',
          ].includes(error.message)
        )
          throw error;
        const cancelled = await stripe.cancel(intentId, tx.key);
        verifyIntent(tx, cancelled, intentId);
        if (cancelled.status !== 'canceled' || cancelled.amount_received !== 0)
          fail('PAYMENT_PENDING');
        await close(tx);
        if (error.message === 'CHECKOUT_CANCELLED') return outcome(tx);
        throw error;
      }
      if (intent.amount_capturable !== tx.quote.usdCents) fail('PAYMENT_MISMATCH');
      tx.captureStarted = true;
      await store.save();
      intent = await stripe.capture(intentId, tx);
      verifyIntent(tx, intent, intentId);
    }
    if (intent.status !== 'succeeded') return outcome(tx);
    if (intent.amount_received !== tx.quote.usdCents) fail('PAYMENT_MISMATCH');
    tx.receipt = {
      sessionId: tx.sessionId,
      paymentIntentId: intent.id,
      currency: 'USD',
      amount: tx.quote.amountUsd,
      amountJod: tx.quote.amountJod,
      usdRate: tx.quote.usdRate,
      capturedAt: now().toISOString(),
    };
    await store.save();
    return finalize(tx);
  }

  async function sessionFor(tx) {
    if (tx.sessionId) return stripe.get(tx.sessionId);
    if (now().getTime() >= tx.expiresAt * 1000) fail('PAYMENT_PENDING');
    const session = await stripe.create(tx);
    verifySession(tx, session);
    tx.sessionId = session.id;
    try {
      await store.save();
    } catch (error) {
      delete tx.sessionId;
      throw error;
    }
    return session;
  }

  async function create(user, kind, id, purpose = 'initial') {
    let tx = find(user, kind, id, purpose);
    if (tx?.method !== 'Stripe' && tx) fail('PAYMENT_PENDING');
    if (!tx) tx = await newAttempt(user, kind, id, purpose, 'Stripe');
    const session = await sessionFor(tx);
    if (session.status !== 'open')
      return { ...(await collect(tx, session)), sessionId: tx.sessionId };
    const current = await inspect(user, kind, id, purpose);
    if (current.fingerprint !== tx.fingerprint) {
      await collect(tx, session, true);
      fail('REQUEST_CHANGED');
    }
    if (
      typeof session.client_secret !== 'string' ||
      !session.client_secret.startsWith(tx.sessionId + '_secret_')
    )
      fail('PAYMENT_MISMATCH');
    return { state: 'open', sessionId: tx.sessionId, clientSecret: session.client_secret };
  }

  async function status(user, sessionId) {
    const tx = transactions().find((t) => t.sessionId === sessionId && t.customerId === user.id);
    if (!tx) fail('NOT_ALLOWED');
    if (!active(tx)) return outcome(tx);
    try {
      return await collect(tx, await stripe.get(sessionId));
    } catch (error) {
      if (tx.closed || tx.fulfilled) return outcome(tx);
      throw error;
    }
  }

  async function complete(event) {
    if (event.type !== 'checkout.session.completed') return;
    const session = event.data?.object;
    const tx = session && store.data[session.client_reference_id];
    if (!tx || tx.method !== 'Stripe' || !active(tx)) return;
    verifySession(tx, session);
    if (!tx.sessionId) {
      tx.sessionId = session.id;
      try {
        await store.save();
      } catch (error) {
        delete tx.sessionId;
        throw error;
      }
    }
    try {
      const result = await collect(tx, await stripe.get(tx.sessionId));
      if (result.state === 'pending') fail('PAYMENT_PENDING');
    } catch (error) {
      if (!tx.closed) throw error;
    }
  }

  async function settle(user, kind, id, purpose, method) {
    if (
      !['CashOnDelivery', 'Card', 'Wallet'].includes(method) ||
      (method === 'CashOnDelivery' && (kind !== 'order' || purpose !== 'initial'))
    )
      fail('INVALID_REQUEST');
    let tx = find(user, kind, id, purpose);
    if (tx?.method === 'Stripe') {
      const current = await collect(tx, await sessionFor(tx), true);
      if (current.state !== 'cancelled') fail('PAYMENT_PENDING');
      tx = undefined;
    }
    if (tx && tx.method !== method) fail('PAYMENT_PENDING');
    if (!tx) tx = await newAttempt(user, kind, id, purpose, method);
    tx.settledAt ??= now().toISOString();
    await store.save();
    return finalize(tx);
  }

  async function notify(tx, userId, type, link, id) {
    const paymentKey = `${tx.key}:${type}:${userId}`;
    if ((await repo.all('notifications', { paymentKey: paymentKey })).length) return;
    await repo.add('notifications', {
      userId,
      type,
      title: `notifications.${type}.title`,
      body: `notifications.${type}.body`,
      link,
      params: { id },
      read: false,
      createdAt: now().toISOString(),
      paymentKey: paymentKey,
    });
  }

  async function finalize(tx) {
    const resource = resources[tx.kind];
    const current = await Promise.all(tx.requestIds.map((id) => repo.get(resource, id)));
    const list = [];
    for (const r of current) {
      if (!r || r.customerId !== tx.customerId) fail('REQUEST_CHANGED');
      const id = r.id;
      const existing = tx.purpose === 'due' ? r.dueSettlementKey : r.paymentSettlementKey;
      if (existing === tx.key) {
        list.push(r);
        continue;
      }
      if (memberHash(tx.kind, tx.purpose, r) !== tx.memberHashes[id]) fail('REQUEST_CHANGED');
      if (
        (tx.purpose === 'initial' && (r.paidAt || r.status !== 'AwaitingPayment')) ||
        (tx.purpose === 'due' && (r.duePaidAt || r.status !== 'Returned'))
      )
        fail('REQUEST_CHANGED');
    }
    for (const r of current) {
      const id = r.id;
      if ((tx.purpose === 'due' ? r.dueSettlementKey : r.paymentSettlementKey) === tx.key) continue;
      if (tx.kind === 'order' && tx.purpose === 'initial' && tx.method !== 'CashOnDelivery') {
        const quantities = new Map();
        for (const item of r.items ?? []) {
          if (!Number.isInteger(item.quantity) || item.quantity <= 0 || !item.productId)
            fail('INVALID_REQUEST');
          quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
        }
        for (const [productId, quantity] of quantities) {
          const product = await repo.get('products', productId);
          const marker = `${tx.key}:${id}`;
          if (!product || product.companyId !== r.companyId) fail('REQUEST_CHANGED');
          if (!(product.paymentSales ?? []).includes(marker)) {
            await repo.save('products', {
              ...product,
              soldQuantity: (product.soldQuantity ?? 0) + quantity,
              paymentSales: [...(product.paymentSales ?? []), marker],
            });
          }
        }
      }
      const receipt = tx.receipt;
      const paidAt = receipt?.capturedAt ?? tx.settledAt;
      const changes =
        tx.purpose === 'due'
          ? {
              duePaidAt: paidAt,
              dueSettlementKey: tx.key,
              ...(receipt ? { stripeDuePayment: receipt } : {}),
            }
          : {
              status: 'Confirmed',
              paymentMethod: tx.method,
              paymentSettlementKey: tx.key,
              ...(tx.method === 'CashOnDelivery' ? {} : { paidAt }),
              ...(receipt ? { stripePayment: receipt } : {}),
            };
      const updated = await repo.save(resource, { ...r, ...changes });
      list.push(updated);
    }
    const first = list.find((r) => r.id === tx.requestIds[0]);
    let delivery;
    if (tx.purpose === 'initial' && tx.kind !== 'booking') {
      delivery = (await repo.all('deliveries', { paymentKey: tx.key }))[0];
      if (!delivery)
        delivery = await repo.add('deliveries', {
          purpose: 'delivery',
          kind: tx.kind,
          requestIds: tx.requestIds,
          bundleId: first.bundleId,
          customerId: tx.customerId,
          ownerId: first.companyId,
          candidateIds: first.deliveryCandidateIds,
          addressId: first.addressId,
          city: first.deliveryCity,
          fee: Math.round(list.reduce((s, r) => s + r.deliveryFee, 0) * 100) / 100,
          setupRequired: list.some((r) => r.setupFee > 0),
          status: 'Requested',
          history: [{ status: 'Requested', at: now().toISOString() }],
          createdAt: now().toISOString(),
          paymentKey: tx.key,
        });
    }
    // Notifications retry independently of the customer-facing payment outcome.
    if (!tx.fulfilled) {
      tx.fulfilled = true;
      try {
        await store.save();
      } catch (error) {
        tx.fulfilled = false;
        throw error;
      }
    }
    if (delivery) {
      for (const companyId of delivery.candidateIds) {
        await notify(tx, companyId, 'DeliveryRequested', '/delivery/requests', delivery.id);
      }
    }
    const ownerLink = tx.kind === 'booking' ? '/provider/bookings' : `/company/${resource}`;
    await notify(tx, owner(tx.kind, first), 'PaymentReceived', ownerLink, first.id);
    tx.finalized = true;
    try {
      await store.save();
    } catch (error) {
      tx.finalized = false;
      throw error;
    }
    return outcome(tx);
  }

  return { quote, create, status, complete, settle };
}
