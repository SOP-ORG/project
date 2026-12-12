import { describe, expect, it } from 'vitest';
import { lookToward } from './assistant-avatar.component';

describe('lookToward', () => {
  it('looks straight ahead when the pointer is on the center', () => {
    expect(lookToward(0, 0)).toEqual({ x: 0, y: 0, lean: 0 });
  });

  it('turns toward the pointer and stops growing far away', () => {
    expect(lookToward(110, 0)).toEqual({ x: 13, y: 0, lean: 4 });
    expect(lookToward(5000, 0)).toEqual({ x: 26, y: 0, lean: 8 });
    expect(lookToward(0, -5000)).toEqual({ x: 0, y: -18, lean: 0 });
  });
});
