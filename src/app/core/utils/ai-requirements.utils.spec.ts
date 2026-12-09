import { describe, expect, it } from 'vitest';
import { EventRequirement } from '../models';
import { appendRequirements } from './ai-requirements.utils';

describe('AI requirements transfer', () => {
  it('preserves existing paid links and skips duplicate or malformed suggestions', () => {
    const existing: EventRequirement = {
      id: 'existing',
      title: 'Chairs',
      categoryId: 'chairs',
      quantity: 10,
      status: 'Done',
      linkedType: 'rental',
      linkedId: 'paid',
    };
    const result = appendRequirements(
      [existing],
      [
        { title: ' chairs ', categoryId: 'chairs', quantity: 100 },
        { title: 'Lights', categoryId: 'lights', quantity: 2.2 },
        { title: 'bad', categoryId: '', quantity: 1 },
        { title: 'bad', categoryId: 'chairs', quantity: Infinity },
      ],
      () => 'new',
    );
    expect(result).toEqual([
      existing,
      { id: 'new', title: 'Lights', categoryId: 'lights', quantity: 2, status: 'Needed' },
    ]);
    expect(result[0]).toBe(existing);
    expect(
      appendRequirements(
        result,
        [{ title: 'Lights', categoryId: 'lights', quantity: 5 }],
        () => 'again',
      ),
    ).toEqual(result);
  });
});
