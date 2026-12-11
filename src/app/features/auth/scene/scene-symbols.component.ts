import { Component, input } from '@angular/core';

/** Photographic cutouts share one local alpha atlas; symbols keep stable instance-scoped IDs. */
@Component({
  selector: 'app-scene-symbols',
  template: `<svg width="0" height="0" aria-hidden="true" focusable="false">
    <defs>
      <symbol [attr.id]="prefix() + '-ch'" viewBox="0 0 376 584" overflow="hidden">
        <image
          href="images/auth-scene/equipment-atlas-v1.webp"
          x="-139"
          y="-14"
          width="1254"
          height="1254"
        />
      </symbol>
      <symbol [attr.id]="prefix() + '-tb'" viewBox="0 0 618 416" overflow="hidden">
        <image
          href="images/auth-scene/equipment-atlas-v1.webp"
          x="-613"
          y="-95"
          width="1254"
          height="1254"
        />
      </symbol>
      <symbol [attr.id]="prefix() + '-sp'" viewBox="0 0 358 592" overflow="hidden">
        <image
          href="images/auth-scene/equipment-atlas-v1.webp"
          x="-151"
          y="-643"
          width="1254"
          height="1254"
        />
      </symbol>
      <symbol [attr.id]="prefix() + '-lt'" viewBox="0 0 354 626" overflow="hidden">
        <image
          href="images/auth-scene/equipment-atlas-v1.webp"
          x="-762"
          y="-607"
          width="1254"
          height="1254"
        />
      </symbol>
    </defs>
  </svg>`,
  styles: `
    :host {
      position: absolute;
      width: 0;
      height: 0;
      overflow: hidden;
      pointer-events: none;
    }
  `,
})
export class SceneSymbolsComponent {
  readonly prefix = input.required<string>();
}
