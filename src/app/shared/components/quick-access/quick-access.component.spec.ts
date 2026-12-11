import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { QuickAccessComponent } from './quick-access.component';

describe('quick access', () => {
  it('links to the role pages without the dashboard itself', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(QuickAccessComponent);
    fixture.componentRef.setInput('role', 'DeliveryCompany');
    await fixture.whenStable();
    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/delivery/requests',
      '/delivery/workers',
      '/delivery/zones',
      '/delivery/profile',
    ]);
  });
});
