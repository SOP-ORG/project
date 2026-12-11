import { InjectionToken } from '@angular/core';

export const JORDAN_MAP_LOADER = new InjectionToken<
  () => Promise<typeof import('./jordan-map.scene')>
>('Jordan map renderer loader', {
  providedIn: 'root',
  factory: () => () => import('./jordan-map.scene'),
});
