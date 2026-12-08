/** يقرّب أي قيمة مالية إلى منزلتين عشريتين، عند التخزين وعند العرض. [ملحق §4.4] */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** مجموع قيم مالية مع التقريب. */
export function sumMoney(values: number[]): number {
  return roundMoney(values.reduce((s, v) => s + v, 0));
}

/**
 * يوزّع مبلغاً على أجزاء بنسبة أوزانها، ويضيف فرق التقريب إلى آخر جزء
 * حتى يساوي المجموع المبلغ بالضبط. [ملحق §9، §10]
 */
export function allocateProportionally(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((s, w) => s + w, 0);
  const shares = weights.map((w) =>
    roundMoney(sum === 0 ? total / weights.length : (total * w) / sum),
  );
  const diff = roundMoney(total - shares.reduce((s, v) => s + v, 0));
  shares[shares.length - 1] = roundMoney(shares[shares.length - 1] + diff);
  return shares;
}
