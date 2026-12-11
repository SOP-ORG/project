import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { catchError, from, map, Observable, of, switchMap, tap, throwError } from 'rxjs';
import { User } from '../models';
import { silentContext } from '../http/http-context';
import { nowIso } from '../utils/date.utils';
import { UsersApiService } from './api';
import { AuthService } from './auth.service';
import { CartItem, CartService, NewCartItem } from './cart.service';
import { NotificationService } from './notification.service';

/** سلة يشاركها العميل برابط وكود: من معه الرابط والكود يختار المنتجات، والعميل يدفع. */
export interface SharedCart {
  /** SHA-256 للكود مع معرّف العميل: الكود نفسه لا يُخزَّن. */
  codeHash: string;
  active: boolean;
  /** ما اختاره الشخص الآخر وأرسله، بانتظار أن يضيفه العميل لسلته. */
  items: CartItem[];
  pickedBy?: string;
  updatedAt: string;
}

/** حالة من يتسوق لسلة غيره (في هذا التبويب فقط). */
interface GuestSession {
  ownerId: string;
  ownerName: string;
  codeHash: string;
  /** سلة الزائر الأصلية، تُعاد عند الخروج. */
  backup: CartItem[];
}

export class SharedCartError extends Error {
  constructor(readonly code: 'notFound' | 'inactive' | 'wrongCode' | 'failed') {
    super(code);
  }
}

const SESSION_KEY = 'shared-cart-session';

export async function hashCode(ownerId: string, code: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${ownerId}:${code.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** كود من 6 أرقام. */
export function newCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, '0');
}

