import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SecretaryPickerService } from './secretary-picker.service';

afterEach(() => {
  TestBed.inject(SecretaryPickerService).clear();
  document.querySelector('main')?.remove();
  TestBed.resetTestingModule();
});

describe('secretary element picker', () => {
  it('captures selection without activating a button and omits form values', () => {
    const main = document.createElement('main');
    const card = document.createElement('article');
    card.innerHTML = '<h2>Revenue</h2><span>100 JOD</span><input value="private"><textarea>private note</textarea>';
    const button = document.createElement('button');
    button.textContent = 'Open report';
    main.append(card, button);
    document.body.append(main);
    const run = vi.fn();
    button.addEventListener('click', run);
    const picker = TestBed.inject(SecretaryPickerService);
    picker.start(vi.fn());
    button.click();
    expect(run).not.toHaveBeenCalled();
    expect(picker.selection()?.title).toBe('Open report');
    picker.start(vi.fn());
    card.click();
    expect(picker.selection()?.text).toContain('100 JOD');
    expect(picker.selection()?.text).not.toContain('private');
    expect(picker.selecting()).toBe(false);
  });

  it('cancels selection on Escape and removes event interception', () => {
    const main = document.createElement('main');
    const button = document.createElement('button');
    main.append(button);
    document.body.append(main);
    const run = vi.fn();
    button.addEventListener('click', run);
    const picker = TestBed.inject(SecretaryPickerService);
    picker.start(vi.fn());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    button.click();
    expect(run).toHaveBeenCalledOnce();
    expect(picker.selection()).toBeNull();
    expect(picker.selecting()).toBe(false);
  });
});
