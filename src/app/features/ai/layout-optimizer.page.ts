import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { EventType } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService, LayoutAdvice } from '../../core/services/ai-tools.service';
import { LanguageService } from '../../core/services/language.service';
import {
  defaultZonesFor,
  DesignZone,
  layoutRoom,
  RoomLayout,
} from '../../core/utils/ai-layout.utils';
import { FloorPlanComponent } from './floor-plan.component';

const TYPES: EventType[] = [
  'Wedding',
  'Conference',
  'Exhibition',
  'Birthday',
  'Graduation',
  'Other',
];

/**
 * محسّن توزيع القاعة (الميزة 17) كأداة مستقلة: نوع الفعالية والضيوف وأبعاد القاعة.
 * الكود يرسم توزيعاً مبدئياً حسب النوع ويحسب السعة فوراً؛ النموذج يقترح مناطق أفضل ونصائح
 * للحركة، والكود يعيد حساب المخطط. [الدليل: /ai/layout]
 */
@Component({
  selector: 'app-layout-optimizer-page',
  imports: [
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    FloorPlanComponent,
  ],
  templateUrl: './layout-optimizer.page.html',
  styleUrl: './ai-tool.scss',
})
export class LayoutOptimizerPage {
  private readonly ai = inject(AiToolsService);
  private readonly i18n = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly types = TYPES;
  protected readonly eventType = signal<EventType>('Wedding');
  protected readonly guests = signal<number | null>(150);
  protected readonly widthM = signal<number | null>(20);
  protected readonly lengthM = signal<number | null>(30);
  protected readonly aisleWidth = signal(1.5);
  protected readonly accessiblePlaces = signal(2);
  protected notes = '';

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** اقتراح النموذج، مرتبط بالنوع الذي طُلب له. تغيير النوع يعيد التوزيع المبدئي. */
  protected readonly advice = signal<(LayoutAdvice & { type: EventType }) | null>(null);
  private running?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  protected readonly zones = computed<DesignZone[]>(() => {
    this.language.lang(); // تبعية: أسماء المناطق تتبع اللغة
    const a = this.advice();
    if (a && a.type === this.eventType()) return a.zones;
    return defaultZonesFor(this.eventType()).map((z) => ({
      ...z,
      name: this.i18n.instant('ai.layout.zone.' + z.kind) as string,
    }));
  });

  protected readonly guestCount = computed(() => {
    const g = Number(this.guests());
    return Number.isInteger(g) && g > 0 && g <= 5000 ? g : 0;
  });

  protected readonly plan = computed<RoomLayout | null>(() => {
    const w = Number(this.widthM());
    const l = Number(this.lengthM());
    const aisle = Number(this.aisleWidth());
    const places = Number(this.accessiblePlaces());
    if (
      !this.guestCount() ||
      !(w >= 4 && w <= 200) ||
      !(l >= 4 && l <= 200) ||
      !(aisle >= 1.2 && aisle <= 3) ||
      !Number.isInteger(places) ||
      places < 0 ||
      places > 20
    )
      return null;
    return layoutRoom(w, l, this.zones(), this.guestCount(), {
      aisleWidth: aisle,
      accessiblePlaces: places,
    });
  });

  protected readonly usingAi = computed(() => this.advice()?.type === this.eventType());

  protected optimize(): void {
    const w = Number(this.widthM());
    const l = Number(this.lengthM());
    if (this.busy() || !this.plan()) return;
    const type = this.eventType();
    this.busy.set(true);
    this.error.set(null);
    this.running = this.ai
      .layoutAdvice({
        eventType: type,
        guests: this.guestCount(),
        width: w,
        length: l,
        notes: this.notes.trim(),
      })
      .subscribe({
        next: (a) => this.advice.set({ ...a, type }),
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
        complete: () => this.busy.set(false),
      });
  }

  protected resetZones(): void {
    this.advice.set(null);
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }
}
