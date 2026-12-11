import { describe, expect, it } from 'vitest';
import {
  cargoFor,
  loginScene,
  registrationProgress,
  registrationScene,
  type LoginSceneInput,
  type RegistrationSceneInput,
  type SceneCargo,
  type SceneState,
} from './scene-state';

describe('email login scene (brief §5)', () => {
  const rows: [string, LoginSceneInput, Partial<SceneState>][] = [
    [
      'empty and unfocused',
      {},
      {
        scale: 0.42,
        offsetY: -5,
        doorsOpen: false,
        unloaded: 0,
        spotlight: false,
        step: 'waiting',
      },
    ],
    [
      'empty focused email',
      { emailFocused: true },
      { scale: 0.5244, offsetY: -4.1, step: 'onWay' },
    ],
    [
      'typing text',
      { email: 'planner' },
      { scale: 0.681, offsetY: -2.75, doorsOpen: false, unloaded: 0, step: 'onWay' },
    ],
    [
      'email contains @ but is invalid',
      { email: 'planner@' },
      { scale: 0.855, offsetY: -1.25, step: 'onWay' },
    ],
    [
      'valid email',
      { email: 'planner@example.com', emailValid: true },
      { scale: 1, offsetY: 0, doorsOpen: false, unloaded: 0, spotlight: false, step: 'arrived' },
    ],
    [
      'valid email and password focused',
      { email: 'planner@example.com', emailValid: true, passwordFocused: true },
      { doorsOpen: true, unloaded: 0, spotlight: false, step: 'doorsOpen' },
    ],
    [
      'valid email and nonempty password',
      { email: 'planner@example.com', emailValid: true, hasPassword: true },
      { doorsOpen: true, unloaded: 4, spotlight: true, step: 'unloading' },
    ],
    [
      'still unloading before 3 seconds',
      {
        email: 'planner@example.com',
        emailValid: true,
        hasPassword: true,
        unloadingElapsedMs: 2999,
      },
      { step: 'unloading' },
    ],
    [
      'ready at 3 seconds',
      {
        email: 'planner@example.com',
        emailValid: true,
        hasPassword: true,
        unloadingElapsedMs: 3000,
      },
      { doorsOpen: true, unloaded: 4, spotlight: true, step: 'ready' },
    ],
    [
      'real sign-in succeeds',
      { outcome: 'success' },
      {
        scale: 1,
        offsetY: 0,
        opacity: 1,
        doorsOpen: false,
        unloaded: 4,
        spotlight: true,
        reversing: false,
        braking: false,
        step: 'delivered',
      },
    ],
    [
      'delivered before departure',
      { outcome: 'success', successElapsedMs: 1899 },
      { scale: 1, opacity: 1, step: 'delivered' },
    ],
    [
      'departure at 1.9 seconds',
      { outcome: 'success', successElapsedMs: 1900 },
      { scale: 0.3, offsetY: -8, opacity: 0, unloaded: 4, doorsOpen: false, step: 'delivered' },
    ],
    [
      'failed sign-in falls back to current fields',
      { outcome: 'error', email: 'planner@example.com', emailValid: true, hasPassword: true },
      { doorsOpen: true, unloaded: 4, opacity: 1, step: 'unloading' },
    ],
    [
      'failed sign-in after clearing email',
      { outcome: 'error' },
      { doorsOpen: false, unloaded: 0, opacity: 1, step: 'waiting' },
    ],
  ];
  it.each(rows)('%s', (_, input, expected) => {
    const actual = loginScene(input);
    for (const [key, value] of Object.entries(expected)) {
      if (typeof value === 'number') expect(actual[key as keyof SceneState]).toBeCloseTo(value, 8);
      else expect(actual[key as keyof SceneState]).toEqual(value);
    }
  });
  it('ignores password presence/focus until the email is valid', () => {
    expect(
      loginScene({
        email: 'planner@',
        hasPassword: true,
        passwordFocused: true,
        unloadingElapsedMs: 9000,
      }),
    ).toMatchObject({ doorsOpen: false, unloaded: 0, spotlight: false, step: 'onWay' });
  });
  it('resets readiness when the password is cleared, even if a previous timer elapsed', () => {
    expect(
      loginScene({
        email: 'planner@example.com',
        emailValid: true,
        hasPassword: false,
        unloadingElapsedMs: 9000,
      }),
    ).toMatchObject({ unloaded: 0, doorsOpen: false, spotlight: false, step: 'arrived' });
  });
  it('takes validity from the existing form validator, not a new email regex', () => {
    expect(loginScene({ email: 'planner@example.com', emailValid: false }).step).toBe('onWay');
    expect(loginScene({ email: '', emailValid: true }).step).toBe('waiting');
    expect(loginScene({ email: '   ', emailFocused: true }).step).toBe('onWay');
  });
  it('shows reversing while approaching, then braking at full scale', () => {
    const input = { email: 'planner@example.com', emailValid: true };
    expect(loginScene({ ...input, approaching: true })).toMatchObject({
      reversing: true,
      braking: false,
    });
    expect(loginScene(input)).toMatchObject({ reversing: false, braking: true });
    expect(loginScene({ email: 'planner' }).braking).toBe(false);
  });
  it('does not remember stale success or readiness from an earlier call', () => {
    loginScene({ outcome: 'success', successElapsedMs: 1900 });
    expect(loginScene({})).toMatchObject({ opacity: 1, step: 'waiting', unloaded: 0 });
  });
});

