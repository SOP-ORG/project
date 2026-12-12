import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { DesignZone, RoomLayout, TABLE_SEATS, ZoneKind } from '../../core/utils/ai-layout.utils';

/** أنواع عناصر المخطط. المناطق والممر ومساحات الوصول يولّدها الكود، والباقي يضيفه المستخدم. */
export type PlanItemKind =
  | 'zone'
  | 'aisle'
  | 'accessible'
  | 'table'
  | 'longTable'
  | 'stage'
  | 'buffet'
  | 'speaker'
  | 'screen'
  | 'plant';

/** عنصر في المخطط: (x, y) الزاوية العليا قبل التدوير، والتدوير حول المركز بمضاعفات 90°. */
export interface PlanItem {
  id: number;
  kind: PlanItemKind;
  zone?: ZoneKind;
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

/** أرقام المخطط بعد تعديلات المستخدم، لتستخدمها الصفحة في تقاريرها. */
export interface PlanStats {
  seats: number;
  tables: number;
  guests: number;
  overlaps: number;
  outside: number;
}

interface PlanView extends PlanItem {
  cx: number;
  cy: number;
  chairs: { x: number; y: number }[];
  seats: number;
  bad: boolean;
  /** رقم الطاولة (للطاولات فقط). */
  n: number;
}

/** عناصر القائمة: الأبعاد الافتراضية بالأمتار. */
const PALETTE: { kind: PlanItemKind; icon: string; w: number; h: number }[] = [
  { kind: 'table', icon: 'table_restaurant', w: 1.8, h: 1.8 },
  { kind: 'longTable', icon: 'view_agenda', w: 2.4, h: 0.9 },
  { kind: 'stage', icon: 'theater_comedy', w: 4, h: 2 },
  { kind: 'buffet', icon: 'restaurant', w: 3, h: 0.8 },
  { kind: 'speaker', icon: 'speaker', w: 0.6, h: 0.6 },
  { kind: 'screen', icon: 'tv', w: 2.4, h: 0.25 },
  { kind: 'plant', icon: 'park', w: 0.8, h: 0.8 },
];

const RESIZABLE: PlanItemKind[] = ['zone', 'aisle', 'stage', 'buffet', 'screen'];
const NAMEABLE: PlanItemKind[] = ['zone', 'stage', 'buffet'];
/** نصف قطر منطقة الكراسي حول طاولة دائرية بدءاً من حافتها (يطابق حساب الكود للمخطط الأولي). */
const CHAIR_CLEARANCE = 0.45;
const CHAIR_OFFSET = 0.28;
const CHAIR_RADIUS = 0.19;
const SEAT_WIDTH = 0.6;
const MIN_SIZE = 0.3;
const HISTORY_LIMIT = 60;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * مخطط القاعة التفاعلي (SVG بالأمتار). الكود يحسب التوزيع الأولي (layoutRoom)، والمستخدم يعدّله:
 * سحب أي عنصر، تغيير حجم المناطق، تدوير، نسخ، حذف، إضافة طاولات ومسرح وبوفيه وسماعات وغيرها،
 * مع تراجع وإعادة. السعة وتداخل العناصر والخروج عن القاعة تُحسب مباشرة.
 * العناصر الخاصة بالتحرير تحمل data-html2canvas-ignore حتى لا تظهر في صورة التقرير.
 */
@Component({
  selector: 'app-floor-plan',
  imports: [TranslatePipe, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (plan(); as pl) {
      <div class="summary" role="group" [attr.aria-label]="'ai.floor.summary' | translate">
        <div class="tile" [class.ok]="enough()" [class.warn]="!enough()">
          <span class="k">{{ 'ai.floor.seatsLabel' | translate }}</span>
          <strong>{{ stats().seats }} <small>/ {{ guests() }}</small></strong>
          <span class="bar" aria-hidden="true"
            ><span [style.width.%]="fill()"></span
          ></span>
        </div>
        <div class="tile">
          <span class="k">{{ 'ai.floor.tablesLabel' | translate }}</span>
          <strong>{{ stats().tables }}</strong>
        </div>
        <div class="tile">
          <span class="k">{{ 'ai.floor.roomLabel' | translate }}</span>
          <strong dir="ltr">{{ pl.width }} × {{ pl.length }} m</strong>
        </div>
        <div class="tile">
          <span class="k">{{ 'ai.floor.areaLabel' | translate }}</span>
          <strong dir="ltr">{{ area() }} m²</strong>
        </div>
      </div>

      <ul class="zones">
        @for (z of zoneItems(); track z.id) {
          <li>
            <span class="dot" [attr.data-k]="z.zone"></span
            >{{ z.name ? z.name : ('ai.layout.zone.' + z.zone | translate) }} ·
            {{ shareOf(z) }}%
          </li>
        }
      </ul>

      <section class="planner">
        <div class="toolbar" data-html2canvas-ignore="true">
          <div class="group" role="group" [attr.aria-label]="'ai.floor.add' | translate">
            <span class="cap">{{ 'ai.floor.add' | translate }}</span>
            @for (p of palette; track p.kind) {
              <button type="button" class="chip-btn" (click)="add(p)">
                <mat-icon aria-hidden="true">{{ p.icon }}</mat-icon>
                {{ 'ai.floor.item.' + p.kind | translate }}
              </button>
            }
          </div>
          <div class="group tools" role="group" [attr.aria-label]="'ai.floor.tools' | translate">
            <button
              type="button"
              class="icon-btn"
              [disabled]="!canUndo()"
              (click)="undo()"
              [attr.aria-label]="'ai.floor.undo' | translate"
              [title]="'ai.floor.undo' | translate"
            >
              <mat-icon aria-hidden="true">undo</mat-icon>
            </button>
            <button
              type="button"
              class="icon-btn"
              [disabled]="!canRedo()"
              (click)="redo()"
              [attr.aria-label]="'ai.floor.redo' | translate"
              [title]="'ai.floor.redo' | translate"
            >
              <mat-icon aria-hidden="true">redo</mat-icon>
            </button>
            <button
              type="button"
              class="icon-btn"
              [class.on]="snap()"
              [attr.aria-pressed]="snap()"
              (click)="snap.set(!snap())"
              [attr.aria-label]="'ai.floor.snap' | translate"
              [title]="'ai.floor.snap' | translate"
            >
              <mat-icon aria-hidden="true">grid_on</mat-icon>
            </button>
            <button
              type="button"
              class="icon-btn"
              [disabled]="!edited()"
              (click)="reset()"
              [attr.aria-label]="'ai.floor.reset' | translate"
              [title]="'ai.floor.reset' | translate"
            >
              <mat-icon aria-hidden="true">restart_alt</mat-icon>
            </button>
          </div>
        </div>

        <figure class="floor">
          <svg
            #svg
            [attr.viewBox]="viewBox()"
            role="group"
            [attr.aria-label]="'ai.designer.floorPlan' | translate"
            (pointermove)="onMove($event)"
            (pointerup)="onUp($event)"
            (pointercancel)="onUp($event)"
          >
            <defs>
              <pattern id="plan-grid" width="1" height="1" patternUnits="userSpaceOnUse">
                <path d="M 1 0 L 0 0 0 1" class="grid-line" />
              </pattern>
            </defs>

            <rect
              class="floor-bg"
              x="0"
              y="0"
              [attr.width]="pl.width"
              [attr.height]="pl.length"
              (pointerdown)="select(null)"
            />
            <rect
              class="floor-grid"
              x="0"
              y="0"
              [attr.width]="pl.width"
              [attr.height]="pl.length"
              fill="url(#plan-grid)"
              pointer-events="none"
            />

            @for (it of view(); track it.id) {
              <g
                class="item"
                [attr.data-kind]="it.kind"
                [class.selected]="it.id === selectedId()"
                [class.bad]="it.bad"
                [attr.transform]="
                  'translate(' + it.cx + ' ' + it.cy + ') rotate(' + it.rot + ')'
                "
                tabindex="0"
                role="button"
                [attr.aria-label]="
                  (it.name ? it.name : it.zone ? ('ai.layout.zone.' + it.zone | translate) : ('ai.floor.item.' + it.kind | translate)) +
                  ' — ' + it.cx.toFixed(1) + ', ' + it.cy.toFixed(1)
                "
                [attr.aria-pressed]="it.id === selectedId()"
                (pointerdown)="onDown($event, it)"
                (keydown)="onKey($event, it)"
                (focus)="selectedId.set(it.id)"
              >
                @switch (it.kind) {
                  @case ('zone') {
                    <rect
                      class="zone"
                      [attr.data-k]="it.zone"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.2"
                    />
                  }
                  @case ('aisle') {
                    <rect
                      class="aisle"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.15"
                    />
                    <path
                      class="aisle-arrow"
                      [attr.d]="aisleArrow(it)"
                      pointer-events="none"
                    />
                  }
                  @case ('accessible') {
                    <rect
                      class="access"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.15"
                    />
                    <g class="access-icon" pointer-events="none">
                      <circle cx="0" cy="-0.38" r="0.14" />
                      <path d="M 0 -0.2 L 0 0.12 L 0.32 0.12 L 0.46 0.45 M 0 -0.05 L 0.28 -0.05" />
                      <path d="M -0.34 0.02 A 0.3 0.3 0 1 0 0.18 0.36" />
                    </g>
                  }
                  @case ('table') {
                    @for (c of it.chairs; track $index) {
                      <circle class="chair" [attr.cx]="c.x" [attr.cy]="c.y" [attr.r]="chairR" />
                    }
                    <circle class="table" cx="0" cy="0" [attr.r]="it.w / 2" />
                    <text
                      class="num"
                      [attr.font-size]="Math.min(0.7, it.w * 0.32)"
                      [attr.transform]="'rotate(' + -it.rot + ')'"
                      pointer-events="none"
                    >
                      {{ it.n }}
                    </text>
                  }
                  @case ('longTable') {
                    @for (c of it.chairs; track $index) {
                      <circle class="chair" [attr.cx]="c.x" [attr.cy]="c.y" [attr.r]="chairR" />
                    }
                    <rect
                      class="table"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.12"
                    />
                  }
                  @case ('stage') {
                    <rect
                      class="stage"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.12"
                    />
                    <path class="steps" [attr.d]="stepsPath(it)" pointer-events="none" />
                    <text
                      class="on-dark"
                      [attr.font-size]="fs()"
                      [attr.transform]="'rotate(' + -it.rot + ')'"
                      pointer-events="none"
                    >
                      {{ it.name ? it.name : ('ai.floor.item.stage' | translate) }}
                    </text>
                  }
                  @case ('buffet') {
                    <rect
                      class="buffet"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.1"
                    />
                    <path class="buffet-lines" [attr.d]="buffetPath(it)" pointer-events="none" />
                  }
                  @case ('speaker') {
                    <rect
                      class="speaker"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.08"
                    />
                    <circle class="speaker-cone" cx="0" cy="0" [attr.r]="it.w * 0.28" />
                    <circle class="speaker-dot" cx="0" cy="0" [attr.r]="it.w * 0.1" />
                  }
                  @case ('screen') {
                    <rect
                      class="screen"
                      [attr.x]="-it.w / 2"
                      [attr.y]="-it.h / 2"
                      [attr.width]="it.w"
                      [attr.height]="it.h"
                      rx="0.05"
                    />
                  }
                  @case ('plant') {
                    <circle class="plant" cx="0" cy="0" [attr.r]="it.w / 2" />
                    <circle class="plant-core" cx="0" cy="0" [attr.r]="it.w * 0.22" />
                  }
                }
                <title>
                  {{
                    it.name
                      ? it.name
                      : it.zone
                        ? ('ai.layout.zone.' + it.zone | translate)
                        : ('ai.floor.item.' + it.kind | translate)
                  }}
                </title>

                @if (it.id === selectedId()) {
                  <g class="selection" data-html2canvas-ignore="true">
                    <rect
                      class="sel-ring"
                      [attr.x]="-it.w / 2 - 0.12"
                      [attr.y]="-it.h / 2 - 0.12"
                      [attr.width]="it.w + 0.24"
                      [attr.height]="it.h + 0.24"
                      rx="0.2"
                      pointer-events="none"
                    />
                    @if (resizable(it)) {
                      <g
                        class="handle"
                        [attr.transform]="'translate(' + it.w / 2 + ' ' + it.h / 2 + ')'"
                        (pointerdown)="onResizeDown($event, it)"
                      >
                        <circle class="hit" r="0.6" />
                        <circle class="knob" r="0.26" />
                      </g>
                    }
                  </g>
                }
              </g>
            }

            <!-- أسماء المناطق فوق كل العناصر حتى لا يغطيها الممر -->
            @for (z of zoneViews(); track z.id) {
              <g
                class="chip-label"
                [attr.transform]="'translate(' + z.cx + ' ' + (z.cy + zoneLabelY(z)) + ')'"
                pointer-events="none"
              >
                <rect
                  [attr.x]="-chipW(zoneText(z)) / 2"
                  [attr.y]="-fs() * 0.85"
                  [attr.width]="chipW(zoneText(z))"
                  [attr.height]="fs() * 1.7"
                  [attr.rx]="fs() * 0.85"
                />
                <text [attr.font-size]="fs()">
                  {{ z.name ? z.name : ('ai.layout.zone.' + z.zone | translate) }}
                </text>
              </g>
            }

            <!-- الجدار وفتحة المدخل -->
            <rect
              class="outline"
              x="0"
              y="0"
              [attr.width]="pl.width"
              [attr.height]="pl.length"
              pointer-events="none"
            />
            <line
              class="door-gap"
              [attr.x1]="(pl.width - door()) / 2"
              [attr.x2]="(pl.width + door()) / 2"
              [attr.y1]="pl.length"
              [attr.y2]="pl.length"
              pointer-events="none"
            />
            <path class="door-swing" [attr.d]="doorPath()" pointer-events="none" />

            <!-- الأبعاد ومقياس الرسم -->
            <g class="dim" pointer-events="none">
              <path [attr.d]="'M 0 -0.9 L ' + pl.width + ' -0.9 M 0 -1.15 L 0 -0.65 M ' + pl.width + ' -1.15 L ' + pl.width + ' -0.65'" />
              <text class="dim-text" [attr.x]="pl.width / 2" y="-1.2" [attr.font-size]="fs() * 0.9">
                {{ pl.width }} m
              </text>
              <path [attr.d]="'M -0.9 0 L -0.9 ' + pl.length + ' M -1.15 0 L -0.65 0 M -1.15 ' + pl.length + ' L -0.65 ' + pl.length" />
              <text
                class="dim-text"
                [attr.transform]="'translate(-1.2 ' + pl.length / 2 + ') rotate(-90)'"
                [attr.font-size]="fs() * 0.9"
              >
                {{ pl.length }} m
              </text>
              <path [attr.d]="scalePath()" />
              <text
                class="dim-text start"
                x="0"
                [attr.y]="pl.length + 1.9"
                [attr.font-size]="fs() * 0.85"
              >
                {{ scaleM() }} m
              </text>
            </g>
            <text
              class="entrance"
              [attr.x]="pl.width / 2"
              [attr.y]="pl.length + 1.2"
              [attr.font-size]="fs()"
              pointer-events="none"
            >
              ▲ {{ 'ai.designer.entrance' | translate }}
            </text>
          </svg>
        </figure>

        <div class="inspector" data-html2canvas-ignore="true">
          @if (selected(); as s) {
            <div class="insp-head">
              <mat-icon aria-hidden="true">{{ iconOf(s.kind) }}</mat-icon>
              <strong>{{ s.zone ? ('ai.layout.zone.' + s.zone | translate) : ('ai.floor.item.' + s.kind | translate) }}</strong>
              @if (s.bad) {
                <span class="flag">{{ 'ai.floor.flagged' | translate }}</span>
              }
            </div>
            <div class="insp-fields">
              @if (nameable(s)) {
                <label>
                  <span>{{ 'ai.floor.name' | translate }}</span>
                  <input
                    type="text"
                    maxlength="40"
                    [value]="s.name ?? ''"
                    (change)="rename($any($event.target).value)"
                  />
                </label>
              }
              @if (resizable(s)) {
                <label>
                  <span>{{ 'ai.floor.width' | translate }} (m)</span>
                  <input
                    type="number"
                    min="0.3"
                    step="0.1"
                    [value]="s.w"
                    (change)="setSize('w', $any($event.target).value)"
                  />
                </label>
                <label>
                  <span>{{ 'ai.floor.height' | translate }} (m)</span>
                  <input
                    type="number"
                    min="0.3"
                    step="0.1"
                    [value]="s.h"
                    (change)="setSize('h', $any($event.target).value)"
                  />
                </label>
              }
            </div>
            <div class="insp-actions">
              @if (s.kind !== 'zone') {
                <button type="button" class="icon-btn" (click)="rotate(-90)" [attr.aria-label]="'ai.floor.rotateLeft' | translate" [title]="'ai.floor.rotateLeft' | translate">
                  <mat-icon aria-hidden="true">rotate_left</mat-icon>
                </button>
                <button type="button" class="icon-btn" (click)="rotate(90)" [attr.aria-label]="'ai.floor.rotateRight' | translate" [title]="'ai.floor.rotateRight' | translate">
                  <mat-icon aria-hidden="true">rotate_right</mat-icon>
                </button>
              }
              <button type="button" class="icon-btn" (click)="duplicate()" [attr.aria-label]="'ai.floor.duplicate' | translate" [title]="'ai.floor.duplicate' | translate">
                <mat-icon aria-hidden="true">content_copy</mat-icon>
              </button>
              <button type="button" class="icon-btn danger" (click)="remove()" [attr.aria-label]="'ai.floor.delete' | translate" [title]="'ai.floor.delete' | translate">
                <mat-icon aria-hidden="true">delete</mat-icon>
              </button>
            </div>
          } @else {
            <p class="hint">
              <mat-icon aria-hidden="true">touch_app</mat-icon>{{ 'ai.floor.hint' | translate }}
            </p>
          }
        </div>
      </section>

      <p [class]="enough() ? 'ok' : 'warn'" aria-live="polite">
        {{
          (enough() ? 'ai.designer.fits' : 'ai.designer.tooSmall')
            | translate: { tables: stats().tables, seats: stats().seats, guests: guests() }
        }}
      </p>
      @if (stats().overlaps) {
        <p class="warn" aria-live="polite">
          {{ 'ai.floor.overlaps' | translate: { count: stats().overlaps } }}
        </p>
      }
      @if (stats().outside) {
        <p class="warn" aria-live="polite">
          {{ 'ai.floor.outside' | translate: { count: stats().outside } }}
        </p>
      }
      <p class="muted small">
        {{
          'ai.designer.accessSummary'
            | translate: { width: aisleWidth(), count: accessibleCount() }
        }}
      </p>
      @if (accessibleCount() < pl.accessibleRequested) {
        <p class="warn">{{ 'ai.designer.accessShortage' | translate }}</p>
      }
      <p class="muted small">{{ 'ai.designer.planningOnly' | translate }}</p>
    } @else {
      <p class="muted">{{ 'ai.designer.enterDims' | translate }}</p>
    }
  `,
  styleUrl: './floor-plan.component.scss',
})
export class FloorPlanComponent {
  readonly zones = input.required<DesignZone[]>();
  readonly plan = input<RoomLayout | null>(null);
  /** عدد الضيوف الذي تُقارن به السعة. */
  readonly guests = input.required<number>();
  /** أرقام المخطط بعد كل تعديل. */
  readonly statsChange = output<PlanStats>();

  protected readonly Math = Math;
  protected readonly palette = PALETTE;
  protected readonly chairR = CHAIR_RADIUS;

  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('svg');
  protected readonly items = signal<PlanItem[]>([]);
  protected readonly selectedId = signal<number | null>(null);
  protected readonly snap = signal(true);
  private readonly past = signal<PlanItem[][]>([]);
  private readonly future = signal<PlanItem[][]>([]);
  private baseline: PlanItem[] = [];
  private nextId = 1;
  private drag: DragState | null = null;

  protected readonly canUndo = computed(() => this.past().length > 0);
  protected readonly canRedo = computed(() => this.future().length > 0);
  protected readonly edited = computed(
    () => JSON.stringify(this.items()) !== JSON.stringify(this.baseline),
  );

  constructor() {
    // مخطط جديد (تغيّرت الأبعاد أو الضيوف أو المناطق): نبدأ من توزيع الكود ونصفّر التراجع.
    effect(() => {
      const pl = this.plan();
      untracked(() => this.load(pl));
    });
    effect(() => {
      const s = this.stats();
      untracked(() => this.statsChange.emit(s));
    });
  }

  // ===== حالة مشتقة =====
  protected readonly view = computed<PlanView[]>(() => {
    const pl = this.plan();
    const list = this.items();
    if (!pl) return [];
    let n = 0;
    const views = list.map((it) => {
      const hasChairs = it.kind === 'table' || it.kind === 'longTable';
      return {
        ...it,
        cx: round2(it.x + it.w / 2),
        cy: round2(it.y + it.h / 2),
        chairs: hasChairs ? chairsOf(it) : [],
        seats: seatsOf(it),
        bad: false,
        n: it.kind === 'table' ? ++n : 0,
      } as PlanView;
    });
    const bad = new Set<number>();
    const solid = views.filter((v) => isSolid(v.kind));
    for (let i = 0; i < solid.length; i++) {
      if (outsideRoom(solid[i], pl)) bad.add(solid[i].id);
      for (let j = i + 1; j < solid.length; j++) {
        if (overlap(solid[i], solid[j])) {
          bad.add(solid[i].id);
          bad.add(solid[j].id);
        }
      }
    }
    return views.map((v) => (bad.has(v.id) ? { ...v, bad: true } : v));
  });

  protected readonly selected = computed(
    () => this.view().find((v) => v.id === this.selectedId()) ?? null,
  );

  protected readonly zoneItems = computed(() => this.items().filter((i) => i.kind === 'zone'));
  protected readonly zoneViews = computed(() => this.view().filter((v) => v.kind === 'zone'));

  protected readonly stats = computed<PlanStats>(() => {
    const pl = this.plan();
    const v = this.view();
    const solid = v.filter((x) => isSolid(x.kind));
    const bad = v.filter((x) => x.bad && isSolid(x.kind));
    return {
      seats: v.reduce((s, x) => s + x.seats, 0),
      tables: v.filter((x) => x.kind === 'table' || x.kind === 'longTable').length,
      guests: this.guests(),
      overlaps: pl
        ? bad.filter((x) => solid.some((o) => o.id !== x.id && overlap(x, o))).length
        : 0,
      outside: pl ? bad.filter((x) => outsideRoom(x, pl)).length : 0,
    };
  });

  protected readonly enough = computed(() => this.stats().seats >= this.guests());
  protected readonly fill = computed(() => {
    const g = this.guests();
    return g > 0 ? Math.min(100, Math.round((this.stats().seats / g) * 100)) : 0;
  });
  protected readonly area = computed(() => {
    const pl = this.plan();
    return pl ? Math.round(pl.width * pl.length) : 0;
  });
  protected readonly aisleWidth = computed(
    () => this.items().find((i) => i.kind === 'aisle')?.w ?? this.plan()?.aisle.w ?? 0,
  );
  protected readonly accessibleCount = computed(
    () => this.items().filter((i) => i.kind === 'accessible').length,
  );

  /** حجم الخط بالأمتار (المخطط كله بالأمتار فيتناسب مع حجم القاعة). */
  protected readonly fs = computed(() => {
    const pl = this.plan();
    return pl ? Math.max(0.5, Math.min(0.9, Math.min(pl.width, pl.length) * 0.045)) : 0.5;
  });
  protected readonly viewBox = computed(() => {
    const pl = this.plan();
    return pl ? `-1.9 -1.9 ${pl.width + 3.8} ${pl.length + 4.6}` : '0 0 10 10';
  });
  protected readonly door = computed(() => {
    const pl = this.plan();
    return pl ? Math.max(1, Math.min(2, pl.width / 5)) : 1;
  });
  protected readonly scaleM = computed(() => {
    const w = this.plan()?.width ?? 0;
    return w >= 30 ? 10 : w >= 12 ? 5 : 2;
  });

  // ===== رسم مساعد =====
  protected zoneText(it: PlanView): string {
    return it.name ?? it.zone ?? '';
  }
  protected chipW(text: string): number {
    return Math.max(2.2, text.length * this.fs() * 0.62 + this.fs() * 1.4);
  }
  protected zoneLabelY(it: PlanView): number {
    return it.h > this.fs() * 3.4 ? -it.h / 2 + this.fs() * 1.3 : 0;
  }
  protected doorPath(): string {
    const pl = this.plan();
    if (!pl) return '';
    const d = this.door();
    const x1 = (pl.width - d) / 2;
    return `M ${x1} ${pl.length - d} L ${x1} ${pl.length} M ${x1} ${pl.length - d} A ${d} ${d} 0 0 1 ${x1 + d} ${pl.length}`;
  }
  protected scalePath(): string {
    const pl = this.plan();
    if (!pl) return '';
    const s = this.scaleM();
    const y = pl.length + 1.5;
    return `M 0 ${y} L ${s} ${y} M 0 ${y - 0.2} L 0 ${y + 0.2} M ${s} ${y - 0.2} L ${s} ${y + 0.2}`;
  }
  protected aisleArrow(it: PlanView): string {
    const long = it.w >= it.h;
    const len = long ? it.w : it.h;
    const n = Math.max(1, Math.floor(len / 3));
    let d = '';
    for (let k = 0; k < n; k++) {
      const p = -len / 2 + (len / n) * (k + 0.5);
      d += long
        ? `M ${p - 0.25} -0.18 L ${p} 0 L ${p - 0.25} 0.18 `
        : `M -0.18 ${p - 0.25} L 0 ${p} L 0.18 ${p - 0.25} `;
    }
    return d;
  }
  protected stepsPath(it: PlanView): string {
    const y = it.h / 2;
    return `M ${-it.w / 2} ${y - 0.18} L ${it.w / 2} ${y - 0.18} M ${-it.w / 2} ${y - 0.36} L ${it.w / 2} ${y - 0.36}`;
  }
  protected buffetPath(it: PlanView): string {
    const n = Math.max(2, Math.floor(it.w / 0.5));
    let d = '';
    for (let k = 1; k < n; k++) {
      const x = -it.w / 2 + (it.w / n) * k;
      d += `M ${x} ${-it.h / 2 + 0.12} L ${x} ${it.h / 2 - 0.12} `;
    }
    return d;
  }
  protected shareOf(z: PlanItem): number {
    const pl = this.plan();
    return pl && pl.width * pl.length > 0 ? Math.round(((z.w * z.h) / (pl.width * pl.length)) * 100) : 0;
  }
  protected iconOf(kind: PlanItemKind): string {
    return PALETTE.find((p) => p.kind === kind)?.icon ?? (kind === 'zone' ? 'crop_square' : kind === 'aisle' ? 'swap_vert' : 'accessible');
  }
  protected resizable(it: PlanItem): boolean {
    return RESIZABLE.includes(it.kind);
  }
  protected nameable(it: PlanItem): boolean {
    return NAMEABLE.includes(it.kind);
  }

  // ===== التحميل والتاريخ =====
  private load(pl: RoomLayout | null): void {
    this.past.set([]);
    this.future.set([]);
    this.selectedId.set(null);
    this.nextId = 1;
    if (!pl) {
      this.items.set([]);
      this.baseline = [];
      return;
    }
    const list: PlanItem[] = [];
    for (const z of pl.zones) {
      list.push({
        id: this.nextId++,
        kind: 'zone',
        zone: z.kind,
        name: z.name === z.kind ? undefined : z.name,
        x: z.x,
        y: z.y,
        w: z.w,
        h: z.h,
        rot: 0,
      });
    }
    list.push({
      id: this.nextId++,
      kind: 'aisle',
      x: pl.aisle.x,
      y: pl.aisle.y,
      w: pl.aisle.w,
      h: pl.aisle.h,
      rot: 0,
    });
    for (const a of pl.accessible) {
      list.push({ id: this.nextId++, kind: 'accessible', x: a.x, y: a.y, w: a.w, h: a.h, rot: 0 });
    }
    for (const t of pl.tables) {
      list.push({
        id: this.nextId++,
        kind: 'table',
        x: round2(t.x - t.r),
        y: round2(t.y - t.r),
        w: t.r * 2,
        h: t.r * 2,
        rot: 0,
      });
    }
    this.items.set(list);
    this.baseline = list.map((i) => ({ ...i }));
  }

  private commit(next: PlanItem[]): void {
    this.past.update((p) => [...p.slice(-(HISTORY_LIMIT - 1)), this.items()]);
    this.future.set([]);
    this.items.set(next);
  }

  protected undo(): void {
    const p = this.past();
    if (!p.length) return;
    this.future.update((f) => [...f, this.items()]);
    this.items.set(p[p.length - 1]);
    this.past.set(p.slice(0, -1));
    this.keepSelection();
  }

  protected redo(): void {
    const f = this.future();
    if (!f.length) return;
    this.past.update((p) => [...p, this.items()]);
    this.items.set(f[f.length - 1]);
    this.future.set(f.slice(0, -1));
    this.keepSelection();
  }

  protected reset(): void {
    this.commit(this.baseline.map((i) => ({ ...i })));
    this.selectedId.set(null);
  }

  private keepSelection(): void {
    const id = this.selectedId();
    if (id !== null && !this.items().some((i) => i.id === id)) this.selectedId.set(null);
  }

  // ===== إجراءات العناصر =====
  protected select(id: number | null): void {
    this.selectedId.set(id);
  }

  protected add(p: { kind: PlanItemKind; w: number; h: number }): void {
    const pl = this.plan();
    if (!pl) return;
    const probe: PlanItem = { id: this.nextId++, kind: p.kind, x: 0, y: 0, w: p.w, h: p.h, rot: 0 };
    const spot = freeSpot(probe, this.items(), pl);
    const item: PlanItem = { ...probe, x: round2(spot.cx - p.w / 2), y: round2(spot.cy - p.h / 2) };
    this.commit([...this.items(), item]);
    this.selectedId.set(item.id);
  }

  protected duplicate(): void {
    const s = this.items().find((i) => i.id === this.selectedId());
    const pl = this.plan();
    if (!s || !pl) return;
    const probe: PlanItem = { ...s, id: this.nextId++ };
    // أقرب موضع فارغ للأصل، وإن لم يوجد فإزاحة بسيطة.
    const spot = freeSpot(probe, this.items(), pl, { cx: s.x + s.w / 2, cy: s.y + s.h / 2 });
    const copy: PlanItem = { ...probe, x: round2(spot.cx - s.w / 2), y: round2(spot.cy - s.h / 2) };
    this.commit([...this.items(), copy]);
    this.selectedId.set(copy.id);
  }

  protected remove(): void {
    const id = this.selectedId();
    if (id === null) return;
    this.commit(this.items().filter((i) => i.id !== id));
    this.selectedId.set(null);
  }

  protected rotate(deg: number): void {
    const id = this.selectedId();
    if (id === null) return;
    this.commit(
      this.items().map((i) => (i.id === id ? { ...i, rot: (((i.rot + deg) % 360) + 360) % 360 } : i)),
    );
  }

  protected rename(value: string): void {
    const id = this.selectedId();
    if (id === null) return;
    const name = value.trim();
    this.commit(this.items().map((i) => (i.id === id ? { ...i, name: name || undefined } : i)));
  }

  protected setSize(axis: 'w' | 'h', raw: string): void {
    const id = this.selectedId();
    const pl = this.plan();
    const v = Number(raw);
    if (id === null || !pl || !Number.isFinite(v)) return;
    const limit = axis === 'w' ? pl.width : pl.length;
    const size = Math.min(limit, Math.max(MIN_SIZE, round2(v)));
    this.commit(
      this.items().map((i) => {
        if (i.id !== id) return i;
        const next = { ...i, [axis]: size } as PlanItem;
        return this.clamp(next, pl);
      }),
    );
  }

  // ===== السحب بالمؤشر (فأرة ولمس) =====
  protected onDown(ev: PointerEvent, it: PlanView): void {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    ev.stopPropagation();
    this.selectedId.set(it.id);
    const p = this.toSvg(ev);
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
    this.drag = {
      mode: 'move',
      id: it.id,
      px: p.x,
      py: p.y,
      x0: it.x,
      y0: it.y,
      moved: false,
      snapshot: this.items(),
    };
  }

  protected onResizeDown(ev: PointerEvent, it: PlanView): void {
    ev.stopPropagation();
    ev.preventDefault();
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
    this.drag = {
      mode: 'resize',
      id: it.id,
      px: 0,
      py: 0,
      x0: it.x,
      y0: it.y,
      moved: false,
      snapshot: this.items(),
    };
  }

  protected onMove(ev: PointerEvent): void {
    const d = this.drag;
    const pl = this.plan();
    if (!d || !pl) return;
    const p = this.toSvg(ev);
    const step = this.step();
    const base = d.snapshot.find((i) => i.id === d.id);
    if (!base) return;
    if (d.mode === 'move') {
      const dx = p.x - d.px;
      const dy = p.y - d.py;
      if (!d.moved && Math.hypot(dx, dy) < 0.08) return;
      d.moved = true;
      const box = aabb(base);
      const nx0 = this.snapTo(box.x0 + dx, step);
      const ny0 = this.snapTo(box.y0 + dy, step);
      const w = box.x1 - box.x0;
      const h = box.y1 - box.y0;
      const cx = Math.min(pl.width - w / 2, Math.max(w / 2, nx0 + w / 2));
      const cy = Math.min(pl.length - h / 2, Math.max(h / 2, ny0 + h / 2));
      this.apply(d.id, { x: round2(cx - base.w / 2), y: round2(cy - base.h / 2) });
    } else {
      d.moved = true;
      // الزاوية المقابلة للمقبض ثابتة، والمقبض يتبع المؤشر (بعد التدوير).
      const rad = (base.rot * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const cx = base.x + base.w / 2;
      const cy = base.y + base.h / 2;
      const ax = cx + (-base.w / 2) * cos - (-base.h / 2) * sin;
      const ay = cy + (-base.w / 2) * sin + (-base.h / 2) * cos;
      const px = this.snapTo(p.x, step);
      const py = this.snapTo(p.y, step);
      const lx = (px - ax) * cos + (py - ay) * sin;
      const ly = -(px - ax) * sin + (py - ay) * cos;
      const nw = Math.max(MIN_SIZE, round2(lx));
      const nh = Math.max(MIN_SIZE, round2(ly));
      const ncx = ax + (nw / 2) * cos - (nh / 2) * sin;
      const ncy = ay + (nw / 2) * sin + (nh / 2) * cos;
      const next = this.clamp({ ...base, w: nw, h: nh, x: round2(ncx - nw / 2), y: round2(ncy - nh / 2) }, pl);
      this.apply(d.id, { w: next.w, h: next.h, x: next.x, y: next.y });
    }
  }

  protected onUp(ev: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    // تحريك واحد = خطوة تراجع واحدة.
    this.past.update((p) => [...p.slice(-(HISTORY_LIMIT - 1)), d.snapshot]);
    this.future.set([]);
    (ev.target as Element).releasePointerCapture?.(ev.pointerId);
  }

  // ===== لوحة المفاتيح =====
  protected onKey(ev: KeyboardEvent, it: PlanView): void {
    const pl = this.plan();
    if (!pl) return;
    const key = ev.key;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (arrows[key]) {
      ev.preventDefault();
      const unit = ev.shiftKey ? 1 : this.step() || 0.1;
      const base = this.items().find((i) => i.id === it.id);
      if (!base) return;
      const next = this.clamp(
        { ...base, x: round2(base.x + arrows[key][0] * unit), y: round2(base.y + arrows[key][1] * unit) },
        pl,
      );
      this.commit(this.items().map((i) => (i.id === it.id ? next : i)));
    } else if (key === 'Delete' || key === 'Backspace') {
      ev.preventDefault();
      this.selectedId.set(it.id);
      this.remove();
    } else if (key === 'r' || key === 'R') {
      if (it.kind !== 'zone') {
        this.selectedId.set(it.id);
        this.rotate(ev.shiftKey ? -90 : 90);
      }
    } else if (key === 'd' || key === 'D') {
      this.selectedId.set(it.id);
      this.duplicate();
    } else if (key === 'Escape') {
      this.selectedId.set(null);
    }
  }

  // ===== أدوات داخلية =====
  private step(): number {
    return this.snap() ? 0.25 : 0;
  }
  private snapTo(v: number, step: number): number {
    return step ? Math.round(v / step) * step : v;
  }
  /** يبقي عنصراً بطول `size` داخل الحد [0, limit] عند تغيير موضعه. */
  private fit(v: number, size: number, limit: number): number {
    return round2(Math.min(Math.max(0, limit - size), Math.max(0, v)));
  }
  private apply(id: number, patch: Partial<PlanItem>): void {
    this.items.update((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }
  /** يعيد العنصر داخل حدود القاعة (بعد تغيير حجم أو إزاحة). */
  private clamp(it: PlanItem, pl: RoomLayout): PlanItem {
    const swap = it.rot % 180 !== 0;
    const bw = swap ? it.h : it.w;
    const bh = swap ? it.w : it.h;
    const cx = Math.min(pl.width - bw / 2, Math.max(bw / 2, it.x + it.w / 2));
    const cy = Math.min(pl.length - bh / 2, Math.max(bh / 2, it.y + it.h / 2));
    return { ...it, x: round2(cx - it.w / 2), y: round2(cy - it.h / 2) };
  }
  private toSvg(ev: PointerEvent): { x: number; y: number } {
    const svg = this.svg()?.nativeElement;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }
}

interface DragState {
  mode: 'move' | 'resize';
  id: number;
  px: number;
  py: number;
  x0: number;
  y0: number;
  moved: boolean;
  snapshot: PlanItem[];
}

// ===== هندسة العناصر (دوال نقية) =====
/** العناصر الصلبة: تُكشف تداخلاتها (المناطق والممر تغطي الأرضية ولا تُعد عوائق). */
function isSolid(kind: PlanItemKind): boolean {
  return kind !== 'zone' && kind !== 'aisle';
}

function seatsOf(it: PlanItem): number {
  if (it.kind === 'table') return TABLE_SEATS;
  if (it.kind === 'longTable') return Math.max(2, Math.floor(Math.max(it.w, it.h) / SEAT_WIDTH) * 2);
  if (it.kind === 'accessible') return 1;
  return 0;
}

/** مواضع الكراسي حول العنصر في إحداثياته المحلية (قبل التدوير). */
function chairsOf(it: PlanItem): { x: number; y: number }[] {
  if (it.kind === 'table') {
    const r = it.w / 2 + CHAIR_OFFSET;
    return Array.from({ length: TABLE_SEATS }, (_, k) => {
      const a = ((k * 360) / TABLE_SEATS + 180 / TABLE_SEATS) * (Math.PI / 180);
      return { x: round2(r * Math.cos(a)), y: round2(r * Math.sin(a)) };
    });
  }
  const long = Math.max(it.w, it.h);
  const per = Math.max(1, Math.floor(long / SEAT_WIDTH));
  const gap = long / per;
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < per; k++) {
    const p = -long / 2 + gap * (k + 0.5);
    const off = it.h / 2 + CHAIR_OFFSET;
    out.push({ x: round2(p), y: round2(-off) }, { x: round2(p), y: round2(off) });
  }
  return out;
}

/** مستطيل العنصر بعد التدوير (التدوير مضاعفات 90° فالمستطيل محدّد بدقة). */
function aabb(it: PlanItem): { x0: number; y0: number; x1: number; y1: number } {
  const cx = it.x + it.w / 2;
  const cy = it.y + it.h / 2;
  const swap = it.rot % 180 !== 0;
  const hw = (swap ? it.h : it.w) / 2;
  const hh = (swap ? it.w : it.h) / 2;
  return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
}

/** بصمة العنصر للتصادم: الطاولة الدائرية بنطاق كراسيها، والباقي مستطيله. */
function footprint(it: PlanItem): { circle: boolean; cx: number; cy: number; r: number; box: ReturnType<typeof aabb> } {
  const cx = it.x + it.w / 2;
  const cy = it.y + it.h / 2;
  return { circle: it.kind === 'table', cx, cy, r: it.w / 2 + CHAIR_CLEARANCE, box: aabb(it) };
}

function overlap(a: PlanItem, b: PlanItem): boolean {
  const A = footprint(a);
  const B = footprint(b);
  const eps = 0.06;
  if (A.circle && B.circle) return Math.hypot(A.cx - B.cx, A.cy - B.cy) < A.r + B.r - eps;
  if (A.circle || B.circle) {
    const c = A.circle ? A : B;
    const r = A.circle ? B : A;
    const nx = Math.min(r.box.x1, Math.max(r.box.x0, c.cx));
    const ny = Math.min(r.box.y1, Math.max(r.box.y0, c.cy));
    return Math.hypot(c.cx - nx, c.cy - ny) < c.r - eps;
  }
  return (
    A.box.x0 < B.box.x1 - eps &&
    A.box.x1 > B.box.x0 + eps &&
    A.box.y0 < B.box.y1 - eps &&
    A.box.y1 > B.box.y0 + eps
  );
}

/**
 * أقرب موضع فارغ لمركز القاعة لعنصر جديد: لا يتداخل مع عنصر صلب ولا يخرج عن القاعة.
 * إن امتلأت القاعة يوضع في المركز (ويظهر تحذير التداخل).
 */
function freeSpot(
  probe: PlanItem,
  items: PlanItem[],
  pl: RoomLayout,
  near?: { cx: number; cy: number },
): { cx: number; cy: number } {
  const solid = items.filter((i) => isSolid(i.kind));
  const mid = near ?? { cx: pl.width / 2, cy: pl.length / 2 };
  const step = 0.5;
  const candidates: { cx: number; cy: number; d: number }[] = [];
  for (let cx = step; cx < pl.width; cx += step) {
    for (let cy = step; cy < pl.length; cy += step) {
      candidates.push({ cx, cy, d: Math.hypot(cx - mid.cx, cy - mid.cy) });
    }
  }
  candidates.sort((a, b) => a.d - b.d);
  for (const c of candidates) {
    const test: PlanItem = { ...probe, x: c.cx - probe.w / 2, y: c.cy - probe.h / 2 };
    if (outsideRoom(test, pl)) continue;
    if (solid.some((o) => overlap(test, o))) continue;
    return { cx: c.cx, cy: c.cy };
  }
  return mid;
}

function outsideRoom(it: PlanItem, pl: RoomLayout): boolean {
  const f = footprint(it);
  const pad = it.kind === 'table' || it.kind === 'longTable' ? CHAIR_OFFSET + CHAIR_RADIUS : 0;
  const eps = 0.03;
  return (
    f.box.x0 - pad < -eps ||
    f.box.y0 - pad < -eps ||
    f.box.x1 + pad > pl.width + eps ||
    f.box.y1 + pad > pl.length + eps
  );
}
