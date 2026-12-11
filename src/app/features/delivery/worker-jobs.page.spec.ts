import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { DeliveryService } from '../../core/services/delivery.service';
import { ToastService } from '../../core/services/toast.service';
import { WorkerJobsPage } from './worker-jobs.page';

describe('worker jobs page', () => {
  it('summarises the jobs and lists the recently completed ones', async () => {
    const done = {
      id: '1',
      status: 'Delivered',
      purpose: 'delivery',
      city: 'amman',
      setupDone: true,
      createdAt: new Date().toISOString(),
      deliveredAt: new Date().toISOString(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: ActivatedRoute, useValue: { data: of({}) } },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ id: 'w', fullName: 'Sam' }) },
        },
        {
          provide: DeliveryService,
          useValue: {
            forWorker: () => of([done]),
            available: () => of([]),
            details: () => of(new Map()),
          },
        },
        { provide: ToastService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(WorkerJobsPage);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const values = [...el.querySelectorAll('.stats dd')].map((d) => d.textContent?.trim());
    expect(values).toEqual(['0', '0', '1', '1']);
    expect(el.querySelectorAll('.how li').length).toBe(4);
    expect(el.querySelectorAll('app-record-list .row').length).toBe(1);
  });
});