export function firstName(name: string | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

function toNew(i: CartItem): NewCartItem {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { key, ...rest } = i;
  return rest as NewCartItem;
}

/**
 * مشاركة السلة: العميل ينشئ رابطاً وكوداً، والشخص الآخر (مثلاً الزوجة) يفتح الرابط ويكتب
 * الكود، فيتسوق بسلة منفصلة ثم يرسل اختياراته، ويصل للعميل إشعار ليضيفها لسلته ويدفع.
 * تُحفظ على سجل العميل في users (حقل sharedCart).
 */
@Injectable({ providedIn: 'root' })
export class SharedCartService {
  private readonly usersApi = inject(UsersApiService);
  private readonly auth = inject(AuthService);
  private readonly cart = inject(CartService);
  private readonly notifications = inject(NotificationService);

  private readonly session = signal<GuestSession | null>(readSession());
  /** هذا التبويب يتسوق لسلة شخص آخر. */
  readonly guest = computed(() => this.session());
  /** سلة العميل المشتركة (بعد loadMine). */
  readonly mine = signal<SharedCart | null>(null);
  private syncTimer?: ReturnType<typeof setTimeout>;
  private lastSynced = '';

  constructor() {
    // من يتسوق للسلة المشتركة: كل تغيير يُحفظ عند صاحبها خلال ثوانٍ، فيراه حتى قبل «أرسل».
    effect(() => {
      const items = this.cart.items();
      const s = this.session();
      if (!s) return;
      untracked(() => this.scheduleSync(items));
    });
  }

  private scheduleSync(items: CartItem[]): void {
    const snapshot = JSON.stringify(items);
    if (snapshot === this.lastSynced) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      const s = this.session();
      if (!s) return;
      this.updateOwner(s.ownerId, (c) => {
        if (!c?.active || c.codeHash !== s.codeHash) throw new SharedCartError('inactive');
        return { ...c, items, updatedAt: nowIso() };
      }).subscribe({ next: () => (this.lastSynced = snapshot), error: () => undefined });
    }, 1500);
  }

  linkFor(ownerId: string): string {
    return `${location.origin}/shared-cart/${ownerId}`;
  }

  // ===== صاحب السلة =====

  loadMine(): Observable<SharedCart | null> {
    const me = this.auth.currentUser();
    if (!me) return of(null);
    return this.usersApi.getById(me.id, { context: silentContext() }).pipe(
      map((u) => (u as User & { sharedCart?: SharedCart }).sharedCart ?? null),
      catchError(() => of(null)),
      tap((c) => this.mine.set(c)),
    );
  }

  /** ينشئ كوداً جديداً (يبطل القديم) ويفعّل المشاركة. يعيد الرابط والكود لعرضهما مرة واحدة. */
  share(): Observable<{ link: string; code: string }> {
    const me = this.auth.currentUser();
    if (!me) return throwError(() => new SharedCartError('failed'));
    const code = newCode();
    return from(hashCode(me.id, code)).pipe(
      switchMap((codeHash) =>
        this.updateOwner(me.id, (current) => ({
          codeHash,
          active: true,
          items: current?.items ?? [],
          pickedBy: current?.pickedBy,
          updatedAt: nowIso(),
        })),
      ),
      map(() => ({ link: this.linkFor(me.id), code })),
    );
  }

  stop(): Observable<unknown> {
    const me = this.auth.currentUser();
    if (!me) return of(null);
    return this.updateOwner(me.id, (c) => (c ? { ...c, active: false } : null));
  }

  /** يضيف ما اختاره الشخص الآخر إلى سلة العميل، ويفرّغ الاختيارات المرسلة. */
  importPicked(): Observable<number> {
    const me = this.auth.currentUser();
    const picked = this.mine()?.items ?? [];
    if (!me || !picked.length) return of(0);
    // الاختيارات تُحفظ أولاً بأول، فقد تصل نفس البنود مرة ثانية بعد تعديل: نحدّث الكمية بدل جمعها.
    for (const i of picked) {
      const existing = this.cart.items().find((x) => x.key === i.key);
      if (existing) this.cart.setQuantity(i.key, Math.max(existing.quantity, i.quantity), false);
      else this.cart.add(toNew(i));
    }
    return this.updateOwner(me.id, (c) => (c ? { ...c, items: [], updatedAt: nowIso() } : null)).pipe(
      map(() => picked.length),
    );
  }

  // ===== من فتح الرابط =====

  /** معلومات عامة قبل الكود: الاسم الأول فقط، وهل المشاركة فعّالة. */
  preview(ownerId: string): Observable<{ name: string; active: boolean }> {
    return this.usersApi.getById(ownerId, { context: silentContext() }).pipe(
      map((u) => ({
        name: firstName(u.fullName),
        active: !!(u as User & { sharedCart?: SharedCart }).sharedCart?.active,
      })),
      catchError(() => throwError(() => new SharedCartError('notFound'))),
    );
  }

  /** يتحقق من الكود ويبدأ التسوق للسلة المشتركة: سلة الزائر تُحفظ جانباً وتُعاد عند الخروج. */
  enter(ownerId: string, code: string): Observable<void> {
    return this.usersApi.getById(ownerId, { context: silentContext() }).pipe(
      catchError(() => throwError(() => new SharedCartError('notFound'))),
      switchMap((u) =>
        from(hashCode(ownerId, code)).pipe(
          map((h) => {
            const sc = (u as User & { sharedCart?: SharedCart }).sharedCart;
            if (!sc?.active) throw new SharedCartError('inactive');
            if (sc.codeHash !== h) throw new SharedCartError('wrongCode');
            const backup = this.cart.items();
            this.cart.clear();
            sc.items.forEach((i) => this.cart.add(toNew(i)));
            this.lastSynced = JSON.stringify(this.cart.items());
            this.setSession({
              ownerId,
              ownerName: firstName(u.fullName),
              codeHash: h,
              backup,
            });
          }),
        ),
      ),
    );
  }

  /** يرسل السلة الحالية لصاحبها ويشعره، ثم يعيد سلة الزائر الأصلية. */
  send(pickedBy: string): Observable<number> {
    const s = this.session();
    if (!s) return throwError(() => new SharedCartError('failed'));
    const items = this.cart.items();
    clearTimeout(this.syncTimer);
    return this.updateOwner(s.ownerId, (c) => {
      if (!c?.active) throw new SharedCartError('inactive');
      if (c.codeHash !== s.codeHash) throw new SharedCartError('wrongCode');
      return { ...c, items, pickedBy: pickedBy.trim() || undefined, updatedAt: nowIso() };
    }).pipe(
      switchMap(() =>
        this.notifications
          .send(s.ownerId, 'SharedCartUpdated', '/cart', {
            name: pickedBy.trim() || '—',
            n: String(items.length),
          })
          .pipe(catchError(() => of(null))),
      ),
      map(() => {
        this.exit();
        return items.length;
      }),
    );
  }

  exit(): void {
    const s = this.session();
    if (!s) return;
    clearTimeout(this.syncTimer);
    // نُنهي الجلسة أولاً حتى لا تُحفظ سلة الزائر الأصلية عند صاحب السلة.
    this.setSession(null);
    this.cart.clear();
    s.backup.forEach((i) => this.cart.add(toNew(i)));
  }

  private setSession(s: GuestSession | null): void {
    this.session.set(s);
    if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else sessionStorage.removeItem(SESSION_KEY);
  }

  /** قراءة سجل العميل ثم كتابته بعد تعديل sharedCart فقط. */
  private updateOwner(
    ownerId: string,
    fn: (current: SharedCart | null) => SharedCart | null,
  ): Observable<SharedCart | null> {
    return this.usersApi.getById(ownerId, { context: silentContext() }).pipe(
      switchMap((u) => {
        const current = (u as User & { sharedCart?: SharedCart }).sharedCart ?? null;
        const next = fn(current);
        return this.usersApi
          .update({ ...u, sharedCart: next } as User, { context: silentContext() })
          .pipe(map(() => next));
      }),
      tap((next) => {
        if (ownerId === this.auth.currentUser()?.id) this.mine.set(next);
      }),
      catchError((err) =>
        throwError(() => (err instanceof SharedCartError ? err : new SharedCartError('failed'))),
      ),
    );
  }
}

function readSession(): GuestSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as GuestSession) : null;
  } catch {
    return null;
  }
}