describe('face login scene (brief §5)', () => {
  it.each([
    [{ method: 'face' }, { step: 'waiting', doorsOpen: false, unloaded: 0, scale: 0.42 }],
    [
      { method: 'face', cameraOpen: true },
      { step: 'arrived', doorsOpen: false, unloaded: 0, scale: 1 },
    ],
    [
      { method: 'face', verifying: true },
      { step: 'doorsOpen', doorsOpen: true, unloaded: 0, scale: 1 },
    ],
    [
      { method: 'face', outcome: 'success' },
      { step: 'delivered', doorsOpen: false, unloaded: 4, spotlight: true },
    ],
    [
      { method: 'face', cameraOpen: true, outcome: 'error' },
      { step: 'arrived', doorsOpen: false, unloaded: 0, opacity: 1 },
    ],
    [
      { method: 'face', outcome: 'success', successElapsedMs: 1900 },
      { step: 'delivered', scale: 0.3, offsetY: -8, opacity: 0 },
    ],
  ] as [LoginSceneInput, Partial<SceneState>][])('maps %j', (input, expected) =>
    expect(loginScene(input)).toMatchObject(expected),
  );
  it('ignores email/password state while the face tab is selected', () => {
    expect(
      loginScene({
        method: 'face',
        email: 'planner@example.com',
        emailValid: true,
        hasPassword: true,
        unloadingElapsedMs: 3000,
      }),
    ).toMatchObject({ step: 'waiting', unloaded: 0, doorsOpen: false });
  });
});

const roles: SceneCargo[] = ['Customer', 'Company', 'ServiceProvider', 'DeliveryCompany'];
const account = {
  fullName: true,
  email: true,
  phone: true,
  password: true,
  confirm: true,
  passwordsMatch: true,
};
const business = { name: true, description: true, city: true, location: true };
const emptyAccount = {
  fullName: false,
  email: false,
  phone: false,
  password: false,
  confirm: false,
  passwordsMatch: false,
};

