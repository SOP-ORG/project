import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { Role } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { LanguageService } from '../../core/services/language.service';
import { SidebarComponent } from '../../shared/components/sidebar/sidebar.component';
import {
  CurrencySwitcherComponent,
  LanguageSwitcherComponent,
  ThemeToggleComponent,
} from '../../shared/components/switchers/switchers';
import { NotificationBellComponent } from '../../shared/components/notification-bell/notification-bell.component';
import { UserMenuComponent } from '../../shared/components/user-menu/user-menu.component';

const PANEL_TITLE: Partial<Record<Role, string>> = {
  Company: 'sidebar.companyPanel',
  ServiceProvider: 'sidebar.providerPanel',
  DeliveryCompany: 'sidebar.deliveryPanel',
  DeliveryWorker: 'sidebar.workerPanel',
  Admin: 'sidebar.adminPanel',
};

/** قالب لوحات الشركة والمزوّد والأدمن: Sidebar حسب الدور + Topbar. */
@Component({
  selector: 'app-dashboard-layout',
  imports: [
    RouterOutlet,
    RouterLink,
    MatSidenavModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    SidebarComponent,
    LanguageSwitcherComponent,
    CurrencySwitcherComponent,
    ThemeToggleComponent,
    UserMenuComponent,
    NotificationBellComponent,
  ],
  templateUrl: './dashboard-layout.html',
  styleUrl: './dashboard-layout.scss',
})
export class DashboardLayout {
  protected readonly auth = inject(AuthService);
  protected readonly language = inject(LanguageService);
  private readonly sidenav = viewChild.required(MatSidenav);

  protected readonly isMobile = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 960px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  protected readonly panelTitle = computed(
    () => PANEL_TITLE[this.auth.role() ?? 'Customer'] ?? 'nav.dashboard',
  );

  constructor() {
    // على الهاتف تُغلق القائمة بعد اختيار صفحة.
    inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => {
        if (this.isMobile()) void this.sidenav().close();
      });
  }

  protected toggleSidebar(): void {
    void this.sidenav().toggle();
  }
}
