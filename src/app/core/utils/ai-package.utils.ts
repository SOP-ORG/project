import { roundMoney } from './money.utils';

export interface PackageCandidate {
  itemId: string;
  itemType: 'product' | 'service';
  name: string;
  unitPrice: number;
  quantityLimit: number;
}
export interface PackageDraft {
  name: string;
  description: string;
  items: (PackageCandidate & { quantity: number })[];
  price: number;
}

/** الميزانية إن كتبها المالك في تفضيلاته («بميزانية 300» أو «300 دينار»). */
export function budgetFromNotes(notes: string): number | null {
  const t = notes.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m =
    /(?:ميزاني[^\d\s]*|بحدود|budget(?: of)?)\s*(\d+(?:\.\d+)?)/i.exec(t) ??
    /(\d+(?:\.\d+)?)\s*(?:دينار|د\.أ|jod|jd)/i.exec(t);
  const n = m ? Number(m[1]) : 0;
  return n > 0 ? n : null;
}

/** لا تُقبل عناصر خارج كتالوج المالك، ولا تؤخذ أي أسعار من النموذج. */
export function normalizePackageDraft(
  raw: unknown,
  candidates: PackageCandidate[],
  budget: number | null = null,
): PackageDraft {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const allowed = new Map(
    candidates
      .filter((c) => Number.isFinite(c.unitPrice) && c.unitPrice > 0 && c.quantityLimit >= 1)
      .map((c) => [c.itemId, c]),
  );
  const seen = new Set<string>();
  const items: PackageDraft['items'] = [];
  for (const value of Array.isArray(r['items']) ? r['items'] : []) {
    if (!value || typeof value !== 'object') continue;
    const itemId = String(value.itemId ?? '');
    const c = allowed.get(itemId);
    const qty = Number(value.quantity);
    if (!c || seen.has(itemId) || !Number.isFinite(qty) || qty <= 0) continue;
    seen.add(itemId);
    let quantity =
      c.itemType === 'service'
        ? 1
        : Math.min(Math.floor(c.quantityLimit), Math.max(1, Math.floor(qty)));
    if (budget !== null) {
      const spent = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
      quantity = Math.min(quantity, Math.floor(roundMoney(budget - spent) / c.unitPrice));
      if (quantity < 1) continue;
    }
    items.push({ ...c, quantity });
    if (items.length === 10) break;
  }
  return {
    name: String(r['name'] ?? '')
      .trim()
      .slice(0, 100),
    description: String(r['description'] ?? '')
      .trim()
      .slice(0, 2000),
    items,
    price: roundMoney(items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0)),
  };
}
