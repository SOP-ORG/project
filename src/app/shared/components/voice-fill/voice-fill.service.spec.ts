import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import type { VoiceFillDirective, VoiceField } from './voice-fill.directive';
import { VoiceFillService } from './voice-fill.service';

function fakeForm(labels: string[]) {
  const applied: Record<string, unknown> = {};
  const fields: VoiceField[] = labels.map((label) => ({
    spec: { kind: 'text', label },
    apply: (v) => (applied[label] = v),
  }));
  return { form: { collect: () => fields } as unknown as VoiceFillDirective, applied };
}

describe('VoiceFillService', () => {
  function setup() {
    const formFill = vi.fn((_: string, specs: { label: string }[]) =>
      of(Object.fromEntries(specs.map((s, i) => [`f${i}`, s.label === 'Name' ? 'Gold chair' : null]))),
    );
    TestBed.configureTestingModule({ providers: [{ provide: AiFeaturesService, useValue: { formFill } }] });
    return { service: TestBed.inject(VoiceFillService), formFill };
  }

  it('fills the open form from what the user said, leaving unknown fields alone', async () => {
    const { service, formFill } = setup();
    const { form, applied } = fakeForm(['Name', 'Price']);
    service.register(form);
    expect(await firstValueFrom(service.fill('gold chair'))).toBe(1);
    expect(applied).toEqual({ Name: 'Gold chair' });
    expect(formFill).toHaveBeenCalled();
  });

  it('reports no form when none is open, and forgets forms that were destroyed', async () => {
    const { service } = setup();
    expect(await firstValueFrom(service.fill('x'))).toBe(-1);
    const { form } = fakeForm(['Name']);
    service.register(form);
    expect(service.active()).toBe(form);
    service.unregister(form);
    expect(service.active()).toBeNull();
  });
});
