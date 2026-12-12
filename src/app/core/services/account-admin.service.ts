import { inject, Injectable } from '@angular/core';
import {
  catchError,
  forkJoin,
  from,
  map,
  mergeMap,
  Observable,
  of,
  switchMap,
  throwError,
  toArray,
} from 'rxjs';
import { BusinessProfile, RequestKind, User } from '../models';
import { PHONE_PATTERN } from '../utils/account.utils';
import { AnyRequest, customerLink, FlowError, ownerIdOf, ownerLink } from '../utils/request.utils';
import {
  BaseApiService,
  BookingsApiService,
  OrdersApiService,
  RentalsApiService,
  UsersApiService,
} from './api';
import { NotificationService } from './notification.service';

/** ما يعدّله الأدمن في حساب: البيانات الشخصية والملف التجاري. البريد والدور لا يُعدّلان. */
export interface AccountEdit {
  fullName: string;
  phone: string;
  business?: Pick<BusinessProfile, 'name' | 'description' | 'city' | 'location' | 'website'>;
}

/**
 * اعتماد الحسابات وتعليقها وتعديل بياناتها (الأدمن). [ملحق §3.1]
 * عند التعليق تُلغى طلبات الحساب التي لم تُدفع (Pending و AwaitingPayment) بسبب واضح،
 * أما الطلبات المؤكدة فتبقى ويتابعها الأدمن.
 */
