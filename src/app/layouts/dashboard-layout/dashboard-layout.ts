import { BreakpointObserver } from '@angular/cdk/layout';
import { AiSecretaryComponent } from '../../shared/components/ai-secretary/ai-secretary.component';
import { Component, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { Role } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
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

/** Shared layout for staff dashboards with role-based sidebar navigation. */
@Component({
  selector: 'app-dashboard-layout',
  imports: [
    AiSecretaryComponent,
    RouterOutlet,
    RouterLink,
    MatSidenavModule,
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
