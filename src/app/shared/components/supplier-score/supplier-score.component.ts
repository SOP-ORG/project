import { DecimalPipe, PercentPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { SupplierScore } from '../../../core/utils/supplier-score.utils';

/**
 * درجة المورّد للعملاء (الميزة 29).
 * badge: شارة صغيرة للبطاقات. full: الدرجة مع مكوّناتها وطريقة حسابها.
 */
@Component({
  selector: 'app-supplier-score',
  imports: [MatIconModule, TranslatePipe, PercentPipe, DecimalPipe],
  templateUrl: './supplier-score.component.html',
  styleUrl: './supplier-score.component.scss',
  host: { '[class]': '"level-" + (score()?.level ?? "new")' },
})
export class SupplierScoreComponent {
  readonly score = input<SupplierScore | null>(null);
  readonly mode = input<'badge' | 'full'>('badge');

  protected readonly isNew = computed(() => !this.score() || this.score()!.level === 'new');

  /** محيط حلقة الدرجة (r = 26). */
  protected readonly ring = 2 * Math.PI * 26;
  protected readonly dash = computed(() => (this.ring * (this.score()?.score ?? 0)) / 100);
}
