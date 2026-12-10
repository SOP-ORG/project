import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { EventPlan } from '../../../core/models';
import { AiError } from '../../../core/services/ai.service';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import { ScheduleApply, ScheduleGeneratorComponent } from './schedule-generator.component';

const event = {
  id: 'e1',
  name: 'Summit',
  type: 'Conference',
  attendees: 80,
  startTime: '10:00',
  endTime: '14:00',
} as EventPlan;

const items = [
  { start: '10:00', end: '11:00', title: 'Intro', speaker: 'Sara' },
  { start: '11:00', end: '11:15', title: 'Coffee break' },
];

describe('ScheduleGeneratorComponent', () => {
  const features = { scheduleDraft: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [ScheduleGeneratorComponent],
      providers: [provideTranslateService(), { provide: AiFeaturesService, useValue: features }],
    });
  });

  function render(existing = 0) {
    const fixture = TestBed.createComponent(ScheduleGeneratorComponent);
    fixture.componentRef.setInput('event', event);
    fixture.componentRef.setInput('existing', existing);
    fixture.detectChanges();
    return fixture;
  }
  const el = (f: { nativeElement: HTMLElement }) => f.nativeElement;
  const click = (f: ReturnType<typeof render>, sel: string, nth = 0) => {
    (el(f).querySelectorAll(sel)[nth] as HTMLElement).click();
    f.detectChanges();
  };

  it('is closed first, then opens prefilled from the event times', () => {
    const f = render();
    expect(el(f).querySelector('form')).toBeNull();
    click(f, 'button.open');
    const inputs = el(f).querySelectorAll<HTMLInputElement>('input[type=time]');
    expect([inputs[0].value, inputs[1].value]).toEqual(['10:00', '14:00']);
  });

  it('generates, shows the preview and lets the user edit a title before adding', () => {
    features.scheduleDraft.mockReturnValue(of(items));
    const f = render();
    click(f, 'button.open');
    el(f).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    f.detectChanges();
    expect(features.scheduleDraft).toHaveBeenCalledTimes(1);
    expect(features.scheduleDraft.mock.calls[0][0]).toMatchObject({
      start: '10:00',
      end: '14:00',
      sessions: 4,
      breaks: 1,
      speakers: [],
    });
    const titles = el(f).querySelectorAll<HTMLInputElement>('.title-edit');
    expect(titles).toHaveLength(2);

    titles[0].value = '  Welcome  ';
    titles[0].dispatchEvent(new Event('input'));
    f.detectChanges();

    let applied: ScheduleApply | undefined;
    f.componentInstance.apply.subscribe((a) => (applied = a));
    click(f, '.preview .actions button', 0);
    expect(applied?.replace).toBe(false);
    expect(applied?.items[0]).toMatchObject({ title: 'Welcome', speaker: 'Sara' });
    expect(applied?.items[1].title).toBe('Coffee break');
  });

  it('offers "replace" only when the event already has a schedule', () => {
    features.scheduleDraft.mockReturnValue(of(items));
    const labels = (existing: number) => {
      const f = render(existing);
      click(f, 'button.open');
      el(f).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      f.detectChanges();
      return [...el(f).querySelectorAll('.preview .actions button')].map((b) => b.textContent);
    };
    expect(labels(0)).toHaveLength(2);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ScheduleGeneratorComponent],
      providers: [provideTranslateService(), { provide: AiFeaturesService, useValue: features }],
    });
    expect(labels(3)).toHaveLength(3);
  });

  it('shows the AI error and no preview when generation fails', () => {
    features.scheduleDraft.mockReturnValue(throwError(() => new AiError('unavailable')));
    const f = render();
    click(f, 'button.open');
    el(f).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    f.detectChanges();
    expect(el(f).querySelector('[role=alert]')?.textContent).toContain('ai.errors.unavailable');
    expect(el(f).querySelector('.preview')).toBeNull();
  });

  it('blocks generation when the time cannot fit or there are too many breaks', () => {
    const f = render();
    click(f, 'button.open');
    const set = (name: string, value: string) => {
      const input = el(f).querySelector<HTMLInputElement>(`input[formcontrolname=${name}]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      f.detectChanges();
    };
    const submit = () => el(f).querySelector<HTMLButtonElement>('button[type=submit]')!;

    set('breaks', '4');
    expect(submit().disabled).toBe(true);
    expect(el(f).textContent).toContain('events.aiSchedule.tooManyBreaks');

    set('breaks', '1');
    set('end', '10:30');
    expect(submit().disabled).toBe(true);
    expect(el(f).textContent).toContain('events.aiSchedule.tooShort');

    set('end', '14:00');
    expect(submit().disabled).toBe(false);
    expect(features.scheduleDraft).not.toHaveBeenCalled();
  });
});
