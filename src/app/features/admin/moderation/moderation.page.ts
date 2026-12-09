import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, switchMap } from 'rxjs';
import { Comment, Review } from '../../../core/models';
import { ModerationService } from '../../../core/services/moderation.service';
import { ToastService } from '../../../core/services/toast.service';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';

type Tab = 'reviews' | 'comments';

/** الإشراف: حذف التقييمات والتعليقات المسيئة. [الدليل: ModerationPage] */
@Component({
  selector: 'app-moderation-page',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>{{ 'sidebar.moderation' | translate }}</h2>
      <mat-button-toggle-group [value]="tab()" (change)="tab.set($event.value)">
        <mat-button-toggle value="reviews"
          >{{ 'moderation.reviews' | translate }} ({{ reviews().length }})</mat-button-toggle
        >
        <mat-button-toggle value="comments"
          >{{ 'moderation.comments' | translate }} ({{ comments().length }})</mat-button-toggle
        >
      </mat-button-toggle-group>
    </header>

    @if (loaded()) {
      @if (tab() === 'reviews') {
        @for (r of reviews(); track r.id) {
          <article class="card">
            <div class="info">
              <h3>
                {{ '★'.repeat(r.rating) }}<span class="muted">{{ '★'.repeat(5 - r.rating) }}</span>
              </h3>
              <p class="desc">{{ r.comment || '—' }}</p>
              <p class="muted small">
                {{ 'moderation.target.' + r.targetType | translate }} #{{ r.targetId }} ·
                {{ r.createdAt | localDate }}
              </p>
            </div>
            <div class="side">
              <button
                mat-stroked-button
                class="danger"
                [disabled]="busyId() === r.id"
                (click)="deleteReview(r)"
              >
                <mat-icon>delete</mat-icon>{{ 'common.remove' | translate }}
              </button>
            </div>
          </article>
        } @empty {
          <app-empty-state icon="reviews" />
        }
      } @else {
        @for (c of comments(); track c.id) {
          <article class="card">
            <div class="info">
              <h3>{{ c.userName }}</h3>
              <p class="desc">{{ c.text }}</p>
              <p class="muted small">
                {{ 'moderation.target.' + c.targetType | translate }} #{{ c.targetId }} ·
                {{ c.createdAt | localDate }}
                @if (c.parentId) {
                  · {{ 'moderation.reply' | translate }}
                }
              </p>
            </div>
            <div class="side">
              <button
                mat-stroked-button
                class="danger"
                [disabled]="busyId() === c.id"
                (click)="deleteComment(c)"
              >
                <mat-icon>delete</mat-icon>{{ 'common.remove' | translate }}
              </button>
            </div>
          </article>
        } @empty {
          <app-empty-state icon="forum" />
        }
      }
    }
  `,
  styleUrl: '../../owner/owner-list.scss',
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
