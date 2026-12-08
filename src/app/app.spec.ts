import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { LoadingService } from './core/services/loading.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('creates the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('shows the global progress bar only while loading', async () => {
    const fixture = TestBed.createComponent(App);
    const loading = TestBed.inject(LoadingService);
    const el = fixture.nativeElement as HTMLElement;

    await fixture.whenStable();
    expect(el.querySelector('mat-progress-bar')).toBeNull();

    loading.start();
    fixture.detectChanges();
    expect(el.querySelector('mat-progress-bar')).not.toBeNull();

    loading.stop();
    fixture.detectChanges();
    expect(el.querySelector('mat-progress-bar')).toBeNull();
  });
});
