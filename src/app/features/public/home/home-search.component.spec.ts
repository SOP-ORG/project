import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { HomeSearchComponent } from './home-search.component';

async function submit(text: string) {
  TestBed.configureTestingModule({
    imports: [HomeSearchComponent],
    providers: [provideRouter([]), provideTranslateService()],
  });
  const fixture = TestBed.createComponent(HomeSearchComponent);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  fixture.detectChanges();
  await fixture.whenStable();
  const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.nativeElement
    .querySelector('form')
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  return navigate;
}
describe('home global search', () => {
  it('submits the trimmed Arabic query with special characters to the shared search page', async () => {
    const navigate = await submit('  صوت & إضاءة / ?  ');
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/search'], {
      queryParams: { q: 'صوت & إضاءة / ?' },
    });
  });
  it('opens all search results for a blank query', async () => {
    const navigate = await submit('   ');
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/search'], {});
  });
});
