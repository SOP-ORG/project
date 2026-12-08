import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import { Role } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';

/** يعرض العنصر فقط للأدوار المحددة: <button *appHasRole="['Admin']">. */
@Directive({ selector: '[appHasRole]' })
export class HasRoleDirective {
  private readonly auth = inject(AuthService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);
  private shown = false;

  readonly appHasRole = input.required<Role[]>();

  constructor() {
    effect(() => {
      const role = this.auth.role();
      const allowed = role !== null && this.appHasRole().includes(role);
      if (allowed && !this.shown) {
        this.container.createEmbeddedView(this.template);
        this.shown = true;
      } else if (!allowed && this.shown) {
        this.container.clear();
        this.shown = false;
      }
    });
  }
}
