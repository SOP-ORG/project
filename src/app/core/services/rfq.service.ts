import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap, throwError } from 'rxjs';
import { silentContext } from '../http/http-context';
import { AnyRequest, FlowError } from '../utils/request.utils';
import { Package, PackageItem, Quote, RequestKind, Rfq, User } from '../models';
import { nowIso, todayLocal } from '../utils/date.utils';
import { roundMoney } from '../utils/money.utils';
import { RfqsApiService, UsersApiService } from './api';
import { NotificationService } from './notification.service';
import { newBundleId, PackageRequestInput, PackageService, packageKind } from './package.service';
import { RequestFlowService } from './request-flow.service';

// =====================================================================
// طلبات عروض الأسعار: العميل ينشئ الطلب، المورّدون يقدّمون عرضاً واحداً لكل منهم،
// العميل يقبل عرضاً، والمورّد الفائز يحوّله إلى طلبات عادية. [الدليل: RfqService + ملحق §10]
// =====================================================================

export type RfqInput = Pick<Rfq, 'title' | 'description' | 'eventDate' | 'deadline'> & {
  budget?: number;
  eventId?: string;
};

export interface QuoteInput {
  price: number;
  details: string;
  validUntil: string;
}

/** ما يحدده المورّد الفائز في نموذج «تحويل إلى طلب». */
export interface RfqConversion {
  /** الشركة تختار بيعاً أو تأجيراً، والمزوّد دائماً خدمات. */
  offerType?: 'sale' | 'rent';
  items: PackageItem[];
  input: PackageRequestInput;
  /** مهلة الدفع بالساعات، كما في نافذة الموافقة. */
  deadlineHours: number;
}

/** الإغلاق الكسول: Open بعد يوم deadline يُعامل Closed. [ملحق §10] */
export function effectiveRfqStatus(
  rfq: Pick<Rfq, 'status' | 'deadline'>,
  today = todayLocal(),
): Rfq['status'] {
  return rfq.status === 'Open' && today > rfq.deadline ? 'Closed' : rfq.status;
}

export function isQuoteValid(q: Pick<Quote, 'validUntil'>, today = todayLocal()): boolean {
  return q.validUntil >= today;
}

/** عزل المحادثة: كل مورّد في محادثة منفصلة مع العميل. [ملحق §10] */
export function rfqThreadId(rfqId: string, businessId: string): string {
  return `${rfqId}_${businessId}`;
}

export function rfqBusinessLink(role: User['role'] | undefined): string {
  return role === 'ServiceProvider' ? '/provider/rfqs' : '/company/rfqs';
}

export function isBusiness(user: Pick<User, 'role'> | null): boolean {
  return user?.role === 'Company' || user?.role === 'ServiceProvider';
}

export function validateRfqInput(input: RfqInput, today = todayLocal()): void {
  const budget = input.budget;
  if (
    !input.title.trim() ||
    !input.deadline ||
    !input.eventDate ||
    input.deadline < today ||
    input.deadline > input.eventDate ||
    (budget !== undefined && (!Number.isFinite(budget) || budget < 0))
  ) {
    throw new FlowError('INVALID_RFQ');
  }
}

/** يضيف عرض المورّد أو يعدّله. يرجع القائمة الجديدة وهل هو عرض جديد. */
export function upsertQuote(
  rfq: Rfq,
  business: Pick<User, 'id' | 'fullName' | 'business'>,
  input: QuoteInput,
  newId: string,
  today = todayLocal(),
): { quotes: Quote[]; isNew: boolean } {
  if (effectiveRfqStatus(rfq, today) !== 'Open') throw new FlowError('RFQ_CLOSED');
  const price = roundMoney(Number(input.price));
  if (
    !Number.isFinite(price) ||
    price <= 0 ||
    !input.details.trim() ||
    !input.validUntil ||
    input.validUntil < today
  ) {
    throw new FlowError('INVALID_QUOTE');
  }
  const fields = {
    businessName: business.business?.name || business.fullName,
    price,
    details: input.details.trim(),
    validUntil: input.validUntil,
  };
  const existing = rfq.quotes.find((q) => q.businessId === business.id);
  if (existing) {
    return {
      quotes: rfq.quotes.map((q) => (q === existing ? { ...q, ...fields } : q)),
      isNew: false,
    };
  }
  const quote: Quote = {
    id: newId,
    businessId: business.id,
    ...fields,
    status: 'Submitted',
    createdAt: nowIso(),
  };
  return { quotes: [...rfq.quotes, quote], isNew: true };
}

