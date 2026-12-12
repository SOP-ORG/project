import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AccountService } from '../../../core/services/account.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { WishlistButtonComponent } from './wishlist-button.component';

describe('WishlistButtonComponent', () => {
  it('fills the heart before the server answers, and empties it again on failure', async () => {
    const request = new Subject<never>();
    const toggleWishlist = vi.fn(() => request);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 'u1', role: 'Customer', wishlist: [] }) },
        },
        { provide: AccountService, useValue: { toggleWishlist } },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(WishlistButtonComponent);
    fixture.componentRef.setInput('itemType', 'product');
    fixture.componentRef.setInput('itemId', 'p1');
    await fixture.whenStable();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');

    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.classList).toContain('like-pop');

    button.click();
    expect(toggleWishlist).toHaveBeenCalledOnce();

    request.error(new Error('offline'));
    await fixture.whenStable();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.classList).not.toContain('like-pop');
  });
});
