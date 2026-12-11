import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { filter, switchMap } from 'rxjs';
import { Comment, Review } from '../../../core/models';
import { LanguageService } from '../../../core/services/language.service';
import { ModerationService } from '../../../core/services/moderation.service';
import { ToastService } from '../../../core/services/toast.service';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import {
  KitHeroComponent,
  KitKpi,
  KitOption,
  KitSegmentedComponent,
} from '../../../shared/admin-kit';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';

type Tab = 'reviews' | 'comments';

/** الإشراف: حذف التقييمات والتعليقات المسيئة. [الدليل: ModerationPage] */
@Component({
  selector: 'app-moderation-page',
  imports: [
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    EmptyStateComponent,
    KitHeroComponent,
    KitSegmentedComponent,
  ],
  template: `
    <app-kit-hero
      [title]="'sidebar.moderation' | translate"
      [subtitle]="'moderation.subtitle' | translate"
      [kpis]="kpis()"
    />

    <div class="bar">
      <app-kit-segmented
        [options]="options()"
        [value]="tab()"
        (valueChange)="tab.set($any($event))"
      />
    </div>

    @if (loaded()) {
      <div class="kit-grid">
        @if (tab() === 'reviews') {
          @for (r of reviews(); track r.id) {
            <article class="kit-card kit-glass" [class.kit-attn]="r.rating <= 2">
              <header class="top">
                <span class="stars" [attr.aria-label]="(r.rating || 0) + ' / 5'">
                  {{ '★'.repeat(r.rating || 0)
                  }}<span class="off">{{ '★'.repeat(5 - (r.rating || 0)) }}</span>
                </span>
                <span class="kit-pill">{{
                  'moderation.target.' + (r.targetType || 'unknown') | translate
                }}</span>
              </header>
              <p class="text">{{ r.comment || '—' }}</p>
              <footer>
                <span class="meta"
                  ><span><mat-icon aria-hidden="true">tag</mat-icon>{{ r.targetId }}</span>
                  <span
                    ><mat-icon aria-hidden="true">calendar_month</mat-icon
                    >{{ r.createdAt | localDate }}</span
                  ></span
                >
                <button
                  type="button"
                  class="kit-btn danger"
                  [disabled]="busyId() === r.id"
                  (click)="deleteReview(r)"
                >
                  <mat-icon>delete</mat-icon>{{ 'common.remove' | translate }}
                </button>
              </footer>
            </article>
          } @empty {
            <app-empty-state icon="reviews" />
          }
        } @else {
          @for (c of comments(); track c.id) {
            <article class="kit-card kit-glass">
              <header class="top">
                <span class="kit-avatar kit-tint kit-t-info">{{
                  c.userName.slice(0, 2).toUpperCase()
                }}</span>
                <h3>{{ c.userName }}</h3>
                <span class="kit-pill">{{ 'moderation.target.' + c.targetType | translate }}</span>
              </header>
              <p class="text">{{ c.text }}</p>
              <footer>
                <span class="meta"
                  ><span><mat-icon aria-hidden="true">tag</mat-icon>{{ c.targetId }}</span>
                  <span
                    ><mat-icon aria-hidden="true">calendar_month</mat-icon
                    >{{ c.createdAt | localDate }}</span
                  >
                  @if (c.parentId) {
                    <span
                      ><mat-icon aria-hidden="true">reply</mat-icon
                      >{{ 'moderation.reply' | translate }}</span
                    >
                  }
                </span>
                <button
                  type="button"
                  class="kit-btn danger"
                  [disabled]="busyId() === c.id"
                  (click)="deleteComment(c)"
                >
                  <mat-icon>delete</mat-icon>{{ 'common.remove' | translate }}
                </button>
              </footer>
            </article>
          } @empty {
            <app-empty-state icon="forum" />
          }
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .top h3 {
      flex: 1;
    }
    .stars {
      color: var(--accent);
      font-size: 1.25rem;
      letter-spacing: 2px;
    }
    .off {
      color: var(--border);
    }
    .text {
      color: var(--text);
      line-height: 1.8;
      overflow-wrap: anywhere;
    }
    footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
  `,
})
export class ModerationPage implements OnInit {
  private readonly moderation = inject(ModerationService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly tab = signal<Tab>('reviews');
  protected readonly reviews = signal<Review[]>([]);
  protected readonly comments = signal<Comment[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly options = computed<KitOption[]>(() => {
    this.language.lang();
    return [
      {
        value: 'reviews',
        label: this.translate.instant('moderation.reviews'),
        icon: 'reviews',
        badge: this.reviews().length,
      },
      {
        value: 'comments',
        label: this.translate.instant('moderation.comments'),
        icon: 'forum',
        badge: this.comments().length,
      },
    ];
  });

  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang();
    const t = (k: string) => this.translate.instant(k);
    const rs = this.reviews();
    // سجلات ناقصة بلا تقييم (بيانات تجريبية) تبقى قابلة للحذف ولا تدخل المتوسط.
    const rated = rs.filter((r) => Number.isFinite(r.rating));
    const avg = rated.length
      ? (rated.reduce((n, r) => n + r.rating, 0) / rated.length).toFixed(1)
      : '—';
    return [
      { label: t('moderation.reviews'), icon: 'reviews', tone: 'kit-t-accent', value: rs.length },
      {
        label: t('moderation.comments'),
        icon: 'forum',
        tone: 'kit-t-info',
        value: this.comments().length,
      },
      { label: t('moderation.avgRating'), icon: 'star', tone: 'kit-t-warn', value: avg },
      {
        label: t('moderation.lowRated'),
        icon: 'sentiment_dissatisfied',
        tone: 'kit-t-danger',
        value: rs.filter((r) => r.rating <= 2).length,
      },
    ];
  });

  ngOnInit(): void {
    this.moderation.reviews().subscribe((list) => {
      this.reviews.set(list);
      this.loaded.set(true);
    });
    this.moderation.comments().subscribe((list) => this.comments.set(list));
  }

  protected deleteReview(r: Review): void {
    this.confirm('moderation.deleteReviewMsg')
      .pipe(
        switchMap(() => {
          this.busyId.set(r.id);
          return this.moderation.deleteReview(r);
        }),
      )
      .subscribe({
        next: () => {
          this.reviews.update((l) => l.filter((x) => x.id !== r.id));
          this.busyId.set(null);
          this.toast.success('moderation.deleted');
        },
        error: () => {
          this.busyId.set(null);
          this.toast.error('errors.generic');
        },
      });
  }

  protected deleteComment(c: Comment): void {
    this.confirm('moderation.deleteCommentMsg')
      .pipe(
        switchMap(() => {
          this.busyId.set(c.id);
          return this.moderation.deleteComment(c, this.comments());
        }),
      )
      .subscribe({
        next: (ids) => {
          this.comments.update((l) => l.filter((x) => !ids.includes(x.id)));
          this.busyId.set(null);
          this.toast.success('moderation.deleted');
        },
        error: () => {
          this.busyId.set(null);
          this.toast.error('errors.generic');
        },
      });
  }

  private confirm(message: string) {
    return openConfirmDialog(this.dialog, {
      title: 'moderation.deleteTitle',
      message,
      confirmText: 'common.remove',
      danger: true,
    }).pipe(filter(Boolean));
  }
}
