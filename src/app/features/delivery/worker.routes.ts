import { Routes } from '@angular/router';

/** لوحة عامل التوصيل (/worker): مهامه الحالية وسجل ما سلّمه. */
export const WORKER_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./worker-jobs.page').then((m) => m.WorkerJobsPage),
  },
  {
    path: 'history',
    data: { history: true },
    loadComponent: () => import('./worker-jobs.page').then((m) => m.WorkerJobsPage),
  },
  { path: '**', redirectTo: '' },
];
