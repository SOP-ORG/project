import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it } from 'vitest';
import { ConditionDraft } from '../../../core/utils/ai-condition.utils';
import { ReturnDialogComponent } from './return-dialog.component';

describe('AI assistance in equipment returns', () => {
  it('copies observations without choosing a damage grade or deducting a deposit', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: { rental: { deposit: 100, quantity: 1, endDate: '2099-01-01' } },
        },
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    const c = TestBed.runInInjectionContext(() => new ReturnDialogComponent()) as unknown as {
      appendConditionNotes(draft: ConditionDraft): void;
      notes: string;
      grade: () => string;
      preview: () => { damageDeduction: number };
    };
    c.notes = 'Owner observation';
    c.appendConditionNotes({
      condition: 'Fair',
      confidence: 'high',
      summary: 'Visible wear',
      defects: ['Scratch'],
    });
    expect(c.notes).toBe('Owner observation\nVisible wear\nScratch');
    expect(c.grade()).toBe('none');
    expect(c.preview().damageDeduction).toBe(0);
  });
});