describe('registration scene (brief §6)', () => {
  it.each(roles)('%s starts close with all cargo outside', (role) => {
    expect(registrationScene({ role, account: emptyAccount })).toEqual({
      scale: 1,
      offsetY: 0,
      opacity: 1,
      doorsOpen: true,
      unloaded: 4,
      spotlight: false,
      reversing: false,
      braking: false,
      step: 'doorsOpen',
    });
  });
  it('loads cargo as required fields become valid', () => {
    const input: RegistrationSceneInput = {
      role: 'Customer',
      account: { ...emptyAccount, fullName: true, email: true },
    };
    expect(registrationProgress(input)).toBe(0.4);
    expect(registrationScene(input)).toMatchObject({
      doorsOpen: true,
      unloaded: 2,
      spotlight: false,
      braking: false,
      step: 'unloading',
    });
  });
  it.each(roles)('%s closes doors only when all required fields are valid', (role) => {
    expect(registrationProgress({ role, account, business })).toBe(1);
    expect(registrationScene({ role, account, business })).toMatchObject({
      doorsOpen: false,
      unloaded: 0,
      spotlight: true,
      braking: true,
      step: 'ready',
    });
  });
  it.each(roles.filter((role) => role !== 'Customer'))(
    '%s includes four business fields',
    (role) => {
      expect(registrationProgress({ role, account })).toBeCloseTo(5 / 9);
      expect(registrationScene({ role, account })).toMatchObject({
        doorsOpen: true,
        unloaded: 2,
        step: 'unloading',
      });
      expect(
        registrationProgress({ role, account, business: { ...business, description: false } }),
      ).toBeCloseTo(8 / 9);
    },
  );
  it('does not count hidden business fields for a customer', () => {
    expect(
      registrationProgress({
        role: 'Customer',
        account,
        business: { name: false, description: false, city: false, location: false },
      }),
    ).toBe(1);
  });
  it('counts confirm once, and only when required validation and password matching both pass', () => {
    for (const validity of [
      { confirm: true, passwordsMatch: false },
      { confirm: false, passwordsMatch: true },
    ]) {
      expect(registrationProgress({ role: 'Customer', account: { ...account, ...validity } })).toBe(
        0.8,
      );
      expect(
        registrationScene({ role: 'Customer', account: { ...account, ...validity } }),
      ).toMatchObject({ doorsOpen: true, unloaded: 1, step: 'unloading' });
    }
  });
  it('does not accidentally count role, optional face, website or covered areas', () => {
    const withOptional = {
      role: 'Customer' as const,
      account: { ...emptyAccount, fullName: true },
      faceToken: 'not-a-real-token',
      website: '',
      coveredAreas: [],
    };
    expect(registrationProgress(withOptional)).toBe(0.2);
  });
  it('recalculates after changing roles, instead of retaining ready from the previous role', () => {
    expect(registrationScene({ role: 'Customer', account }).step).toBe('ready');
    expect(registrationScene({ role: 'Company', account }).step).toBe('unloading');
    expect(registrationScene({ role: 'Customer', account }).step).toBe('ready');
  });
  it.each(roles)('%s success loads all cargo and then departs', (role) => {
    expect(registrationScene({ role, account: emptyAccount, outcome: 'success' })).toMatchObject({
      doorsOpen: false,
      unloaded: 0,
      step: 'delivered',
      opacity: 1,
      reversing: false,
      braking: false,
    });
    expect(
      registrationScene({ role, account, outcome: 'success', successElapsedMs: 1900 }),
    ).toMatchObject({ scale: 0.3, offsetY: -8, opacity: 0, unloaded: 0, step: 'delivered' });
  });
  it('a failed registration shows field progress without a success/departure state', () => {
    expect(
      registrationScene({ role: 'Company', account, outcome: 'error', successElapsedMs: 5000 }),
    ).toMatchObject({ opacity: 1, step: 'unloading', doorsOpen: true, unloaded: 2 });
  });
  it('rounds unloaded cargo using the specified formula at every field count', () => {
    const keys = ['fullName', 'email', 'phone', 'password', 'confirm'] as const;
    for (let count = 0; count <= 5; count++) {
      const valid = { ...emptyAccount, passwordsMatch: true };
      keys.forEach((key, i) => (valid[key] = i < count));
      expect(registrationScene({ role: 'Customer', account: valid }).unloaded).toBe(
        4 - Math.round((count / 5) * 4),
      );
    }
  });
});

describe('cargo order (brief §4)', () => {
  it.each([
    ['Customer', ['chair', 'table', 'speaker', 'light']],
    ['Company', ['speaker', 'light', 'chair', 'table']],
    ['ServiceProvider', ['light', 'speaker', 'table', 'chair']],
    ['DeliveryCompany', ['table', 'chair', 'light', 'speaker']],
  ] as const)('%s', (role, expected) => expect(cargoFor(role)).toEqual(expected));
});

describe('pure inputs and bounds', () => {
  it('never mutates either input', () => {
    const login = Object.freeze({
      email: 'planner@example.com',
      emailValid: true,
      hasPassword: true,
    });
    const register = Object.freeze({
      role: 'Company' as const,
      account: Object.freeze({ ...account }),
      business: Object.freeze({ ...business }),
    });
    expect(() => loginScene(login)).not.toThrow();
    expect(() => registrationScene(register)).not.toThrow();
  });
  it.each([NaN, Infinity, -1])(
    'does not depart or mark unloading ready for an invalid elapsed time (%s)',
    (elapsed) => {
      expect(loginScene({ outcome: 'success', successElapsedMs: elapsed }).opacity).toBe(1);
      expect(
        loginScene({
          email: 'planner@example.com',
          emailValid: true,
          hasPassword: true,
          unloadingElapsedMs: elapsed,
        }).step,
      ).toBe('unloading');
    },
  );
});
