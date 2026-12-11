import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { ThinkingOrbComponent } from './thinking-orb.component';

describe('ThinkingOrbComponent', () => {
  it('reports that it finished once the answer is ready, even without a canvas', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ThinkingOrbComponent);
    const finished = vi.fn();
    fixture.componentInstance.finished.subscribe(finished);
    await fixture.whenStable();
    expect(finished).not.toHaveBeenCalled();

    fixture.componentRef.setInput('done', true);
    await fixture.whenStable();
    expect(finished).toHaveBeenCalledOnce();
  });
});
