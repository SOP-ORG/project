import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { CartService } from '../../../core/services/cart.service';
import { NotificationBellComponent } from '../notification-bell/notification-bell.component';
import {
  CurrencySwitcherComponent,
  LanguageSwitcherComponent,
  ThemeToggleComponent,
} from '../switchers/switchers';
import { UserMenuComponent } from '../user-menu/user-menu.component';

interface NavItem {
  path: string;
  label: string; // مفتاح ترجمة
  exact?: boolean;
}

/**
 * شريط التنقل العام (Rattiva): لوح الشعار المتصل بالشريط بميل ناعم، الروابط الرئيسية،
 * وأدوات المستخدم. يستعمل خدمات التطبيق الحالية (الدخول، السلة، اللغة، الثيم، العملة).
 * على الشاشات الصغيرة تُنقل الأدوات إلى لوحة قابلة للطي أسفل الشريط.
 */
@Component({
  selector: 'app-public-navbar',
  imports: [
    MatBadgeModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    NotificationBellComponent,
    CurrencySwitcherComponent,
    LanguageSwitcherComponent,
    ThemeToggleComponent,
    UserMenuComponent,
  ],
  templateUrl: './public-navbar.component.html',
  styleUrl: './public-navbar.component.scss',
})
export class PublicNavbarComponent {
  protected readonly auth = inject(AuthService);
  protected readonly cart = inject(CartService);
  private readonly router = inject(Router);

  protected readonly primary: NavItem[] = [
    { path: '/', label: 'nav.home', exact: true },
    { path: '/products', label: 'nav.products' },
  ];
  protected readonly services: NavItem[] = [
    { path: '/services', label: 'nav.services' },
    { path: '/venues', label: 'nav.venues' },
    { path: '/catering', label: 'nav.catering' },
  ];
  protected readonly secondary: NavItem[] = [
    { path: '/packages', label: 'nav.packages' },
    { path: '/businesses', label: 'nav.companies' },
    { path: '/about', label: 'nav.about' },
    { path: '/contact', label: 'nav.contact' },
  ];

  /** أقل من 1360px: الأدوات في اللوحة. */
  protected readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 1359px)')
      .pipe(map((s) => s.matches)),
    { initialValue: false },
  );
  protected readonly open = signal(false);
  protected readonly scrolled = signal(false);

  private readonly menuButton = viewChild('menuButton', { read: ElementRef<HTMLButtonElement> });
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.open.set(false));
  }

  @HostListener('window:scroll')
  protected onScroll(): void {
    const next = window.scrollY > 8;
    if (next !== this.scrolled()) this.scrolled.set(next);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open()) this.close(true);
  }

  protected toggle(): void {
    if (this.open()) {
      this.close(false);
      return;
    }
    this.open.set(true);
    queueMicrotask(() =>
      setTimeout(() =>
        this.panel()?.nativeElement.querySelector<HTMLElement>('a, button')?.focus(),
      ),
    );
  }

  protected close(restoreFocus: boolean): void {
    this.open.set(false);
    if (restoreFocus) this.menuButton()?.nativeElement.focus();
  }
}
