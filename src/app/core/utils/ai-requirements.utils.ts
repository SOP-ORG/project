import { EventRequirement } from '../models';

export interface RequirementDraft {
  title: string;
  categoryId: string;
  quantity: number;
  item?: EventRequirement['item'];
}

/** Append new needs only; preserve linked requests, quantities and existing progress. */
export function appendRequirements(
  current: EventRequirement[],
  draft: RequirementDraft[],
  id: () => string,
): EventRequirement[] {
  const key = (q: RequirementDraft) => `${q.categoryId}:${q.title.trim().toLocaleLowerCase()}`;
  const seen = new Set(current.map(key));
  const added: EventRequirement[] = [];
  for (const q of draft.slice(0, 10)) {
    if (
      !q.title?.trim() ||
      !q.categoryId ||
      !Number.isFinite(q.quantity) ||
      q.quantity < 1 ||
      seen.has(key(q))
    )
      continue;
    seen.add(key(q));
    added.push({
      id: id(),
      title: q.title.trim().slice(0, 100),
      categoryId: q.categoryId,
      quantity: Math.min(10000, Math.round(q.quantity)),
      status: 'Needed',
      ...(q.item ? { item: q.item } : {}),
    });
  }
  return [...current, ...added];
}
