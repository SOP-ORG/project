import {
  computed,
  EnvironmentInjector,
  inject,
  Injectable,
  runInInjectionContext,
  signal,
} from '@angular/core';
import {
  Auth,
  authState,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from '@angular/fire/auth';
import { Router } from '@angular/router';
import {
  catchError,
  defer,
  from,
  map,
  Observable,
  of,
  ReplaySubject,
  switchMap,
  take,
  tap,
  throwError,
} from 'rxjs';
import { BusinessProfile, Role, User } from '../models';
import { nowIso } from '../utils/date.utils';
import { UsersApiService } from './api';
import { FaceAuthService, FaceError } from './face-auth.service';
import { NotificationService } from './notification.service';

/** الصفحة الرئيسية لكل دور بعد الدخول. */
export function homeRouteFor(role: Role | null | undefined): string {
  switch (role) {
    case 'Company':
      return '/company';
    case 'ServiceProvider':
      return '/provider';
    case 'DeliveryCompany':
      return '/delivery';
    case 'DeliveryWorker':
      return '/worker';
    case 'Admin':
      return '/admin';
    default:
      return '/';
  }
}

export interface RegisterInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: Exclude<Role, 'Admin' | 'DeliveryWorker'>;
  business?: BusinessProfile;
  /** من FaceAuthService.enroll (اختياري: يمكن التسجيل بدون وجه والدخول بالإيميل). */
  faceToken?: string;
}

