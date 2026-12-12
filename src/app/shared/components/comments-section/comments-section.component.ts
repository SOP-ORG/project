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
  styleUrl: '../feedback.scss',
  template: `
    <section [attr.aria-labelledby]="'comments-' + targetId()">
      <header class="fb-head">
        <span class="fb-icon"><mat-icon>forum</mat-icon></span>
        <h2 [id]="'comments-' + targetId()">{{ 'comments.title' | translate }}</h2>
        @if (total()) {
          <span class="count">{{ total() }}</span>
        }
      </header>

      @if (me(); as u) {
        <form class="new" (submit)="$event.preventDefault(); post()">
          <span class="avatar">{{ u.fullName.charAt(0) }}</span>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
            <mat-label>{{ 'comments.placeholder' | translate }}</mat-label>
            <textarea matInput rows="2" [formControl]="text" [maxlength]="max"></textarea>
            <mat-hint align="end">{{ text.value.length }} / {{ max }}</mat-hint>
          </mat-form-field>
          <button mat-flat-button type="submit" class="send" [disabled]="text.invalid || busy()">
            <mat-icon class="flip">send</mat-icon>{{ 'comments.post' | translate }}
          </button>
        </form>
      } @else {
        <div class="login">
          <mat-icon>lock_person</mat-icon>
          <span>{{ 'comments.beFirst' | translate }}</span>
          <a mat-stroked-button routerLink="/login">{{ 'comments.loginToComment' | translate }}</a>
        </div>
      }

      @if (failed()) {
        <div class="fb-empty">
          <mat-icon>cloud_off</mat-icon><span>{{ 'comments.unavailable' | translate }}</span>
        </div>
      } @else {
        <ul class="list">
          @for (node of tree(); track node.comment.id) {
            <li>
              <ng-container
                *ngTemplateOutlet="item; context: { $implicit: node.comment, root: node.comment }"
              />
              @if (node.replies.length || replyTo() === node.comment.id) {
                <ul class="replies">
                  @for (r of node.replies; track r.id) {
                    <li>
                      <ng-container
                        *ngTemplateOutlet="
                          item;
                          context: { $implicit: r, root: node.comment, sm: true }
                        "
                      />
                    </li>
                  }
                  @if (replyTo() === node.comment.id) {
                    <li>
                      <form
                        class="new reply"
                        (submit)="$event.preventDefault(); post(node.comment.id)"
                      >
                        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
                          <mat-label>{{ 'comments.replyPlaceholder' | translate }}</mat-label>
                          <textarea
                            matInput
                            rows="1"
                            [formControl]="replyText"
                            [maxlength]="max"
                          ></textarea>
                        </mat-form-field>
                        <div class="reply-actions">
                          <button mat-button type="button" (click)="replyTo.set(null)">
                            {{ 'common.cancel' | translate }}
                          </button>
                          <button
                            mat-flat-button
                            type="submit"
                            [disabled]="replyText.invalid || busy()"
                          >
                            {{ 'comments.reply' | translate }}
                          </button>
                        </div>
                      </form>
                    </li>
                  }
                </ul>
              }
            </li>
          } @empty {
            <li class="fb-empty">
              <mat-icon>chat_bubble_outline</mat-icon><span>{{ 'comments.none' | translate }}</span>
            </li>
          }
        </ul>
      }

      <ng-template #item let-c let-root="root" let-sm="sm">
        <article class="comment">
          <span class="avatar" [class.sm]="sm">{{ c.userName?.charAt(0) || '؟' }}</span>
          <div class="main">
            <div class="bubble">
              <div class="head">
                <strong>{{ c.userName }}</strong>
                <span class="time">{{ c.createdAt | timeAgo }}</span>
              </div>
              <p>{{ c.text }}</p>
            </div>
            <div class="actions">
              <button
                type="button"
                class="act like-toggle"
                [disabled]="!me()"
                [class.liked]="liked(c)"
                [class.like-pop]="popped() === c.id"
                [class.like-drop]="dropped() === c.id"
                [attr.aria-pressed]="liked(c)"
                (click)="like(c)"
              >
                <mat-icon [class.fill]="liked(c)">favorite</mat-icon>
                {{ c.likes?.length || 0 }}
              </button>
              @if (me()) {
                <button type="button" class="act" (click)="openReply(root.id)">
                  <mat-icon>reply</mat-icon>{{ 'comments.reply' | translate }}
                </button>
              }
            </div>
          </div>
        </article>
      </ng-template>
    </section>
  `,
  styles: `
    .new {
      display: flex;
      align-items: flex-start;
      gap: var(--space-3);
      margin-block-end: var(--space-5);
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .send {
      height: 44px;
      margin-block-start: 6px;
    }
    .send mat-icon {
      margin-inline-end: var(--space-1);
    }
    .login {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-3);
      margin-block-end: var(--space-5);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius);
      background: var(--primary-soft);
      color: var(--accent-strong);
      font-size: var(--fs-sm);
    }
    .login span {
      flex: 1 1 160px;
    }
    .list,
    .replies {
      display: grid;
      gap: var(--space-4);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* خيط الردود: خط عمودي يربطها بالتعليق الأصلي */
    .replies {
      gap: var(--space-3);
      margin-block-start: var(--space-3);
      margin-inline-start: 19px;
      padding-inline-start: var(--space-5);
      border-inline-start: 2px solid var(--border);
    }
    .reply {
      flex-wrap: wrap;
      margin: 0;
    }
    .reply-actions {
      display: flex;
      gap: var(--space-2);
      margin-inline-start: auto;
    }
    .comment {
      display: flex;
      gap: var(--space-3);
    }
    .main {
      flex: 1;
      min-width: 0;
    }
    .bubble {
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      border-start-start-radius: 4px;
      background: var(--surface-strong);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0 var(--space-2);
    }
    .head strong {
      font-size: var(--fs-sm);
    }
    .time {
      color: var(--muted);
      font-size: var(--fs-2xs);
    }
    .comment p {
      margin: var(--space-1) 0 0;
      font-size: var(--fs-sm);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      gap: var(--space-1);
      margin-block-start: var(--space-1);
      padding-inline-start: var(--space-2);
    }
    .act {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 28px;
      padding-inline: var(--space-2);
      border: 0;
      border-radius: 999px;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: var(--fs-xs);
      font-weight: 600;
      cursor: pointer;
    }
    .act:hover:not(:disabled) {
      background: var(--neutral-soft);
      color: var(--text);
    }
    .act:disabled {
      cursor: default;
    }
    .act mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    .liked {
      color: var(--danger);
    }
    /* على عرض المكوّن لا الشاشة: في صفحة التفاصيل يكون عموداً ضيقاً على شاشة واسعة */
    @container (max-width: 480px) {
      .new {
        flex-wrap: wrap;
      }
      .new > .avatar {
        display: none;
      }
      .send {
        width: 100%;
        margin: 0;
      }
      .replies {
        margin-inline-start: var(--space-2);
        padding-inline-start: var(--space-3);
      }
    }
    /* داخل صفحة التفاصيل الجديدة (عمود في شبكة): لا يتجاوز عرض العمود */
    :host-context(.detail-page) {
      display: block;
      min-width: 0;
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

  /** التعليق الذي أعجب به المستخدم للتو (لتشغيل الحركة). */
  protected readonly popped = signal<string | null>(null);
  protected readonly dropped = signal<string | null>(null);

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
    const wasLiked = this.liked(c);
    this.popped.set(wasLiked ? null : c.id);
    this.dropped.set(wasLiked ? c.id : null);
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
