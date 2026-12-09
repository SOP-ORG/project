import { describe, expect, it } from 'vitest';
import { commentThreadIds } from './moderation.service';

describe('commentThreadIds', () => {
  it('collects the root and all nested replies only', () => {
    const list = [
      { id: 'a' },
      { id: 'b', parentId: 'a' },
      { id: 'c', parentId: 'b' },
      { id: 'd', parentId: 'x' },
      { id: 'e' },
    ];
    expect(commentThreadIds(list, 'a')).toEqual(['a', 'b', 'c']);
    expect(commentThreadIds(list, 'e')).toEqual(['e']);
  });
});