/** القبول: Open أو Closed، والعرض صالح. المقبول Accepted والبقية Rejected. [ملحق §10] */
export function awardQuote(rfq: Rfq, quoteId: string, today = todayLocal()): Quote[] {
  const status = effectiveRfqStatus(rfq, today);
  if (status === 'Awarded') throw new FlowError('INVALID_TRANSITION');
  const quote = rfq.quotes.find((q) => q.id === quoteId);
  if (!quote || quote.status !== 'Submitted') throw new FlowError('INVALID_TRANSITION');
  if (!isQuoteValid(quote, today)) throw new FlowError('QUOTE_EXPIRED');
  return rfq.quotes.map((q) => ({ ...q, status: q.id === quoteId ? 'Accepted' : 'Rejected' }));
}

/**
 * اعتذار الفائز قبل التحويل: عرضه Rejected، والعروض الأخرى تعود Submitted ليقبل العميل غيرها،
 * والـ RFQ يعود Closed. [ملحق §10]
 */
export function withdrawAward(rfq: Rfq, businessId: string): Quote[] {
  const won = rfq.quotes.find((q) => q.status === 'Accepted');
  if (rfq.status !== 'Awarded' || !won || won.businessId !== businessId)
    throw new FlowError('NOT_ALLOWED');
  if (won.linkedId) throw new FlowError('ALREADY_CONVERTED');
  return rfq.quotes.map((q) => ({ ...q, status: q.id === won.id ? 'Rejected' : 'Submitted' }));
}

/** العرض الفائز الذي يحق لهذا المورّد تحويله. */
export function convertibleQuote(rfq: Rfq, businessId: string): Quote {
  const won = rfq.quotes.find((q) => q.status === 'Accepted');
  if (rfq.status !== 'Awarded' || !won || won.businessId !== businessId)
    throw new FlowError('NOT_ALLOWED');
  if (won.linkedId) throw new FlowError('ALREADY_CONVERTED');
  return won;
}

