import { Route, Routes } from '@angular/router';
import { customerGuards } from '../../core/guards/auth.guards';

/** أدوات الذكاء الاصطناعي للعميل: auth + status + Customer. [الدليل] */
const customer = (owner?: number): Partial<Route> => ({
  canActivate: customerGuards,
  data: { ...(owner ? { owner } : {}), roles: ['Customer'] },
});

/** مسارات /ai داخل PublicLayout. */
export const AI_ROUTES: Routes = [
  {
    path: 'ai',
    pathMatch: 'full',
    ...customer(),
    loadComponent: () => import('./ai-hub.page').then((m) => m.AiHubPage),
  },
  {
    path: 'ai/risk',
    ...customer(7),
    loadComponent: () => import('./risk-planner.page').then((m) => m.RiskPlannerPage),
  },
  {
    path: 'ai/sustainability',
    ...customer(7),
    loadComponent: () => import('./sustainability.page').then((m) => m.SustainabilityPage),
  },
  {
    path: 'ai/layout',
    ...customer(4),
    loadComponent: () => import('./layout-optimizer.page').then((m) => m.LayoutOptimizerPage),
  },
  {
    path: 'ai/availability',
    ...customer(4),
    loadComponent: () => import('./availability.page').then((m) => m.AvailabilityPage),
  },
  {
    path: 'ai/designer',
    ...customer(4),
    loadComponent: () => import('./designer.page').then((m) => m.DesignerPage),
  },
  {
    path: 'ai/room-scanner',
    ...customer(4),
    loadComponent: () => import('./room-scanner.page').then((m) => m.RoomScannerPage),
  },
  {
    path: 'ai/budget',
    ...customer(4),
    loadComponent: () => import('./budget-planner.page').then((m) => m.BudgetPlannerPage),
  },
  {
    path: 'ai/visual-search',
    ...customer(2),
    loadComponent: () => import('./visual-search.page').then((m) => m.VisualSearchPage),
  },
  {
    path: 'ai/rent-or-buy',
    ...customer(3),
    loadComponent: () => import('./rent-or-buy.page').then((m) => m.RentOrBuyPage),
  },
  {
    path: 'ai/contract',
    ...customer(7),
    loadComponent: () => import('./contract-analyzer.page').then((m) => m.ContractAnalyzerPage),
  },
  {
    path: 'ai/analyzer',
    ...customer(7),
    loadComponent: () => import('./event-analyzer.page').then((m) => m.EventAnalyzerPage),
  },
];
