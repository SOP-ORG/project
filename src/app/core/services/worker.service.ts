import { inject, Injectable } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, deleteUser, getAuth, signOut } from 'firebase/auth';
import { catchError, from, map, Observable, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { User } from '../models';
import { nowIso } from '../utils/date.utils';
import { isDeliveryActive } from '../utils/delivery.utils';
import { FlowError } from '../utils/request.utils';
import { DeliveriesApiService, UsersApiService } from './api';

export interface WorkerInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  nationalId: string;
  vehicleType: string;
  plateNumber?: string;
}

export type WorkerDetails = Omit<WorkerInput, 'email' | 'password'>;

/** حساب دخول أُنشئ للتو، مع طريقة التراجع عنه إن فشل حفظ سجل العامل. */
export interface WorkerLogin {
  uid: string;
  /** يخرج من الجلسة الثانوية بعد نجاح الحفظ. */
  finish: () => Promise<void>;
  /** يحذف الحساب ثم يخرج، عند فشل حفظ سجل العامل. */
  rollback: () => Promise<void>;
}

/** اسم تطبيق Firebase الثانوي: إنشاء حساب العامل لا يُخرج الشركة من حسابها. */
const SECONDARY_APP = 'worker-accounts';

/**
 * عمال التوصيل. الشركة تنشئ لكل عامل حساب دخول (إيميل وكلمة مرور) ويُربط بها.
 * العامل لا يحتاج اعتماد الأدمن: الشركة مسؤولة عنه. إيقافه يمنعه من الدخول.
 */
@Injectable({ providedIn: 'root' })
export class WorkerService {
  private readonly usersApi = inject(UsersApiService);
  private readonly deliveriesApi = inject(DeliveriesApiService);

  forCompany(companyId: string): Observable<User[]> {
    return this.usersApi
      .getAll({ role: 'DeliveryWorker' })
      .pipe(
        map((list) =>
          list
            .filter((u) => u.worker?.deliveryCompanyId === companyId)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        ),
      );
  }

  create(company: User, input: WorkerInput): Observable<User> {
    return from(this.createLogin(input.email.trim(), input.password)).pipe(
      switchMap((login) =>
        this.usersApi
          .create({
            firebaseUid: login.uid,
            email: input.email.trim(),
            // الدخول بالوجه خاص بالعملاء والشركات. لا نخزّن كلمة مرور العامل.
            password: '',
            fullName: input.fullName.trim(),
            phone: input.phone.trim(),
            role: 'DeliveryWorker',
            status: 'Approved',
            addresses: [],
            wishlist: [],
            worker: {
              deliveryCompanyId: company.id,
              nationalId: input.nationalId.trim(),
              vehicleType: input.vehicleType.trim(),
              plateNumber: input.plateNumber?.trim() || undefined,
              active: true,
            },
            createdAt: nowIso(),
          })
          .pipe(
            switchMap((user) =>
              from(login.finish()).pipe(
                catchError(() => of(undefined)),
                map(() => user),
              ),
            ),
            // بدون سجل users يبقى حساب Firebase يتيماً والبريد محجوزاً: نحذفه ثم نعيد الخطأ.
            catchError((err: unknown) =>
              from(login.rollback()).pipe(
                catchError(() => of(undefined)),
                switchMap(() => throwError(() => err)),
              ),
            ),
          ),
      ),
    );
  }

  update(worker: User, details: WorkerDetails): Observable<User> {
    return this.usersApi.patch(worker.id, {
      fullName: details.fullName.trim(),
      phone: details.phone.trim(),
      worker: {
        ...worker.worker!,
        nationalId: details.nationalId.trim(),
        vehicleType: details.vehicleType.trim(),
        plateNumber: details.plateNumber?.trim() || undefined,
      },
    });
  }

  /** إيقاف عامل لديه مهام جارية مرفوض: تُعاد له أو لغيره أولاً. */
  setActive(worker: User, active: boolean): Observable<User> {
    const guard$ = active
      ? of(undefined)
      : this.deliveriesApi.getAll({ workerId: worker.id }).pipe(
          map((jobs) => {
            if (jobs.some(isDeliveryActive)) throw new FlowError('INVALID_WORKER');
          }),
        );
    return guard$.pipe(
      switchMap(() =>
        this.usersApi.patch(worker.id, {
          status: active ? 'Approved' : 'Suspended',
          worker: { ...worker.worker!, active },
        }),
      ),
    );
  }

  /**
   * ينشئ حساب Firebase على تطبيق ثانوي (حتى لا تتغير جلسة الشركة الحالية)، ثم يخرج منه.
   * محمية لتُستبدل في الاختبارات.
   */
  protected async createLogin(email: string, password: string): Promise<WorkerLogin> {
    const app = getApps().some((a) => a.name === SECONDARY_APP)
      ? getApp(SECONDARY_APP)
      : initializeApp(environment.firebase, SECONDARY_APP);
    const auth = getAuth(app);
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    return {
      uid: cred.user.uid,
      finish: () => signOut(auth),
      // الحذف يحتاج جلسة الحساب نفسه، فيسبق الخروج.
      rollback: async () => {
        await deleteUser(cred.user);
        await signOut(auth).catch(() => undefined);
      },
    };
  }
}
