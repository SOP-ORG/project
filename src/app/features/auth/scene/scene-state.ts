/** Decorative scene values only; no authentication, form validators, clocks or timers. */
export interface SceneState {
  scale: number;
  offsetY: number;
  opacity: 0 | 1;
  doorsOpen: boolean;
  unloaded: 0 | 1 | 2 | 3 | 4;
  spotlight: boolean;
  reversing: boolean;
  braking: boolean;
  step: 'waiting' | 'onWay' | 'arrived' | 'doorsOpen' | 'unloading' | 'ready' | 'delivered';
}

export type SceneCargo = 'Customer' | 'Company' | 'ServiceProvider' | 'DeliveryCompany';
export type SceneEquipment = 'chair' | 'table' | 'speaker' | 'light';
export type SceneOutcome = 'idle' | 'success' | 'error';

export interface LoginSceneInput {
  method?: 'email' | 'face';
  email?: string;
  /** Passed from the existing Angular email control; no substitute email validator. */
  emailValid?: boolean;
  emailFocused?: boolean;
  passwordFocused?: boolean;
  /** Never pass the password text into the scene. */
  hasPassword?: boolean;
  cameraOpen?: boolean;
  verifying?: boolean;
  outcome?: SceneOutcome;
  /** Elapsed time from the current uninterrupted unloading state, supplied by the caller. */
  unloadingElapsedMs?: number;
  successElapsedMs?: number;
  /** True only during an actual scale increase; the animation layer owns its cleanup. */
  approaching?: boolean;
}

export interface RegistrationAccountValidity {
  fullName: boolean;
  email: boolean;
  phone: boolean;
  password: boolean;
  confirm: boolean;
  passwordsMatch: boolean;
}

export interface RegistrationBusinessValidity {
  name: boolean;
  description: boolean;
  city: boolean;
  location: boolean;
}

export interface RegistrationSceneInput {
  role: SceneCargo;
  /** Validity flags from current controls, never account values or passwords. */
  account: RegistrationAccountValidity;
  business?: RegistrationBusinessValidity;
  outcome?: SceneOutcome;
  successElapsedMs?: number;
}

export const SCENE_UNLOADING_READY_MS = 3000;
/** Departure pose from brief §5; navigation timing is separate and must remain <= 1800ms. */
export const SCENE_DEPARTURE_MS = 1900;

const cargo: Readonly<Record<SceneCargo, readonly SceneEquipment[]>> = Object.freeze({
  Customer: Object.freeze(['chair', 'table', 'speaker', 'light'] as const),
  Company: Object.freeze(['speaker', 'light', 'chair', 'table'] as const),
  ServiceProvider: Object.freeze(['light', 'speaker', 'table', 'chair'] as const),
  DeliveryCompany: Object.freeze(['table', 'chair', 'light', 'speaker'] as const),
});

export function cargoFor(role: SceneCargo): readonly SceneEquipment[] {
  return cargo[role];
}

const elapsed = (milliseconds = 0): number =>
  Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;

function delivered(unloaded: 0 | 4, milliseconds?: number): SceneState {
  const departed = elapsed(milliseconds) >= SCENE_DEPARTURE_MS;
  return {
    scale: departed ? 0.3 : 1,
    offsetY: departed ? -8 : 0,
    opacity: departed ? 0 : 1,
    doorsOpen: false,
    unloaded,
    spotlight: true,
    reversing: false,
    braking: false,
    step: 'delivered',
  };
}

export function loginScene(input: LoginSceneInput = {}): SceneState {
  if (input.outcome === 'success') return delivered(4, input.successElapsedMs);
  if (input.method === 'face') {
    const arrived = input.cameraOpen === true || input.verifying === true;
    const reversing = arrived && input.approaching === true;
    return {
      scale: arrived ? 1 : 0.42,
      offsetY: arrived ? 0 : -5,
      opacity: 1,
      doorsOpen: input.verifying === true,
      unloaded: 0,
      spotlight: false,
      reversing,
      braking: arrived && !reversing,
      step: input.verifying ? 'doorsOpen' : arrived ? 'arrived' : 'waiting',
    };
  }

  const email = (input.email ?? '').trim();
  const valid = email.length > 0 && input.emailValid === true;
  const progress = valid
    ? 1
    : email.includes('@')
      ? 0.75
      : email
        ? 0.45
        : input.emailFocused
          ? 0.18
          : 0;
  const unloading = valid && input.hasPassword === true;
  const doorsOpen = valid && (input.passwordFocused === true || unloading);
  const reversing = progress > 0 && input.approaching === true;
  return {
    scale: 0.42 + 0.58 * progress,
    offsetY: -5 * (1 - progress),
    opacity: 1,
    doorsOpen,
    unloaded: unloading ? 4 : 0,
    spotlight: unloading,
    reversing,
    braking: valid && !reversing,
    step: unloading
      ? elapsed(input.unloadingElapsedMs) >= SCENE_UNLOADING_READY_MS
        ? 'ready'
        : 'unloading'
      : doorsOpen
        ? 'doorsOpen'
        : valid
          ? 'arrived'
          : progress > 0
            ? 'onWay'
            : 'waiting',
  };
}

/** Five account fields; password matching belongs to confirm, not a sixth field. */
export function registrationProgress(input: RegistrationSceneInput): number {
  const account = input.account;
  const fields = [
    account.fullName,
    account.email,
    account.phone,
    account.password,
    account.confirm && account.passwordsMatch,
  ];
  if (input.role !== 'Customer') {
    const business = input.business;
    fields.push(
      business?.name === true,
      business?.description === true,
      business?.city === true,
      business?.location === true,
    );
  }
  return fields.filter((valid) => valid === true).length / fields.length;
}

export function registrationScene(input: RegistrationSceneInput): SceneState {
  if (input.outcome === 'success') return delivered(0, input.successElapsedMs);
  const ratio = registrationProgress(input);
  const ready = ratio === 1;
  return {
    scale: 1,
    offsetY: 0,
    opacity: 1,
    doorsOpen: !ready,
    unloaded: (4 - Math.round(ratio * 4)) as SceneState['unloaded'],
    spotlight: ready,
    reversing: false,
    braking: ready,
    step: ready ? 'ready' : ratio > 0 ? 'unloading' : 'doorsOpen',
  };
}
