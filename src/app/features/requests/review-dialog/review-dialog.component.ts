import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { RequestKind } from '../../../core/models';
import {
  ReviewService,
  ReviewTarget,
  reviewTargetsOf,
} from '../../../core/services/review.service';
import { ToastService } from '../../../core/services/toast.service';
import { AnyRequest, flowErrorKey } from '../../../core/utils/request.utils';
import { StarRatingComponent } from '../../../shared/components/star-rating/star-rating.component';

export interface ReviewDialogData {
  kind: RequestKind;
  request: AnyRequest;
  customerId: string;
  /** اسم المنتج أو الخدمة كما في القائمة (للتأجير والحجز). */
  title: string;
}

interface Draft {
  target: ReviewTarget;
  rating: number;
  comment: string;
  done: boolean;
  busy: boolean;
}

/**
 * تقييم طلب مكتمل: كل منتج أو الخدمة، والنشاط التجاري. ما قيّمه العميل من قبل يظهر «تم».
 * [الدليل §8 + ملحق §12.1]
 */
@Component({
  selector: 'app-review-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    StarRatingComponent,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'reviews.dialogTitle' | translate }} #{{ data.request.id }}</h2>
    <mat-dialog-content>
      @for (d of drafts(); track d.target.targetType + d.target.targetId) {
        <div class="target" [class.done]="d.done">
          <h3>
            @if (d.target.targetType === 'business') {
              {{ 'reviews.business' | translate }}
            } @else {
              {{ d.target.name || data.title }}
            }
          </h3>
          @if (d.done) {
            <p class="ok"><mat-icon>check_circle</mat-icon>{{ 'reviews.thanks' | translate }}</p>
          } @else {
            <app-star-rating [(value)]="d.rating" />
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
              <mat-label>{{ 'reviews.comment' | translate }}</mat-label>
              <textarea matInput rows="2" maxlength="500" [(ngModel)]="d.comment"></textarea>
            </mat-form-field>
            <button mat-flat-button [disabled]="!d.rating || d.busy" (click)="submit(d)">
              {{ 'reviews.submit' | translate }}
            </button>
          }
        </div>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.close' | translate }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .target {
      padding-block: var(--space-3);
      border-block-end: 1px solid var(--border);
      display: grid;
      gap: var(--space-2);
      justify-items: start;
    }
    h3 {
      margin: 0;
      font-size: var(--fs-md);
    }
    .full {
      width: 100%;
    }
    .ok {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      color: var(--success);
    }
  `,
})
export class ReviewDialogComponent implements OnInit {
  protected readonly data = inject<ReviewDialogData>(MAT_DIALOG_DATA);
  private readonly reviews = inject(ReviewService);
  private readonly toast = inject(ToastService);

  protected readonly drafts = signal<Draft[]>([]);

  ngOnInit(): void {
    const targets = reviewTargetsOf(this.data.kind, this.data.request);
    this.drafts.set(
      targets.map((target) => ({ target, rating: 0, comment: '', done: false, busy: false })),
    );
    this.reviews.mineForSource(this.data.customerId, this.data.request.id).subscribe((existing) =>
      this.drafts.update((list) =>
        list.map((d) => ({
          ...d,
          done: existing.some(
            (r) => r.targetType === d.target.targetType && r.targetId === d.target.targetId,
          ),
        })),
      ),
    );
  }

  protected submit(d: Draft): void {
    this.patch(d, { busy: true });
    this.reviews
      .create(
        this.data.customerId,
        this.data.kind,
        this.data.request.id,
        d.target,
        d.rating,
        d.comment,
      )
      .subscribe({
        next: () => this.patch(d, { busy: false, done: true }),
        error: (err: unknown) => {
          this.patch(d, { busy: false, done: (err as Error)?.message === 'ALREADY_REVIEWED' });
          this.toast.error(flowErrorKey(err));
        },
      });
  }

  /** المسودات كائنات قابلة للتعديل (مربوطة بـ ngModel)، فنعدّلها ثم نُعلم الـ signal بنسخة جديدة. */
  private patch(d: Draft, changes: Partial<Draft>): void {
    Object.assign(d, changes);
    this.drafts.set([...this.drafts()]);
  }
}

export function openReviewDialog(dialog: MatDialog, data: ReviewDialogData): void {
  dialog.open(ReviewDialogComponent, { data, width: '520px' });
}