@Injectable({ providedIn: 'root' })
export class RfqService {
  private readonly api = inject(RfqsApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly notifications = inject(NotificationService);
  private readonly packages = inject(PackageService);
  private readonly flow = inject(RequestFlowService);

  // ---------- القراءة ----------

  mine(customerId: string): Observable<Rfq[]> {
    return this.api.getAll({ customerId }).pipe(
      switchMap((list) => this.closeDue(list)),
      map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
    );
  }

  /** للمورّد: المفتوحة، وكل ما قدّم فيه عرضاً (لمتابعة النتيجة والتحويل). */
  forBusiness(user: User): Observable<Rfq[]> {
    return this.api.getAll().pipe(
      switchMap((list) => this.closeDue(list)),
      map((list) =>
        list
          .filter((r) => r.status === 'Open' || r.quotes.some((q) => q.businessId === user.id))
          .sort((a, b) => a.deadline.localeCompare(b.deadline)),
      ),
    );
  }

  getById(id: string): Observable<Rfq> {
    return this.api.getById(id, { context: silentContext() }).pipe(
      switchMap((rfq) => this.closeDue([rfq])),
      map(([rfq]) => rfq),
    );
  }

  /** يكتب Closed لما تجاوز موعده. فشل الكتابة لا يهم: الحالة تُحسب في كل قراءة. */
  private closeDue(list: Rfq[]): Observable<Rfq[]> {
    const due = list.filter((r) => r.status === 'Open' && effectiveRfqStatus(r) === 'Closed');
    if (!due.length) return of(list);
    return forkJoin(
      due.map((r) =>
        this.api
          .patch(
            r.id,
            { status: 'Closed' },
            (current) => {
              if (effectiveRfqStatus(current) !== 'Closed' || current.status !== 'Open') {
                throw new FlowError('INVALID_TRANSITION');
              }
            },
            { context: silentContext() },
          )
          .pipe(catchError(() => of(null))),
      ),
    ).pipe(map(() => list.map((r) => ({ ...r, status: effectiveRfqStatus(r) }))));
  }

  // ---------- العميل ----------

  create(customerId: string, input: RfqInput): Observable<Rfq> {
    try {
      validateRfqInput(input);
    } catch (err) {
      return throwError(() => err);
    }
    return this.api.create({
      customerId,
      title: input.title.trim(),
      description: input.description.trim(),
      eventDate: input.eventDate,
      deadline: input.deadline,
      ...(input.budget !== undefined ? { budget: roundMoney(input.budget) } : {}),
      ...(input.eventId ? { eventId: input.eventId } : {}),
      status: 'Open',
      quotes: [],
      createdAt: nowIso(),
    });
  }

  accept(rfqId: string, customer: User, quoteId: string): Observable<Rfq> {
    const changes: Partial<Rfq> = {};
    // من كان ينتظر النتيجة فقط يُشعَر (لا من اعتذر أو رُفض سابقاً).
    let waiting = new Set<string>();
    return this.api
      .patch(rfqId, changes, (current) => {
        if (current.customerId !== customer.id) throw new FlowError('NOT_ALLOWED');
        waiting = new Set(current.quotes.filter((q) => q.status === 'Submitted').map((q) => q.id));
        Object.assign(changes, {
          quotes: awardQuote(current, quoteId),
          status: 'Awarded' as const,
        });
      })
      .pipe(
        switchMap((rfq) => {
          const sends = rfq.quotes
            .filter((q) => waiting.has(q.id))
            .map((q) =>
              this.notifyBusiness(
                q.businessId,
                q.status === 'Accepted' ? 'QuoteAccepted' : 'QuoteRejected',
                rfq,
              ),
            );
          return (sends.length ? forkJoin(sends) : of([])).pipe(map(() => rfq));
        }),
      );
  }

  // ---------- المورّد ----------

  submitQuote(rfqId: string, user: User, input: QuoteInput): Observable<Rfq> {
    if (!isBusiness(user)) return throwError(() => new FlowError('NOT_ALLOWED'));
    if (user.status !== 'Approved') return throwError(() => new FlowError('NOT_APPROVED'));
    let isNew = false;
    const changes: Partial<Rfq> = {};
    return this.api
      .patch(rfqId, changes, (current) => {
        const result = upsertQuote(current, user, input, `Q-${Date.now().toString(36)}${user.id}`);
        isNew = result.isNew;
        changes.quotes = result.quotes;
      })
      .pipe(
        switchMap((rfq) =>
          isNew
            ? this.notifications
                .send(rfq.customerId, 'NewQuote', `/me/rfqs/${rfq.id}`, {
                  id: rfq.id,
                  title: rfq.title,
                  business: user.business?.name || user.fullName,
                })
                .pipe(
                  catchError(() => of(null)),
                  map(() => rfq),
                )
            : of(rfq),
        ),
      );
  }

  /** الفائز يعتذر قبل التحويل، فيعود الـ RFQ إلى Closed. [ملحق §10] */
  withdraw(rfqId: string, user: User): Observable<Rfq> {
    const changes: Partial<Rfq> = {};
    return this.api
      .patch(rfqId, changes, (current) => {
        Object.assign(changes, {
          quotes: withdrawAward(current, user.id),
          status: 'Closed' as const,
        });
      })
      .pipe(
        switchMap((rfq) =>
          this.notifications
            .send(rfq.customerId, 'QuoteRejected', `/me/rfqs/${rfq.id}`, {
              id: rfq.id,
              title: rfq.title,
              business: user.business?.name || user.fullName,
              result: 'withdrawn',
            })
            .pipe(
              catchError(() => of(null)),
              map(() => rfq),
            ),
        ),
      );
  }

  /**
   * التحويل: ينشئ الطلبات بالسعر المتفق عليه، ثم يمرّرها بالموافقة نفسها (فحص التوفّر،
   * مهلة الدفع، العقد، وإشعار RequestApproved) فتصل إلى AwaitingPayment. [ملحق §10]
   * إن فشل فحص التوفّر تُلغى الطلبات المنشأة ويبقى العرض قابلاً للتحويل.
   */
  convert(
    rfqId: string,
    user: User,
    spec: RfqConversion,
  ): Observable<{ kind: RequestKind; ids: string[] }> {
    if (!isBusiness(user)) return throwError(() => new FlowError('NOT_ALLOWED'));
    if (
      !spec.items.length ||
      spec.items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1)
    ) {
      return throwError(() => new FlowError('INVALID_PACKAGE'));
    }
    return this.api.getById(rfqId).pipe(
      switchMap((rfq) => {
        const quote = convertibleQuote(rfq, user.id);
        const pkg = this.virtualPackage(rfq, quote, user, spec);
        const kind = packageKind(pkg);
        // البيع طلب واحد دائماً. التأجير والخدمات: طلب لكل بند، فكتلة إن تعددت. [ملحق §10]
        const bundleId = kind !== 'order' && spec.items.length > 1 ? newBundleId() : undefined;
        const links = { rfqId: rfq.id, quoteId: quote.id, ...(bundleId ? { bundleId } : {}) };
        return this.packages
          .createBundle(pkg, rfq.customerId, spec.input, { links, exact: true })
          .pipe(
            switchMap((created) =>
              this.flow.approve(kind, created[0].id, spec.deadlineHours).pipe(
                catchError((err: unknown) =>
                  this.packages
                    .rollback(kind, created)
                    .pipe(switchMap(() => throwError(() => err))),
                ),
                map(() => created),
              ),
            ),
            switchMap((created) => this.markConverted(rfq.id, quote.id, kind, created)),
          );
      }),
    );
  }

