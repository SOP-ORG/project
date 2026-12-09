// =====================================================================
// محسّن توزيع القاعة (داخل مصمم الفعالية). النموذج يقترح المناطق ونسبها فقط،
// والكود يحوّل أبعاد القاعة إلى مخطط: مناطق بالأمتار وطاولات دائرية بمسافات آمنة.
// =====================================================================

export type ZoneKind = 'stage' | 'dance' | 'seating' | 'dining' | 'service' | 'other' | 'reception';

export const ZONE_KINDS: ZoneKind[] = [
  'stage',
  'dance',
  'seating',
  'dining',
  'service',
  'other',
  'reception',
];

export interface DesignZone {
  name: string;
  kind: ZoneKind;
  /** نسبة من مساحة القاعة (مجموع المناطق = 100). */
  share: number;
}

export interface LayoutRect {
  name: string;
  kind: ZoneKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutTable {
  x: number;
  y: number;
  r: number;
}

export interface RoomLayout {
  width: number;
  length: number;
  zones: LayoutRect[];
  tables: LayoutTable[];
  /** المقاعد التي يتسع لها المخطط. */
  seats: number;
  /** الطاولات المطلوبة لعدد الضيوف. */
  tablesNeeded: number;
}

/** طاولة دائرية لـ 8 أشخاص بقطر 1.8 م، وممر 1.2 م بين الطاولات (مع الكراسي). */
export const TABLE_SEATS = 8;
const TABLE_DIAMETER = 1.8;
const PITCH = TABLE_DIAMETER + 1.2;
const EDGE = 0.6;

const DEFAULT_ZONES: DesignZone[] = [
  { name: 'stage', kind: 'stage', share: 15 },
  { name: 'seating', kind: 'seating', share: 60 },
  { name: 'dining', kind: 'dining', share: 15 },
  { name: 'reception', kind: 'reception', share: 10 },
];

/** ينظّف مناطق النموذج: 6 كحد أقصى، نسب بين 5 و70، ومنطقة جلوس واحدة على الأقل. المجموع 100. */
export function normalizeZones(raw: unknown[] | undefined): DesignZone[] {
  const zones = (raw ?? [])
    .map((x) => x as Partial<DesignZone>)
    .filter((z) => typeof z?.name === 'string' && z.name.trim())
    .slice(0, 6)
    .map((z) => ({
      name: String(z.name).trim().slice(0, 40),
      kind: ZONE_KINDS.includes(z.kind as ZoneKind) ? (z.kind as ZoneKind) : 'other',
      share: Math.min(70, Math.max(5, Number(z.share) || 10)),
    }));
  const list: DesignZone[] = zones;
  if (!list.length) return DEFAULT_ZONES.map((z) => ({ ...z }));
  if (!list.some((z) => z.kind === 'seating'))
    list.push({ name: 'seating', kind: 'seating', share: 50 });
  const total = list.reduce((s, z) => s + z.share, 0);
  return list.map((z) => ({ ...z, share: Math.round((z.share / total) * 1000) / 10 }));
}

/**
 * يرسم المناطق شرائح بعرض القاعة على طولها: المنصة في المقدمة والاستقبال عند المدخل،
 * ثم يوزّع الطاولات في مناطق الجلوس على شبكة تترك ممرات، حتى عدد الطاولات المطلوب.
 */
export function layoutRoom(
  width: number,
  length: number,
  zones: DesignZone[],
  guests: number,
): RoomLayout {
  const ordered = [...zones].sort(
    (a, b) => ZONE_KINDS.indexOf(a.kind) - ZONE_KINDS.indexOf(b.kind),
  );
  const total = ordered.reduce((s, z) => s + z.share, 0) || 1;
  let y = 0;
  const rects: LayoutRect[] = ordered.map((z) => {
    const h = (z.share / total) * length;
    const r = { name: z.name, kind: z.kind, x: 0, y, w: width, h };
    y += h;
    return r;
  });

  const tablesNeeded = Math.ceil(Math.max(0, guests) / TABLE_SEATS);
  const tables: LayoutTable[] = [];
  for (const z of rects.filter((r) => r.kind === 'seating' || r.kind === 'dining')) {
    if (z.kind === 'dining' && rects.some((r) => r.kind === 'seating')) continue;
    const cols = Math.floor((z.w - 2 * EDGE + 1.2) / PITCH);
    const rows = Math.floor((z.h - 2 * EDGE + 1.2) / PITCH);
    if (cols < 1 || rows < 1) continue;
    const gridW = cols * PITCH - 1.2;
    const gridH = rows * PITCH - 1.2;
    const x0 = z.x + (z.w - gridW) / 2 + TABLE_DIAMETER / 2;
    const y0 = z.y + (z.h - gridH) / 2 + TABLE_DIAMETER / 2;
    for (let r = 0; r < rows && tables.length < tablesNeeded; r++) {
      for (let c = 0; c < cols && tables.length < tablesNeeded; c++) {
        tables.push({
          x: round2(x0 + c * PITCH),
          y: round2(y0 + r * PITCH),
          r: TABLE_DIAMETER / 2,
        });
      }
    }
  }

  return {
    width,
    length,
    zones: rects.map((r) => ({ ...r, y: round2(r.y), h: round2(r.h) })),
    tables,
    seats: tables.length * TABLE_SEATS,
    tablesNeeded,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
