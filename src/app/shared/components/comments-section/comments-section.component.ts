import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Comment } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import {
  buildCommentTree,
  COMMENT_MAX_LENGTH,
  CommentNode,
  CommentService,
  CommentTargetType,
  toggleLikeIn,
} from '../../../core/services/comment.service';
import { ToastService } from '../../../core/services/toast.service';
import { TimeAgoPipe } from '../../pipes/time-ago.pipe';

/**
 * التعليقات: لكل مستخدم مسجَّل تعليق ورد وإعجاب، والزائر يقرأ فقط. [الدليل §8]
 * فشل التحميل لا يوقف الصفحة: يظهر سطر «التعليقات غير متاحة».
 */
@Component({
  selector: 'app-comments-section',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    TimeAgoPipe,
  ],
  template: `
    <section class="comments" [attr.aria-labelledby]="'comments-' + targetId()">
      <h2 [id]="'comments-' + targetId()">
        {{ 'comments.title' | translate }}
        @if (total()) {
          <span class="muted">({{ total() }})</span>
        }
      </h2>

      @if (me()) {
        <form class="new" (ngSubmit)="post()">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
            <mat-label>{{ 'comments.placeholder' | translate }}</mat-label>
            <textarea matInput rows="2" [formControl]="text" [maxlength]="max"></textarea>
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="text.invalid || busy()">
            {{ 'comments.post' | translate }}
          </button>
        </form>
      } @else {
        <p class="muted">
          <a routerLink="/login">{{ 'comments.loginToComment' | translate }}</a>
        </p>
      }

      @if (failed()) {
        <p class="muted">{{ 'comments.unavailable' | translate }}</p>
      } @else {
        <ul class="list">
          @for (node of tree(); track node.comment.id) {
            <li>
              <ng-container
                *ngTemplateOutlet="item; context: { $implicit: node.comment, root: node.comment }"
              />
              @if (node.replies.length) {
                <ul class="replies">
                  @for (r of node.replies; track r.id) {
                    <li>
                      <ng-container
                        *ngTemplateOutlet="item; context: { $implicit: r, root: node.comment }"
                      />
                    </li>
                  }
                </ul>
              }
              @if (replyTo() === node.comment.id) {
                <form class="new reply" (ngSubmit)="post(node.comment.id)">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
                    <mat-label>{{ 'comments.replyPlaceholder' | translate }}</mat-label>
                    <textarea
                      matInput
                      rows="1"
                      [formControl]="replyText"
                      [maxlength]="max"
                    ></textarea>
                  </mat-form-field>
                  <button mat-flat-button type="submit" [disabled]="replyText.invalid || busy()">
                    {{ 'comments.reply' | translate }}
                  </button>
                  <button mat-button type="button" (click)="replyTo.set(null)">
                    {{ 'common.cancel' | translate }}
                  </button>
                </form>
              }
            </li>
          } @empty {
            <p class="muted empty-feedback">{{ 'comments.none' | translate }}</p>
          }
        </ul>
      }

      <ng-template #item let-c let-root="root">
        <div class="comment">
          <div class="head">
            <strong>{{ c.userName }}</strong>
            <span class="muted small">{{ c.createdAt | timeAgo }}</span>
          </div>
          <p>{{ c.text }}</p>
          <div class="actions">
            <button
              mat-button
              type="button"
              [disabled]="!me()"
              [class.liked]="liked(c)"
              [attr.aria-pressed]="liked(c)"
              (click)="like(c)"
            >
              <mat-icon>{{ liked(c) ? 'favorite' : 'favorite_border' }}</mat-icon>
              {{ c.likes?.length || 0 }}
            </button>
            @if (me()) {
              <button mat-button type="button" (click)="openReply(root.id)">
                <mat-icon>reply</mat-icon>{{ 'comments.reply' | translate }}
              </button>
            }
          </div>
        </div>
      </ng-template>
    </section>
  `,
  styles: `
    .new {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-block-end: 16px;
    }
    .grow {
      flex: 1;
    }
    .list,
    .replies {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 12px;
    }
    .replies {
      margin-block-start: 8px;
      padding-inline-start: 24px;
      border-inline-start: 2px solid var(--border);
    }
    .reply {
      margin: 8px 0 0;
      padding-inline-start: 24px;
    }
    .head {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }
    .comment p {
      margin: 4px 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      gap: 4px;
    }
    .liked mat-icon {
      color: var(--danger);
    }
    .small {
      font-size: 12px;
    }
    :host-context(.detail-page) {
      display: block;
      min-width: 0;
    }
    :host-context(.detail-page) h2 {
      margin: 0 0 20px;
      font-size: 22px;
      font-weight: 600;
    }
    :host-context(.detail-page) .new {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
      padding-block-end: 20px;
    }
    :host-context(.detail-page) .new > button {
      justify-self: end;
      min-width: 100px;
      min-height: 44px;
    }
    :host-context(.detail-page) .grow {
      width: 100%;
      min-width: 0;
    }
    :host-context(.detail-page) .comment {
      padding-block: 16px;
      border-block-end: 1px solid var(--border);
    }
    :host-context(.detail-page) .head {
      flex-wrap: wrap;
      justify-content: space-between;
    }
    :host-context(.detail-page) .comment p {
      margin-block: 10px;
      line-height: 1.8;
    }
    :host-context(.detail-page) .small {
      font-size: 13px;
    }
    :host-context(.detail-page) .replies {
      padding-inline-start: 16px;
    }
    :host-context(.detail-page) .reply {
      padding-inline-start: 0;
    }
    :host-context(.detail-page) .empty-feedback {
      margin: 0;
      padding: 20px;
      background: var(--primary-soft);
      border-radius: 12px;
      font-size: 15px;
    }
  `,
})
export class CommentsSectionComponent {
  private readonly auth = inject(AuthService);
  private readonly service = inject(CommentService);
  private readonly toast = inject(ToastService);

