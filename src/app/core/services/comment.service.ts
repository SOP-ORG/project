import { inject, Injectable } from '@angular/core';
import { map, Observable, throwError } from 'rxjs';
import { Comment, User } from '../models';
import { silentContext } from '../http/http-context';
import { nowIso } from '../utils/date.utils';
import { CommentsApiService } from './api';

export type CommentTargetType = Comment['targetType'];

export interface CommentNode {
  comment: Comment;
  replies: Comment[];
}

/** أقصى طول للتعليق. */
export const COMMENT_MAX_LENGTH = 1000;

/** شجرة بمستوى واحد: التعليقات الأحدث أولاً، والردود بترتيبها الزمني تحت تعليقها. */
export function buildCommentTree(list: Comment[]): CommentNode[] {
  const byTime = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const ids = new Set(list.map((c) => c.id));
  const roots = byTime.filter((c) => !c.parentId || !ids.has(c.parentId)); // رد يتيم يظهر كتعليق
  return roots
    .map((comment) => ({
      comment,
      replies: byTime.filter((c) => c.parentId === comment.id),
    }))
    .reverse();
}

/** يضيف userId إلى likes أو يحذفه. */
export function toggleLikeIn(likes: string[] | undefined, userId: string): string[] {
  const list = likes ?? [];
  return list.includes(userId) ? list.filter((id) => id !== userId) : [...list, userId];
}

/**
 * التعليقات مفتوحة لكل مستخدم مسجَّل: تعليق، ورد عبر parentId، وإعجاب عبر likes. [الدليل §8]
 * الرد على رد يُربط بالتعليق الأصلي، فالشجرة بمستوى واحد.
 */
@Injectable({ providedIn: 'root' })
export class CommentService {
  private readonly api = inject(CommentsApiService);

  forTarget(targetType: CommentTargetType, targetId: string): Observable<CommentNode[]> {
    // صامت: القسم يعرض «غير متاحة» بنفسه، دون Toast فوق صفحة المنتج.
    return this.api
      .getAll({ targetType, targetId }, { context: silentContext() })
      .pipe(map(buildCommentTree));
  }

  add(
    user: Pick<User, 'id' | 'fullName' | 'business'>,
    targetType: CommentTargetType,
    targetId: string,
    text: string,
    parentId?: string,
  ): Observable<Comment> {
    const clean = text.trim();
    if (!clean || clean.length > COMMENT_MAX_LENGTH) {
      return throwError(() => new Error('INVALID_COMMENT'));
    }
    return this.api.create({
      userId: user.id,
      userName: user.business?.name || user.fullName,
      targetType,
      targetId,
      ...(parentId ? { parentId } : {}),
      text: clean,
      likes: [],
      createdAt: nowIso(),
    });
  }

  /** الإعجاب يُحسب من النسخة الحالية على الخادم، فلا يضيع إعجاب مستخدم آخر. */
  toggleLike(commentId: string, userId: string): Observable<Comment> {
    const changes: Partial<Comment> = {};
    return this.api.patch(commentId, changes, (current) => {
      changes.likes = toggleLikeIn(current.likes, userId);
    });
  }
}
