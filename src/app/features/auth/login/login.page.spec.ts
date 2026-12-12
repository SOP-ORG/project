import { Signal, WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { MatTabGroup } from '@angular/material/tabs';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { User } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { CameraCaptureComponent } from '../../../shared/components/camera-capture/camera-capture.component';
import { AuthSceneComponent } from '../scene/auth-scene.component';
import { AuthShellComponent } from '../auth-shell.component';
import { SceneState } from '../scene/scene-state';
import { LoginPage } from './login.page';

// Test auth emits controlled results; no credentials, camera images or external requests are used.
type Harness = {
  form: FormGroup<{ email: FormControl<string>; password: FormControl<string> }>;
  emailFocused: WritableSignal<boolean>;
  passwordFocused: WritableSignal<boolean>;
  method: WritableSignal<number>;
  busy: Signal<boolean>;
  error: Signal<string | null>;
  sceneState: Signal<SceneState>;
  loginWithEmail(): void;
  loginWithFace(image: string): void;
};
let result: Subject<User | null>;
let signIn: ReturnType<typeof vi.fn>;
let signInWithFace: ReturnType<typeof vi.fn>;
let reduced = false;
let mediaListeners: Set<(event: MediaQueryListEvent) => void>;
beforeEach(() => {
  reduced = false;
  mediaListeners = new Set();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      get matches() {
        return reduced;
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) =>
        mediaListeners.add(fn),
      removeEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) =>
        mediaListeners.delete(fn),
    })),
  );
  result = new Subject<User | null>();
  signIn = vi.fn(() => result.asObservable());
  signInWithFace = vi.fn(() => result.asObservable());
  TestBed.configureTestingModule({
    imports: [LoginPage],
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AuthService, useValue: { signIn, signInWithFace } },
    ],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const user = (role = 'Customer', status = 'Approved') => ({ role, status }) as User;
function render(hasPasswordFlag = false) {
  const fixture = TestBed.createComponent(LoginPage);
  const page = fixture.componentInstance as unknown as Harness;
  // Inject only a boolean fixture for unloading, rather than entering any password.
  if (hasPasswordFlag)
    Object.defineProperty(page, 'fields', {
      value: signal({ email: 'review@example.com', emailValid: true, hasPassword: true }),
    });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  fixture.detectChanges();
  return { fixture, page, navigate, element: fixture.nativeElement as HTMLElement };
}
function emailRequest(page: Harness) {
  page.form.controls.email.setValue('review@example.com');
  // Isolate request orchestration from validators; the password remains empty.
  vi.spyOn(page.form, 'invalid', 'get').mockReturnValue(false);
  page.loginWithEmail();
}
function clock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
}