@Injectable({ providedIn: 'root' })
export class AccountAdminService {
  private readonly usersApi = inject(UsersApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly notifications = inject(NotificationService);

  /** الشركات والمزوّدون، الأحدث أولاً. */
  businesses(): Observable<User[]> {
    return forkJoin([
      this.usersApi.getAll({ role: 'Company' }),
      this.usersApi.getAll({ role: 'ServiceProvider' }),
      this.usersApi.getAll({ role: 'DeliveryCompany' }),
    ]).pipe(
      map(([a, b, c]) => [...a, ...b, ...c].sort((x, y) => y.createdAt.localeCompare(x.createdAt))),
    );
  }

  /**
   * تعديل بيانات حساب من الأدمن. يقرأ السجل من الخادم ثم يكتبه كاملاً، فلا تضيع حقول أخرى.
   * البريد مربوط بتسجيل الدخول فلا يُعدَّل هنا، والدور لا يتغير، وحسابات الأدمن محمية.
   */
  updateDetails(id: string, edit: AccountEdit): Observable<User> {
    const fullName = edit.fullName.trim();
    const phone = edit.phone.trim();
    if (!fullName || !PHONE_PATTERN.test(phone))
      return throwError(() => new FlowError('INVALID_ACCOUNT'));
    return this.usersApi.getById(id).pipe(
      switchMap((current) => {
        if (current.role === 'Admin') throw new FlowError('ADMIN_PROTECTED');
        let business = current.business;
        if (business && edit.business) {
          const b = edit.business;
          if (!b.name.trim()) throw new FlowError('INVALID_ACCOUNT');
          business = {
            ...business,
            name: b.name.trim(),
            description: b.description.trim(),
            city: b.city.trim(),
            location: b.location.trim(),
            website: b.website?.trim() || undefined,
          };
        }
        return this.usersApi.update({ ...current, fullName, phone, business });
      }),
    );
  }

  approve(user: User): Observable<User> {
    // rejectReason: undefined يحذف سبب رفض سابق (التحديث يرسل السجل كاملاً).
    return this.usersApi
      .patch(user.id, { status: 'Approved', rejectReason: undefined })
      .pipe(
        switchMap((u) => this.notifications.send(u.id, 'AccountApproved', '/').pipe(map(() => u))),
      );
  }

  suspend(user: User): Observable<User> {
    return this.usersApi.patch(user.id, { status: 'Suspended' }).pipe(
      switchMap((u) => this.cancelOpenRequestsOf(u).pipe(map(() => u))),
      switchMap((u) =>
        this.notifications.send(u.id, 'AccountSuspended', '/account/suspended').pipe(map(() => u)),
      ),
    );
  }

  /** رفض حساب ينتظر الاعتماد، مع السبب. يُرفض فقط إن بقي Pending عند الحفظ. */
  reject(user: User, reason: string): Observable<User> {
    return this.usersApi
      .patch(user.id, { status: 'Rejected', rejectReason: reason.trim() }, (current) => {
        if (current.status !== 'Pending') throw new FlowError('INVALID_TRANSITION');
      })
      .pipe(
        switchMap((u) =>
          this.notifications.send(u.id, 'AccountRejected', '/account/rejected').pipe(map(() => u)),
        ),
      );
  }

  reactivate(user: User): Observable<User> {
    return this.approve(user);
  }

  /** إلغاء طلبات الحساب غير المدفوعة. للمورّد: طلباته كمالك. للعميل: طلباته كعميل. */
  private cancelOpenRequestsOf(user: User): Observable<void> {
    const isCustomer = user.role === 'Customer';
    const reason = isCustomer ? 'customerSuspended' : 'ownerSuspended';
    const queries: { kind: RequestKind; api: BaseApiService<AnyRequest>; field: string }[] =
      isCustomer
        ? [
            { kind: 'order', api: this.as(this.ordersApi), field: 'customerId' },
            { kind: 'rental', api: this.as(this.rentalsApi), field: 'customerId' },
            { kind: 'booking', api: this.as(this.bookingsApi), field: 'customerId' },
          ]
        : user.role === 'Company'
          ? [
              { kind: 'order', api: this.as(this.ordersApi), field: 'companyId' },
              { kind: 'rental', api: this.as(this.rentalsApi), field: 'companyId' },
            ]
          : user.role === 'ServiceProvider'
            ? [{ kind: 'booking', api: this.as(this.bookingsApi), field: 'providerId' }]
            : [];
    // شركة التوصيل وعمالها بلا طلبات مباشرة: مهامها تُعالَج من DeliveryService.
    if (!queries.length) return of(undefined);

    return forkJoin(
      queries.map((q) =>
        q.api.getAll({ [q.field]: user.id }).pipe(map((list) => ({ ...q, list }))),
      ),
    ).pipe(
      map((groups) =>
        groups.flatMap((g) =>
          g.list
            .filter((r) => r.status === 'Pending' || r.status === 'AwaitingPayment')
            .map((r) => ({ kind: g.kind, api: g.api, r })),
        ),
      ),
      switchMap((targets) =>
        targets.length
          ? from(targets).pipe(
              mergeMap(
                ({ kind, api, r }) =>
                  api
                    .patch(r.id, { status: 'Cancelled', cancelReason: reason }, (current) => {
                      // القائمة قُرئت قبل قليل: لا نلغي طلباً دُفع أو تغيّر في هذه الأثناء.
                      if (current.status !== 'Pending' && current.status !== 'AwaitingPayment') {
                        throw new FlowError('INVALID_TRANSITION');
                      }
                    })
                    .pipe(
                      switchMap((updated) =>
                        // نُشعر الطرف الآخر فقط.
                        isCustomer
                          ? this.notifications.send(
                              ownerIdOf(kind, updated),
                              'RequestCancelled',
                              ownerLink(kind),
                              {
                                id: updated.id,
                              },
                            )
                          : this.notifications.send(
                              updated.customerId,
                              'RequestCancelled',
                              customerLink(kind),
                              {
                                id: updated.id,
                              },
                            ),
                      ),
                      catchError(() => of(null)),
                    ),
                2,
              ),
              toArray(),
            )
          : of([]),
      ),
      map(() => undefined),
    );
  }

  private as(api: unknown): BaseApiService<AnyRequest> {
    return api as BaseApiService<AnyRequest>;
  }
}
