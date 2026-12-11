import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/** رسالة عند عدم وجود نتائج. أي أزرار تُمرَّر كمحتوى. */
@Component({
  selector: 'app-empty-state',
  imports: [MatIconModule, TranslatePipe],
  template: `
    <mat-icon>{{ icon() }}</mat-icon>
    <p>{{ message() | translate }}</p>
    <ng-content />
  `,
  styles: `
    :host {
      display: grid;
      /* داخل شبكة بطاقات يمتد على كل الأعمدة فيبقى في منتصف الصفحة */
      grid-column: 1 / -1;
      justify-items: center;
      gap: var(--space-2);
      padding: var(--space-12) var(--space-4);
      color: var(--muted);
      text-align: center;
    }
    mat-icon {
      width: 40px;
      height: 40px;
      font-size: 40px;
    }
    p {
      margin: 0;
    }
  `,
})
export class EmptyStateComponent {
  readonly message = input('common.empty');
  readonly icon = input('inbox');
}
