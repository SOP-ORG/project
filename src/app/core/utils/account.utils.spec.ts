import { describe, expect, it } from 'vitest';
import {
  inWishlist,
  PHONE_PATTERN,
  removeAddress,
  toggleWishlistItem,
  upsertAddress,
} from './account.utils';

describe('account.utils', () => {
  it('toggleWishlistItem adds then removes without mutating', () => {
    const start = [{ itemType: 'service' as const, itemId: '1' }];
    const added = toggleWishlistItem(start, { itemType: 'product', itemId: '1' });
    expect(added).toHaveLength(2);
    expect(start).toHaveLength(1);
    expect(inWishlist(added, { itemType: 'product', itemId: '1' })).toBe(true);
    const removed = toggleWishlistItem(added, { itemType: 'product', itemId: '1' });
    expect(removed).toEqual(start);
    expect(toggleWishlistItem(undefined, { itemType: 'package', itemId: 'p' })).toHaveLength(1);
  });

  it('upsertAddress replaces by id or appends; removeAddress filters', () => {
    const a = { id: 'a', label: 'Home', city: 'Amman', street: 'X' };
    const list = upsertAddress([a], { ...a, city: 'Irbid' });
    expect(list).toEqual([{ ...a, city: 'Irbid' }]);
    expect(
      upsertAddress(list, { id: 'b', label: 'Hall', city: 'Zarqa', street: 'Y' }),
    ).toHaveLength(2);
    expect(removeAddress(list, 'a')).toEqual([]);
  });

  it('PHONE_PATTERN accepts common formats', () => {
    expect(PHONE_PATTERN.test('+962 79 123 4567')).toBe(true);
    expect(PHONE_PATTERN.test('0791234567')).toBe(true);
    expect(PHONE_PATTERN.test('abc')).toBe(false);
  });
});
