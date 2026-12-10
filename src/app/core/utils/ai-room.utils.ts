/** موضع مقترح لقطعة داخل صورة القاعة. x و y نسبة من العرض والارتفاع (0..1). */
export interface RoomPlacement {
  item: string;
  keywords: string[];
  quantity: number;
  x: number;
  y: number;
  reason: string;
}

export interface RoomPlan {
  summary: string;
  placements: RoomPlacement[];
}

/** أبعاد مصغّرة تحافظ على النسبة، أطول ضلع = max. الصور الأصغر تبقى كما هي. */
export function downscaleDims(width: number, height: number, max = 1024): { w: number; h: number } {
  if (width <= 0 || height <= 0) return { w: 0, h: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return { w: Math.round(width * scale), h: Math.round(height * scale) };
}

const clamp01 = (n: unknown) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0.5;
  // بعض النماذج تعطي نسبة مئوية (0..100) بدل (0..1). قيمة مثل 1.2 = تجاوز بسيط لا نسبة مئوية.
  const r = v > 1.5 ? v / 100 : v;
  return Math.min(0.97, Math.max(0.03, r));
};

/** ينظّف رد نموذج الرؤية: 8 مواضع كحد أقصى، إحداثيات داخل الصورة، كمية صحيحة موجبة. */
export function normalizeRoomPlan(raw: { summary?: unknown; placements?: unknown[] }): RoomPlan {
  const placements = (raw.placements ?? [])
    .map((p) => p as Partial<RoomPlacement>)
    .filter((p) => typeof p?.item === 'string' && p.item.trim())
    .slice(0, 8)
    .map((p) => ({
      item: String(p.item).trim().slice(0, 60),
      keywords: (p.keywords ?? [])
        .map((k) => String(k).trim().toLowerCase())
        .filter((k) => k.length > 1)
        .slice(0, 6),
      quantity: Math.max(1, Math.round(Number(p.quantity) || 1)),
      x: clamp01(p.x),
      y: clamp01(p.y),
      reason: String(p.reason ?? '')
        .trim()
        .slice(0, 200),
    }));
  return { summary: String(raw.summary ?? '').trim(), placements };
}

/**
 * أوقات الإطارات المأخوذة من فيديو القاعة (بالثواني): موزعة بين 10% و90% من المدة،
 * لتجنّب البداية والنهاية (غالباً اهتزاز أو شاشة سوداء). مدة غير صالحة = إطار واحد عند 0.
 */
export function frameTimes(duration: number, count = 4): number[] {
  if (!Number.isFinite(duration) || duration <= 0 || count < 1) return [0];
  if (count === 1) return [Math.round((duration / 2) * 100) / 100];
  return Array.from(
    { length: count },
    (_, i) => Math.round(duration * (0.1 + (0.8 * i) / (count - 1)) * 100) / 100,
  );
}

/** الإطارات المرسلة للنموذج: الرئيسي أولاً (عليه تُحسب المواضع) ثم زاويتان أخريان كحد أقصى. */
export function framesForModel(frames: string[], main: number, extra = 2): string[] {
  if (!frames.length) return [];
  const i = Math.min(Math.max(0, main), frames.length - 1);
  return [frames[i], ...frames.filter((_, j) => j !== i).slice(0, extra)];
}
