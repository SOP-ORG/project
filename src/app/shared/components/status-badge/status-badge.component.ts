import { Component, input } from '@angular/core';
import { StatusColorDirective } from '../../directives/status-color.directive';
import { StatusLabelPipe } from '../../pipes/status-label.pipe';

/** شارة ملونة بالحالة. */
@Component({
  selector: 'app-status-badge',
  imports: [StatusColorDirective, StatusLabelPipe],
  template: `<span [appStatusColor]="status()">{{ status() | statusLabel }}</span>`,
})
export class StatusBadgeComponent {
  readonly status = input.required<string>();
}
