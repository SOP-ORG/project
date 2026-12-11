import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { AppNotification } from '../models';
import { silentContext } from '../http/http-context';
import { nowIso } from '../utils/date.utils';
import { foldText } from '../utils/text.utils';
import { NotificationsApiService } from './api';

/** مصدر الإشارة: بحث الموقع، أو مساعد الدردشة، أو إعادة بناء مناسبة سابقة. */
export type SignalSource = 'search' | 'chat' | 'repeat';

export interface MarketSignal {
  query: string;
  /** البنود الناقصة إن عُرفت (من المساعد)، وإلا نص البحث نفسه. */
  items: string[];
  source: SignalSource;
  kind: 'missing' | 'shortage';
  quantity?: number;
  city?: string;
  at: string;
}

/** «مستخدم» وهمي تُحفظ عليه الإشارات في مورد الإشعارات، فلا تظهر لأحد كإشعار. */
export const MARKET_USER = 'market-signals';

/**
 * يسجّل الطلبات التي لم تجد نتيجة (بحث بلا نتائج، بند ناقص في الدردشة، بند لم يتوفر عند
 * إعادة مناسبة) ليحلّلها «فرص السوق» للمورّدين. لا يوجد مورد خاص في MockAPI، فتُحفظ
 * في مورد الإشعارات بنوع MarketSignal ومقروءة، على مستخدم وهمي لا يسجّل الدخول.
 */
@Injectable({ providedIn: 'root' })
export class MarketSignalsService {
  private readonly api = inject(NotificationsApiService);
  private readonly logged = new Set<string>();

  log(signal: Omit<MarketSignal, 'at'>): void {
    const query = signal.query.trim().slice(0, 160);
    const items = [...new Set(signal.items.map((i) => i.trim()).filter(Boolean))].slice(0, 8);
    if (foldText(query).length < 3 && !items.length) return;
    const key = `${signal.source}|${foldText(query)}|${items.map(foldText).join(',')}`;
    if (this.logged.has(key)) return;
    this.logged.add(key);
    const now = nowIso();
    const params: Record<string, string> = {
      query,
      items: items.join(' | '),
      source: signal.source,
      kind: signal.kind,
      ...(signal.quantity ? { quantity: String(signal.quantity) } : {}),
      ...(signal.city ? { city: signal.city } : {}),
    };
    // سجل واحد لكل طلب مختلف، وكل تكرار يُضاف لتواريخه: مورد الإشعارات محدود العدد في
    // MockAPI، فلا نُنشئ سجلاً جديداً عند كل بحث.
    const link = `signal:${key}`.slice(0, 180);
    const ctx = { context: silentContext() };
    this.api
      .getAll({ userId: MARKET_USER, link }, ctx)
      .pipe(
        catchError(() => of([] as AppNotification[])),
        switchMap((found) => {
          const existing = found.find((n) => n.link === link);
          if (!existing) {
            return this.api.create(
              {
                userId: MARKET_USER,
                type: 'MarketSignal',
                title: 'notifications.MarketSignal.title',
                body: 'notifications.MarketSignal.body',
                link,
                params: { ...params, dates: now },
                read: true,
                createdAt: now,
              },
              ctx,
            );
          }
          const old = existing.params ?? {};
          const dates = [...(old['dates'] ?? existing.createdAt).split(','), now].slice(-60);
          const quantity = Math.max(Number(old['quantity'] ?? 0), signal.quantity ?? 0);
          return this.api.update(
            {
              ...existing,
              params: {
                ...old,
                ...params,
                ...(quantity ? { quantity: String(quantity) } : {}),
                dates: dates.join(','),
              },
              createdAt: now,
            },
            ctx,
          );
        }),
        catchError(() => of(null)),
      )
      .subscribe();
  }

  /**
   * كل الإشارات: المسجّلة هنا، وبلاغات MissingDemand القديمة للأدمن (تُوحَّد لأنها
   * تُرسل نسخة لكل أدمن).
   */
  all(): Observable<MarketSignal[]> {
    const ctx = { context: silentContext() };
    return forkJoin({
      signals: this.api.getAll({ userId: MARKET_USER }, ctx).pipe(catchError(() => of([]))),
      legacy: this.api.getAll({ type: 'MissingDemand' }, ctx).pipe(catchError(() => of([]))),
    }).pipe(
      map(({ signals, legacy }) => {
        const own = signals.flatMap(fromSignal);
        // البلاغ الجديد يُسجَّل إشارةً ويُرسَل للأدمن معاً: لا نعدّه مرتين.
        const keys = new Set(own.map((x) => `${foldText(x.query)}|${x.at.slice(0, 16)}`));
        return [
          ...own,
          ...dedupeLegacy(legacy).filter((x) => !keys.has(`${foldText(x.query)}|${x.at.slice(0, 16)}`)),
        ];
      }),
    );
  }
}

/** سجل واحد قد يحمل عدة تكرارات (تاريخ لكل مرة): يُفرد إلى إشارة لكل تكرار. */
export function fromSignal(n: AppNotification): MarketSignal[] {
  const p = n.params ?? {};
  const base = {
    query: p['query'] ?? '',
    items: (p['items'] ?? '').split(' | ').filter(Boolean),
    source: (p['source'] as SignalSource) ?? 'search',
    kind: p['kind'] === 'shortage' ? ('shortage' as const) : ('missing' as const),
    ...(p['quantity'] ? { quantity: Number(p['quantity']) } : {}),
    ...(p['city'] ? { city: p['city'] } : {}),
  };
  const dates = (p['dates'] ?? n.createdAt).split(',').filter(Boolean);
  return dates.map((at) => ({ ...base, at }));
}

/** نسخة لكل أدمن من نفس البلاغ: تُعدّ مرة واحدة (نفس النص ونفس الدقيقة). */
function dedupeLegacy(list: AppNotification[]): MarketSignal[] {
  const seen = new Set<string>();
  const out: MarketSignal[] = [];
  for (const n of list) {
    const p = n.params ?? {};
    const key = `${p['query']}|${p['missing']}|${n.createdAt.slice(0, 16)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      query: p['query'] ?? '',
      items: (p['missing'] ?? '').split('، ').filter(Boolean),
      source: 'chat',
      kind: p['result'] === 'shortage' ? 'shortage' : 'missing',
      ...(p['quantity'] ? { quantity: Number(p['quantity']) } : {}),
      at: n.createdAt,
    });
  }
  return out;
}
