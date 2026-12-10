import { Booking, Order, Rental, RequestKind } from '../../core/models';
import { AnyRequest } from '../../core/utils/request.utils';

/** سطر في ملخص التكلفة: مفتاح ترجمة ومبلغ. */
export interface CostLine {
  key: string;
  amount: number;
  /** سطر الإجمالي (يُبرز). */
  total?: boolean;
  /** مبلغ يعود للعميل (يُعرض بالسالب). */
  refund?: boolean;
}

/** المجموع قبل التركيب والتوصيل لطلب شراء. */
export function itemsSubtotal(o: Pick<Order, 'items'>): number {
  return o.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
}

/**
 * ملخص تكلفة الطلب كما حُسب وقت إنشائه، بلا أسطر صفرية.
 * الإجمالي يُؤخذ من الطلب نفسه (المصدر المعتمد)، لا من جمع الأسطر.
 */
export function costLines(kind: RequestKind, r: AnyRequest): CostLine[] {
  const lines: CostLine[] = [];
  const add = (key: string, amount: number | undefined, extra: Partial<CostLine> = {}) => {
    if (amount) lines.push({ key, amount, ...extra });
  };
  if (kind === 'order') {
    const o = r as Order;
    add('requestDetail.subtotal', itemsSubtotal(o));
    add('requestDetail.setup', o.setupFee);
    add('requestDetail.delivery', o.deliveryFee);
  } else if (kind === 'rental') {
    const x = r as Rental;
    add('requestDetail.rentalCost', x.rentalCost);
    add('requestDetail.setup', x.setupFee);
    add('requestDetail.delivery', x.deliveryFee);
    add('requestDetail.deposit', x.deposit);
  } else {
    const b = r as Booking;
    const paidChanges = (b.changes ?? [])
      .filter((c) => c.paid && !c.reverted)
      .reduce((s, c) => s + c.extraCost, 0);
    add('requestDetail.base', b.totalCost - paidChanges);
    add('requestDetail.changes', paidChanges);
  }
  lines.push({ key: 'requestDetail.total', amount: r.totalCost, total: true });
  add('requestDetail.refund', r.refundAmount, { refund: true });
  return lines;
}
