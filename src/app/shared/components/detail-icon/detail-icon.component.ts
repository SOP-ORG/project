import { Component, input } from '@angular/core';

const paths = {
  plus: ['M12 5v14M5 12h14'],
  back: ['m12 19-7-7 7-7', 'M5 12h14'],
  building: [
    'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18',
    'M6 12H4a2 2 0 0 0-2 2v8h20v-6a2 2 0 0 0-2-2h-2',
    'M10 6h4M10 10h4M10 14h4M10 18h4',
  ],
  camera: [
    'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z',
    'M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  ],
  calendar: [
    'M8 2v4M16 2v4M3 10h18',
    'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2',
    'm9 16 2 2 4-4',
  ],
  clock: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M12 6v6l4 2'],
  cart: [
    'm2 2 2 2 2.4 11.4a2 2 0 0 0 2 1.6H18a2 2 0 0 0 2-1.6L22 7H5',
    'M10 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0M20 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  ],
  truck: [
    'M1 3h14v13H1zM15 8h4l3 4v4h-7',
    'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  ],
  send: ['m22 2-7 20-4-9L2 9 22 2Z', 'M22 2 11 13'],
  phone: [
    'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z',
  ],
  mail: [
    'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    'm22 6-10 7L2 6',
  ],
  box: ['m12 3 9 5-9 5-9-5 9-5Z', 'M3 8v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5'],
  pin: ['M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z', 'M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  globe: [
    'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    'M2 12h20M12 2a18 18 0 0 1 0 20 18 18 0 0 1 0-20',
  ],
  check: ['M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11', 'm9 12 2 2 4-4'],
  settings: ['M21 4h-7M10 4H3M21 12h-3M14 12H3M21 20H10M6 20H3', 'M14 2v4M18 10v4M6 18v4'],
  info: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M12 11v6M12 7h.01'],
} as const;

/** Small decorative outline icons for the client detail and request surfaces. */
@Component({
  selector: 'app-detail-icon',
  host: { 'aria-hidden': 'true' },
  template: `<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    @for (path of paths[name()]; track $index) {
      <path [attr.d]="path" />
    }
  </svg>`,
  styles: `
    :host {
      display: inline-block;
      width: 20px;
      height: 20px;
      flex: 0 0 20px;
      vertical-align: middle;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
})
export class DetailIconComponent {
  readonly name = input.required<keyof typeof paths>();
  protected readonly paths = paths;
}