describe('login truck integration', () => {
  it('keeps the courtyard fallback for auth pages without a projected scene', () => {
    const fixture = TestBed.createComponent(AuthShellComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.venue')?.getAttribute('src')).toBe(
      'images/rattiva-courtyard.webp',
    );
    expect(fixture.nativeElement.querySelector('.caption')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-auth-scene')).toBeNull();
  });
  it('projects the decorative scene into the showcase and preserves the real form and registration link', () => {
    const { element } = render();
    expect(element.querySelector('.showcase app-auth-scene')).not.toBeNull();
    expect(element.querySelector('.form-content app-auth-scene')).toBeNull();
    expect(element.querySelector('.venue')).toBeNull();
    expect(element.querySelector('#login-email')?.getAttribute('autocomplete')).toBe('email');
    expect(element.querySelector('#login-password')?.getAttribute('autocomplete')).toBe(
      'current-password',
    );
    expect(element.querySelector('a[href="/register"]')).not.toBeNull();
  });
  it('uses the existing email validator and focus events, and never sends password text to the scene', () => {
    const { page, fixture, element } = render();
    expect(page.sceneState().step).toBe('waiting');
    element.querySelector<HTMLInputElement>('#login-email')!.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(page.sceneState().scale).toBeCloseTo(0.42 + 0.58 * 0.18);
    page.form.controls.email.setValue('planner');
    expect(page.sceneState().scale).toBeCloseTo(0.42 + 0.58 * 0.45);
    page.form.controls.email.setValue('planner@');
    expect(page.sceneState().scale).toBeCloseTo(0.42 + 0.58 * 0.75);
    page.form.controls.email.setValue('planner@example.com');
    expect(page.sceneState().step).toBe('arrived');
    element
      .querySelector<HTMLInputElement>('#login-password')!
      .dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('doorsOpen');
    const scene = fixture.debugElement.query(By.directive(AuthSceneComponent))
      .componentInstance as AuthSceneComponent;
    expect(scene.state()).toEqual(page.sceneState());
    expect(Object.keys(scene.state())).not.toContain('password');
    expect(page.form.controls.password.value).toBe('');
  });
  it('keeps invalid submission blocked by the current validators', () => {
    const { page } = render();
    page.loginWithEmail();
    expect(signIn).not.toHaveBeenCalled();
    expect(page.form.controls.email.touched).toBe(true);
    expect(page.form.controls.password.touched).toBe(true);
    expect(page.busy()).toBe(false);
  });
  it('sets ready after three uninterrupted seconds and resets the unloading clock on method changes', () => {
    clock();
    const { page, fixture } = render(true);
    expect(page.sceneState().step).toBe('unloading');
    vi.advanceTimersByTime(2000);
    page.method.set(1);
    fixture.detectChanges();
    vi.advanceTimersByTime(1500);
    page.method.set(0);
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('unloading');
    vi.advanceTimersByTime(2999);
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('unloading');
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('ready');
  });
  it('shows credential errors immediately with no success navigation and permits retry', () => {
    clock();
    const { page, fixture, navigate } = render();
    emailRequest(page);
    result.error({ code: 'auth/wrong-password' });
    fixture.detectChanges();
    expect(page.error()).toBe('errors.auth.invalidCredentials');
    expect(page.busy()).toBe(false);
    expect(page.sceneState().step).not.toBe('delivered');
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    page.loginWithEmail();
    expect(signIn).toHaveBeenCalledTimes(2);
  });
  it('treats a missing user profile as an immediate error', () => {
    const { page, fixture, navigate } = render();
    emailRequest(page);
    result.next(null);
    fixture.detectChanges();
    expect(page.error()).toBe('errors.auth.noProfile');
    expect(page.busy()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
  it('shows delivered only after actual auth success, keeps busy and preserves returnUrl at 1800ms', () => {
    clock();
    const { page, fixture, navigate } = render();
    fixture.componentRef.setInput('returnUrl', '/events/42?tab=budget');
    emailRequest(page);
    fixture.detectChanges();
    expect(page.sceneState().step).not.toBe('delivered');
    result.next(user());
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('delivered');
    expect(page.busy()).toBe(true);
    page.loginWithEmail();
    page.loginWithFace('');
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signInWithFace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1799);
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/events/42?tab=budget');
  });
  it.each(['Customer', 'Company', 'ServiceProvider', 'DeliveryCompany', 'DeliveryWorker', 'Admin'])(
    'preserves the normal destination for %s',
    (role) => {
      clock();
      const { page, fixture, navigate } = render();
      emailRequest(page);
      result.next(user(role));
      fixture.detectChanges();
      vi.advanceTimersByTime(1800);
      fixture.detectChanges();
      const target: Record<string, string> = {
        Customer: '/',
        Company: '/company',
        ServiceProvider: '/provider',
        DeliveryCompany: '/delivery',
        DeliveryWorker: '/worker',
        Admin: '/admin',
      };
      expect(navigate).toHaveBeenCalledExactlyOnceWith(target[role]);
    },
  );
  it('leaves Pending handling to the existing protected-route guards', () => {
    reduced = true;
    const { page, fixture, navigate } = render();
    emailRequest(page);
    result.next(user('Company', 'Pending'));
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/company');
  });
  it('navigates immediately under reduced motion', () => {
    reduced = true;
    const { page, fixture, navigate } = render();
    emailRequest(page);
    result.next(user());
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/');
  });
  it('cancels the navigation delay if reduced motion is enabled during success', () => {
    clock();
    const { page, fixture, navigate } = render();
    emailRequest(page);
    result.next(user());
    fixture.detectChanges();
    vi.advanceTimersByTime(500);
    reduced = true;
    for (const listener of mediaListeners) listener({ matches: true } as MediaQueryListEvent);
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/');
    vi.advanceTimersByTime(1800);
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
  it('cleans up subscriptions, media listeners, unloading and navigation timers when leaving', () => {
    clock();
    const { page, fixture, navigate } = render(true);
    emailRequest(page);
    result.next(user());
    fixture.detectChanges();
    fixture.destroy();
    expect(mediaListeners.size).toBe(0);
    expect(result.observed).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(navigate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('unsubscribes an unfinished auth request when leaving the login page', () => {
    const { page, fixture, navigate } = render();
    emailRequest(page);
    expect(result.observed).toBe(true);
    fixture.destroy();
    expect(result.observed).toBe(false);
    result.next(user());
    expect(navigate).not.toHaveBeenCalled();
  });
  it('uses real camera lifecycle for face arrival, then verifying, failure and success', () => {
    clock();
    const { page, fixture, navigate } = render();
    const tabs = fixture.debugElement.query(By.directive(MatTabGroup))
      .componentInstance as MatTabGroup;
    tabs.selectedIndex = 1;
    page.method.set(1);
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('waiting');
    expect(fixture.debugElement.query(By.directive(CameraCaptureComponent))).toBeNull();
    const faceEmail: HTMLInputElement = fixture.nativeElement.querySelector('#face-email');
    faceEmail.value = 'customer@example.com';
    faceEmail.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const camera = fixture.debugElement.query(By.directive(CameraCaptureComponent))
      .componentInstance as CameraCaptureComponent;
    (camera as unknown as { streaming: WritableSignal<boolean> }).streaming.set(true);
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('arrived');
    (camera as unknown as { streaming: WritableSignal<boolean> }).streaming.set(false);
    camera.captured.emit('');
    fixture.detectChanges();
    expect(signInWithFace).toHaveBeenCalledExactlyOnceWith('customer@example.com', '');
    expect(page.sceneState().step).toBe('doorsOpen');
    result.error({ code: 'auth/network-request-failed' });
    fixture.detectChanges();
    expect(page.error()).toBe('errors.network');
    expect(page.sceneState().step).not.toBe('delivered');
    result = new Subject<User | null>();
    page.loginWithFace('');
    result.next(user());
    fixture.detectChanges();
    expect(page.sceneState().step).toBe('delivered');
    vi.advanceTimersByTime(1800);
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/');
  });
});
