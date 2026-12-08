import { computed, inject, Injectable, signal } from '@angular/core';
import { Auth, authState, signInWithEmailAndPassword, signOut } from '@angular/fire/auth';
import { Router } from '@angular/router';
import { catchError, from, map, Observable, of, shareReplay, switchMap, take, tap } from 'rxjs';
import { Role, User } from '../models';
import { UsersApiService } from './api';

/** الصفحة الرئيسية لكل دور بعد الدخول. */
export function homeRouteFor(role: Role | null | undefined): string {
  switch (role) {
    case 'Company':
      return '/company';
    case 'ServiceProvider':
      return '/provider';
    case 'Admin':
      return '/admin';
    default:
      return '/';
  }
}

/**
 * الدخول والخروج عبر Firebase، وسجل User الحالي من MockAPI.
 * التسجيل والدخول بالوجه (FaceAuthService) يُبنيان في المرحلة 2 فوق هذه الخدمة.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth = inject(Auth);
  private readonly usersApi = inject(UsersApiService);
  private readonly router = inject(Router);

  private readonly _currentUser = signal<User | null>(null);
  readonly currentUser = this._currentUser.asReadonly();
  readonly isLoggedIn = computed(() => this._currentUser() !== null);
  readonly role = computed(() => this._currentUser()?.role ?? null);

  /** آخر حالة: Firebase جاهز وسجل المستخدم جُلب (أو null). */
  private readonly state$: Observable<User | null> = authState(this.auth).pipe(
    switchMap((fbUser) => (fbUser ? this.fetchUser(fbUser.uid) : of(null))),
    tap((user) => this._currentUser.set(user)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  /**
   * يصدر مرة واحدة بعد أن يجهز Firebase ويُجلب سجل المستخدم.
   * الـ Guards تنتظره، وإلا يُطرد المستخدم عند تحديث الصفحة.
   */
  readonly userReady$: Observable<User | null> = this.state$.pipe(take(1));

  constructor() {
    this.state$.subscribe();
  }

  /** دخول بالإيميل وكلمة المرور (الاحتياطي، ويستخدمه الدخول بالوجه أيضاً). */
  signIn(email: string, password: string): Observable<User | null> {
    return from(signInWithEmailAndPassword(this.auth, email, password)).pipe(
      switchMap((cred) => this.fetchUser(cred.user.uid)),
      tap((user) => this._currentUser.set(user)),
    );
  }

  signOut(): Observable<void> {
    return from(signOut(this.auth)).pipe(
      tap(() => {
        this._currentUser.set(null);
        void this.router.navigateByUrl('/');
      }),
    );
  }

  /** يعيد جلب سجل المستخدم (مثلاً بعد اعتماد الأدمن أو تعليقه). */
  refreshUser(): Observable<User | null> {
    const uid = this.auth.currentUser?.uid;
    if (!uid) return of(null);
    return this.fetchUser(uid).pipe(tap((user) => this._currentUser.set(user)));
  }

  /** يحدّث سجل المستخدم الحالي محلياً بعد حفظه في MockAPI. */
  setCurrentUser(user: User): void {
    this._currentUser.set(user);
  }

  private fetchUser(firebaseUid: string): Observable<User | null> {
    return this.usersApi.getAll({ firebaseUid }).pipe(
      map((list) => list[0] ?? null),
      catchError(() => of(null)),
    );
  }
}