/**
 * الدخول والخروج والتسجيل عبر Firebase، وسجل User الحالي من MockAPI.
 * الدخول بالوجه: Face++ يتعرّف على الوجه، ثم ندخل Firebase ببيانات صاحبه. [الدليل: الدخول بالوجه]
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly injector = inject(EnvironmentInjector);
  private readonly auth = inject(Auth);
  private readonly usersApi = inject(UsersApiService);
  private readonly router = inject(Router);
  private readonly face = inject(FaceAuthService);
  private readonly notifications = inject(NotificationService);

  private readonly _currentUser = signal<User | null>(null);
  readonly currentUser = this._currentUser.asReadonly();
  readonly isLoggedIn = computed(() => this._currentUser() !== null);
  readonly role = computed(() => this._currentUser()?.role ?? null);

  /** آخر حالة: Firebase جاهز وسجل المستخدم جُلب (أو null). */
  private readonly state$: Observable<User | null> = authState(this.auth).pipe(
    switchMap((fbUser) =>
      fbUser
        ? this.fetchUser(fbUser.uid).pipe(
            // أثناء التسجيل قد يصل هذا الجلب قبل إنشاء سجل users، فلا نمسح المستخدم الذي ضبطه register.
            map(
              (user) =>
                user ??
                (this._currentUser()?.firebaseUid === fbUser.uid ? this._currentUser() : null),
            ),
          )
        : of(null),
    ),
    tap((user) => this.setUser(user)),
  );

  /** آخر مستخدم معروف من أي مصدر (Firebase، الدخول، التسجيل، التحديث). */
  private readonly latest$ = new ReplaySubject<User | null>(1);

  /**
   * يصدر مرة واحدة بعد أن يجهز Firebase ويُجلب سجل المستخدم، ثم يعطي دائماً آخر قيمة.
   * الـ Guards تنتظره، وإلا يُطرد المستخدم عند تحديث الصفحة.
   * لا نعيد آخر قيمة من state$ وحده: بعد التسجيل يصدر state$ قيمة null (قبل إنشاء سجل users)
   * فكان المستخدم الجديد يُحوَّل لصفحة الدخول.
   */
  readonly userReady$: Observable<User | null> = this.latest$.pipe(take(1));

  constructor() {
    this.state$.subscribe();
  }

  /** دخول بالإيميل وكلمة المرور (الاحتياطي، ويستخدمه الدخول بالوجه أيضاً). */
  signIn(email: string, password: string): Observable<User | null> {
    return from(signInWithEmailAndPassword(this.auth, email, password)).pipe(
      switchMap((cred) => this.fetchUser(cred.user.uid)),
      switchMap((user) => this.syncPassword(user, password)),
      tap((user) => this.setUser(user)),
    );
  }

  /**
   * الدخول بالوجه يستخدم كلمة المرور المحفوظة في MockAPI. بعد استعادتها بالإيميل تبقى القديمة،
   * فنحدّثها عند أول دخول ناجح بالكلمة الجديدة. فشل التحديث لا يمنع الدخول.
   */
  private syncPassword(user: User | null, password: string): Observable<User | null> {
    if (!user?.password || user.password === password) return of(user);
    return this.usersApi.patch(user.id, { password }).pipe(catchError(() => of(user)));
  }

  /**
   * تغيير كلمة المرور في Firebase وMockAPI معاً. إن فشل حفظ MockAPI تُعاد القديمة في Firebase
   * حتى لا يتعطل الدخول بالوجه.
   */
  changePassword(current: string, next: string): Observable<void> {
    const identity = this.auth.currentUser;
    const user = this.currentUser();
    if (!user || !identity?.email || identity.uid !== user.firebaseUid)
      return throwError(() => ({ code: 'auth/user-mismatch' }));
    const inContext = <T>(run: () => Promise<T>) =>
      defer(() => runInInjectionContext(this.injector, run));

    return inContext(() =>
      reauthenticateWithCredential(
        identity,
        EmailAuthProvider.credential(identity.email!, current),
      ),
    ).pipe(
      switchMap(() => inContext(() => updatePassword(identity, next))),
      switchMap(() =>
        this.usersApi
          .patch(user.id, { password: next })
          .pipe(
            catchError((error: unknown) =>
              inContext(() => updatePassword(identity, current)).pipe(
                switchMap(() => throwError(() => error)),
              ),
            ),
          ),
      ),
      map((updated) => this.setUser(updated)),
    );
  }

  /** Firebase's hosted email action completes the reset; never expose account existence. */
  sendPasswordReset(email: string, language: 'ar' | 'en'): Observable<void> {
    return defer(() =>
      runInInjectionContext(this.injector, () => {
        this.auth.languageCode = language;
        return sendPasswordResetEmail(this.auth, email.trim());
      }),
    ).pipe(
      catchError((err: unknown) =>
        (err as { code?: string })?.code === 'auth/user-not-found'
          ? of(undefined)
          : throwError(() => err),
      ),
    );
  }

  /** يقارن الوجه بالتسجيل المخزّن لحساب البريد المحدد. */
  signInWithFace(email: string, imageDataUrl: string): Observable<User | null> {
    return this.usersApi.getAll({ email }).pipe(
      switchMap((users) => {
        const [user] = users;
        if (users.length !== 1 || !user?.faceToken || !user.password)
          return throwError(() => new FaceError('NO_MATCH'));
        return this.face
          .verify(imageDataUrl, user.faceToken)
          .pipe(switchMap(() => this.signIn(user.email, user.password)));
      }),
    );
  }

  /** ربط أو استبدال الوجه للحساب الحالي بعد إعادة التحقق من كلمة المرور. */
  enrollCurrentFace(imageDataUrl: string, password: string): Observable<User> {
    const identity = this.auth.currentUser;
    const user = this.currentUser();
    if (!user || !identity?.email || identity.uid !== user.firebaseUid)
      return throwError(() => new FaceError('NO_MATCH'));

    return from(
      reauthenticateWithCredential(
        identity,
        EmailAuthProvider.credential(identity.email, password),
      ),
    ).pipe(
      switchMap(() => this.face.enroll(imageDataUrl)),
      switchMap((faceToken) =>
        this.usersApi.patch(user.id, { faceToken }, (current) => {
          if (this.auth.currentUser?.uid !== identity.uid || current.firebaseUid !== identity.uid)
            throw new FaceError('NO_MATCH');
        }),
      ),
      tap((updated) => {
        if (this.auth.currentUser?.uid === identity.uid) this.setUser(updated);
      }),
    );
  }

  /**
   * التسجيل: Firebase ← سجل users في MockAPI ← إشعار الأدمن للشركة والمزوّد.
   * العميل Approved مباشرة، والشركة والمزوّد Pending حتى يعتمدهما الأدمن. [الدليل + ملحق §3.2]
   */
  register(input: RegisterInput): Observable<User> {
    const isBusiness = input.role !== 'Customer';
    return from(createUserWithEmailAndPassword(this.auth, input.email, input.password)).pipe(
      switchMap((cred) =>
        this.usersApi
          .create({
            firebaseUid: cred.user.uid,
            email: input.email,
            password: input.password,
            fullName: input.fullName,
            phone: input.phone,
            role: input.role,
            status: isBusiness ? 'Pending' : 'Approved',
            faceToken: input.faceToken,
            addresses: [],
            wishlist: [],
            business: isBusiness ? input.business : undefined,
            createdAt: nowIso(),
          })
          .pipe(
            // بدون سجل users يبقى حساب Firebase يتيماً: البريد محجوز ولا يمكن الدخول به. نحذفه ثم نعيد الخطأ.
            catchError((err: unknown) =>
              from(deleteUser(cred.user)).pipe(
                catchError(() => of(undefined)),
                switchMap(() => throwError(() => err)),
              ),
            ),
          ),
      ),
      tap((user) => this.setUser(user)),
      switchMap((user) =>
        isBusiness
          ? this.notifications
              .sendToAdmins('NewBusinessPending', '/admin/businesses', {
                name: user.business?.name ?? user.fullName,
              })
              .pipe(map(() => user))
          : of(user),
      ),
    );
  }

  signOut(): Observable<void> {
    return from(signOut(this.auth)).pipe(
      tap(() => {
        this.setUser(null);
        void this.router.navigateByUrl('/');
      }),
    );
  }

  /** يعيد جلب سجل المستخدم (مثلاً بعد اعتماد الأدمن أو تعليقه). */
  refreshUser(): Observable<User | null> {
    const uid = this.auth.currentUser?.uid;
    if (!uid) return of(null);
    return this.fetchUser(uid).pipe(tap((user) => this.setUser(user)));
  }

  /** يحدّث سجل المستخدم الحالي محلياً بعد حفظه في MockAPI. */
  setCurrentUser(user: User): void {
    this.setUser(user);
  }

  private setUser(user: User | null): void {
    this._currentUser.set(user);
    this.latest$.next(user);
  }

  private fetchUser(firebaseUid: string): Observable<User | null> {
    return this.usersApi.getAll({ firebaseUid }).pipe(
      map((list) => list[0] ?? null),
      catchError(() => of(null)),
    );
  }
}