  readonly targetType = input.required<CommentTargetType>();
  readonly targetId = input.required<string>();

  protected readonly max = COMMENT_MAX_LENGTH;
  protected readonly me = computed(() => this.auth.currentUser());
  private readonly comments = signal<Comment[]>([]);
  protected readonly tree = computed<CommentNode[]>(() => buildCommentTree(this.comments()));
  protected readonly total = computed(() => this.comments().length);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly replyTo = signal<string | null>(null);

  private readonly validators = [
    Validators.required,
    Validators.pattern(/\S/),
    Validators.maxLength(COMMENT_MAX_LENGTH),
  ];
  protected readonly text = new FormControl('', { nonNullable: true, validators: this.validators });
  protected readonly replyText = new FormControl('', {
    nonNullable: true,
    validators: this.validators,
  });

  constructor() {
    effect(() => {
      const type = this.targetType();
      const id = this.targetId();
      untracked(() => this.load(type, id));
    });
  }

  protected liked(c: Comment): boolean {
    const id = this.me()?.id;
    return !!id && (c.likes ?? []).includes(id);
  }

  protected openReply(rootId: string): void {
    this.replyText.reset();
    this.replyTo.set(rootId);
  }

  protected post(parentId?: string): void {
    const user = this.me();
    const control = parentId ? this.replyText : this.text;
    if (!user || control.invalid) return;
    this.busy.set(true);
    this.service.add(user, this.targetType(), this.targetId(), control.value, parentId).subscribe({
      next: (c) => {
        this.comments.update((list) => [...list, c]);
        control.reset();
        this.replyTo.set(null);
        this.busy.set(false);
      },
      error: () => {
        this.busy.set(false);
        this.toast.error('comments.failed');
      },
    });
  }

  /** تحديث متفائل، ثم استبداله بالنسخة المحفوظة (أو التراجع عند الفشل). */
  protected like(c: Comment): void {
    const userId = this.me()?.id;
    if (!userId) return;
    const before = c.likes ?? [];
    this.replace({ ...c, likes: toggleLikeIn(before, userId) });
    this.service.toggleLike(c.id, userId).subscribe({
      next: (saved) => this.replace(saved),
      error: () => {
        this.replace({ ...c, likes: before });
        this.toast.error('comments.failed');
      },
    });
  }

  private replace(c: Comment): void {
    this.comments.update((list) => list.map((x) => (x.id === c.id ? c : x)));
  }

  private load(type: CommentTargetType, id: string): void {
    this.failed.set(false);
    this.service.forTarget(type, id).subscribe({
      next: (tree) => this.comments.set(tree.flatMap((n) => [n.comment, ...n.replies])),
      error: () => this.failed.set(true),
    });
  }
}