  private markConverted(
    rfqId: string,
    quoteId: string,
    kind: RequestKind,
    created: AnyRequest[],
  ): Observable<{ kind: RequestKind; ids: string[] }> {
    const result = { kind, ids: created.map((r) => r.id) };
    const changes: Partial<Rfq> = {};
    return this.api
      .patch(rfqId, changes, (current) => {
        changes.quotes = current.quotes.map((q) =>
          q.id === quoteId ? { ...q, linkedType: kind, linkedId: created[0].id } : q,
        );
      })
      .pipe(
        // الطلبات أُنشئت فعلاً؛ فشل وسم العرض لا يلغيها.
        catchError(() => of(null)),
        map(() => result),
      );
  }

  /** "باقة" مؤقتة غير محفوظة، حتى يُعاد استخدام إنشاء الكتلة نفسه. */
  private virtualPackage(rfq: Rfq, quote: Quote, user: User, spec: RfqConversion): Package {
    const ownerRole = user.role === 'ServiceProvider' ? 'ServiceProvider' : 'Company';
    const wanted = ownerRole === 'Company' ? 'product' : 'service';
    if (
      spec.items.some((i) => i.itemType !== wanted) ||
      (ownerRole === 'Company' && !spec.offerType)
    ) {
      throw new FlowError('INVALID_PACKAGE');
    }
    return {
      id: '',
      ownerId: user.id,
      ownerRole,
      ...(ownerRole === 'Company' ? { offerType: spec.offerType } : {}),
      name: rfq.title,
      description: '',
      images: [],
      eventType: 'Other',
      // الضيوف لا يحدّهم عدد حضور باقة هنا؛ سعة الخدمة تُفحص في الحجز نفسه.
      attendees: Number.MAX_SAFE_INTEGER,
      items: spec.items,
      price: quote.price,
      active: true,
      createdAt: nowIso(),
    };
  }

  private notifyBusiness(
    businessId: string,
    type: 'QuoteAccepted' | 'QuoteRejected',
    rfq: Rfq,
  ): Observable<unknown> {
    return this.usersApi.getById(businessId, { context: silentContext() }).pipe(
      catchError(() => of(null)),
      switchMap((u) =>
        this.notifications.send(businessId, type, `${rfqBusinessLink(u?.role)}?rfq=${rfq.id}`, {
          id: rfq.id,
          title: rfq.title,
        }),
      ),
      catchError(() => of(null)),
    );
  }
}
