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
  /** ممر ومساحات وصول مقترحة، لا تمثل شهادة مطابقة للمكان الفعلي. */
  aisle: LayoutRect;
  accessible: LayoutRect[];
  accessibleRequested: number;
  capacity: number;
}

/** طاولة دائرية لـ 8 أشخاص بقطر 1.8 م، وممر 1.2 م بين الطاولات (مع الكراسي). */
export const TABLE_SEATS = 8;
const TABLE_DIAMETER = 1.8;
/** يشمل مساحة الكراسي حول سطح الطاولة، ثم فراغاً بين مجموعات الجلوس. */
const CHAIR_CLEARANCE = 0.45;
const FOOTPRINT_RADIUS = TABLE_DIAMETER / 2 + CHAIR_CLEARANCE;
const PITCH = FOOTPRINT_RADIUS * 2 + 1.2;
const EDGE = 0.6;

export interface LayoutOptions {
  aisleWidth?: number;
  accessiblePlaces?: number;
}

const DEFAULT_ZONES: DesignZone[] = [
  { name: 'stage', kind: 'stage', share: 15 },
  { name: 'seating', kind: 'seating', share: 60 },
  { name: 'dining', kind: 'dining', share: 15 },
  { name: 'reception', kind: 'reception', share: 10 },
];

/**
 * توزيع مبدئي حسب نوع الفعالية، يحسبه الكود بلا نموذج (محسّن التوزيع المستقل).
 * الأسماء تُترجم في الصفحة حسب النوع؛ المجموع 100.
 */
const ZONES_BY_TYPE: Record<string, [ZoneKind, number][]> = {
  Wedding: [
    ['stage', 12],
    ['dance', 15],
    ['dining', 55],
    ['service', 8],
    ['reception', 10],
  ],
  Conference: [
    ['stage', 15],
    ['seating', 65],
    ['service', 8],
    ['reception', 12],
  ],
  Exhibition: [
    ['other', 55],
    ['seating', 15],
    ['service', 10],
    ['reception', 20],
  ],
  Birthday: [
    ['stage', 8],
    ['dance', 15],
    ['dining', 55],
    ['service', 12],
    ['reception', 10],
  ],
  Graduation: [
    ['stage', 18],
    ['seating', 62],
    ['service', 8],
    ['reception', 12],
  ],
};

export function defaultZonesFor(type: string): DesignZone[] {
  const list = ZONES_BY_TYPE[type];
  if (!list) return DEFAULT_ZONES.map((z) => ({ ...z }));
  return list.map(([kind, share]) => ({ name: kind, kind, share }));
}

/** ينظّف مناطق النموذج: 6 كحد أقصى، نسب بين 5 و70، ومنطقة جلوس واحدة على الأقل. المجموع 100. */
export function normalizeZones(raw: unknown[] | undefined): DesignZone[] {
  const zones = (Array.isArray(raw) ? raw : [])
    .map((x) => x as Partial<DesignZone>)
    .filter((z) => typeof z?.name === 'string' && z.name.trim())
    .slice(0, 6)
    .map((z) => ({
      name: String(z.name).trim().slice(0, 40),
      kind: ZONE_KINDS.includes(z.kind as ZoneKind) ? (z.kind as ZoneKind) : 'other',
      share: Number.isFinite(Number(z.share))
        ? Math.min(70, Math.max(5, Number(z.share) || 10))
        : 10,
    }));
  const list: DesignZone[] = zones;
  if (!list.length) return DEFAULT_ZONES.map((z) => ({ ...z }));
  // منطقة الطعام تحمل الطاولات أيضاً (layoutRoom)، فلا نضيف جلوساً فوقها ونغيّر نسب النموذج.
  if (!list.some((z) => z.kind === 'seating' || z.kind === 'dining')) {
    if (list.length === 6) list.pop();
    list.push({ name: 'seating', kind: 'seating', share: 50 });
  }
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
  options: LayoutOptions = {},
): RoomLayout {
  width = Number.isFinite(width) ? Math.max(0, Math.min(200, width)) : 0;
  length = Number.isFinite(length) ? Math.max(0, Math.min(200, length)) : 0;
  guests = Number.isFinite(guests) ? Math.max(0, Math.min(10000, Math.round(guests))) : 0;
  const aisleWidth = Math.min(width, Math.max(1.2, Math.min(3, Number(options.aisleWidth) || 1.5)));
  const accessibleRequested = Math.max(
    0,
    Math.min(20, Math.floor(Number(options.accessiblePlaces) || 0)),
  );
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

  const stageEnd = Math.max(0, ...rects.filter((z) => z.kind === 'stage').map((z) => z.y + z.h));
  const aisle: LayoutRect = {
    name: 'aisle',
    kind: 'other',
    x: (width - aisleWidth) / 2,
    y: stageEnd,
    w: aisleWidth,
    h: length - stageEnd,
  };
  const seating = rects.filter(
    (z) =>
      z.kind === 'seating' || (!rects.some((r) => r.kind === 'seating') && z.kind === 'dining'),
  );
  const accessible: LayoutRect[] = [];
  // مساحات 1.5 × 1.5م بمحاذاة الممر، ضمن منطقة الجلوس، بلا افتراض مواضع مخارج حقيقية.
  for (const z of [...seating].reverse()) {
    for (let n = 0; accessible.length < accessibleRequested; n++) {
      const y = z.y + z.h - EDGE - 1.5 * (n + 1);
      if (y < z.y + EDGE || aisle.x - 1.5 < EDGE) break;
      accessible.push({ name: 'accessible', kind: 'other', x: aisle.x - 1.5, y, w: 1.5, h: 1.5 });
    }
  }
  const tablesNeeded = Math.ceil(Math.max(0, guests - accessible.length) / TABLE_SEATS);
  const tables: LayoutTable[] = [];
  for (const z of seating) {
    const blocks = [
      { x: EDGE, right: aisle.x - EDGE },
      { x: aisle.x + aisle.w + EDGE, right: width - EDGE },
    ];
    for (const block of blocks) {
      for (
        let y = z.y + EDGE + FOOTPRINT_RADIUS;
        y + FOOTPRINT_RADIUS <= z.y + z.h - EDGE + 1e-8 && tables.length < tablesNeeded;
        y += PITCH
      ) {
        for (
          let x = block.x + FOOTPRINT_RADIUS;
          x + FOOTPRINT_RADIUS <= block.right + 1e-8 && tables.length < tablesNeeded;
          x += PITCH
        ) {
          const collision = accessible.some(
            (a) =>
              x + FOOTPRINT_RADIUS > a.x &&
              x - FOOTPRINT_RADIUS < a.x + a.w &&
              y + FOOTPRINT_RADIUS > a.y &&
              y - FOOTPRINT_RADIUS < a.y + a.h,
          );
          if (!collision) tables.push({ x: round2(x), y: round2(y), r: TABLE_DIAMETER / 2 });
        }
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
    aisle,
    accessible,
    accessibleRequested,
    capacity: tables.length * TABLE_SEATS + accessible.length,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
