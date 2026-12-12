import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { layoutRoom } from '../../core/utils/ai-layout.utils';
import { FloorPlanComponent, PlanStats } from './floor-plan.component';

const ZONES = [
  { name: 'stage', kind: 'stage' as const, share: 15 },
  { name: 'dining', kind: 'dining' as const, share: 85 },
];

function setup(guests = 40) {
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(FloorPlanComponent);
  const plan = layoutRoom(20, 30, ZONES, guests);
  fixture.componentRef.setInput('zones', ZONES);
  fixture.componentRef.setInput('plan', plan);
  fixture.componentRef.setInput('guests', guests);
  const stats: PlanStats[] = [];
  fixture.componentInstance.statsChange.subscribe((s) => stats.push(s));
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  // jsdom بلا هندسة SVG: إحداثيات الشاشة = إحداثيات المخطط.
  const svg = el.querySelector('svg') as SVGSVGElement;
  Object.assign(svg, {
    getScreenCTM: () => ({ inverse: () => ({}) }),
    createSVGPoint: () => {
      const p = { x: 0, y: 0, matrixTransform: () => ({ x: p.x, y: p.y }) };
      return p;
    },
  });
  const tables = () => [...el.querySelectorAll<SVGGElement>('g.item[data-kind="table"]')];
  const addButton = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('.toolbar .chip-btn')].find((b) =>
      b.textContent?.includes(`ai.floor.item.${label}`),
    )!;
  const tool = (icon: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('.toolbar .icon-btn')].find((b) =>
      b.textContent?.includes(icon),
    )!;
  const pointer = (target: Element, type: string, x: number, y: number) => {
    const ev = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
    target.dispatchEvent(ev);
    fixture.detectChanges();
  };
  const center = (g: Element) => {
    const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(g.getAttribute('transform') ?? '')!;
    return { x: Number(m[1]), y: Number(m[2]) };
  };
  return { fixture, el, plan, stats, tables, addButton, tool, pointer, center };
}

describe('FloorPlanComponent', () => {
  it('draws the generated plan with its zones, tables and capacity', () => {
    const { el, plan, tables, stats } = setup();
    expect(el.querySelectorAll('g.item[data-kind="zone"]').length).toBe(2);
    expect(tables().length).toBe(plan.tables.length);
    expect(stats.at(-1)).toMatchObject({ seats: plan.capacity, tables: plan.tables.length, overlaps: 0, outside: 0 });
  });

  it('adds an item in a free spot without overlapping anything', () => {
    const { fixture, el, plan, stats, tables, addButton } = setup();
    addButton('table').click();
    fixture.detectChanges();
    expect(tables().length).toBe(plan.tables.length + 1);
    expect(stats.at(-1)!.seats).toBe(plan.capacity + 8);
    expect(el.querySelector('g.item.bad')).toBeNull();
    // عنصر آخر لا يتداخل مع ما قبله.
    addButton('stage').click();
    addButton('buffet').click();
    fixture.detectChanges();
    expect(stats.at(-1)).toMatchObject({ overlaps: 0, outside: 0 });
  });

  it('undoes, redoes and resets edits', () => {
    const { fixture, plan, stats, tables, addButton, tool } = setup();
    addButton('table').click();
    fixture.detectChanges();
    tool('undo').click();
    fixture.detectChanges();
    expect(tables().length).toBe(plan.tables.length);
    tool('redo').click();
    fixture.detectChanges();
    expect(tables().length).toBe(plan.tables.length + 1);
    tool('restart_alt').click();
    fixture.detectChanges();
    expect(tables().length).toBe(plan.tables.length);
    expect(stats.at(-1)!.seats).toBe(plan.capacity);
  });

  it('drags an item and flags it when it lands on another table', () => {
    const { fixture, el, tables, pointer, center } = setup();
    const [a, b] = tables();
    const from = center(a);
    const to = center(b);
    pointer(a, 'pointerdown', from.x, from.y);
    pointer(a, 'pointermove', to.x + 0.1, to.y);
    pointer(a, 'pointerup', to.x + 0.1, to.y);
    fixture.detectChanges();
    expect(center(tables()[0]).x).toBeGreaterThan(from.x);
    expect(el.querySelectorAll('g.item.bad').length).toBeGreaterThanOrEqual(2);
    expect(el.textContent).toContain('ai.floor.overlaps');
  });

  it('keeps a dragged item inside the room', () => {
    const { fixture, plan, tables, pointer, center } = setup();
    const a = tables()[0];
    const c = center(a);
    pointer(a, 'pointerdown', c.x, c.y);
    pointer(a, 'pointermove', -50, -50);
    pointer(a, 'pointerup', -50, -50);
    fixture.detectChanges();
    const after = center(tables()[0]);
    expect(after.x).toBeGreaterThanOrEqual(0);
    expect(after.y).toBeGreaterThanOrEqual(0);
    expect(after.x).toBeLessThanOrEqual(plan.width);
  });

  it('removes the selected item with the Delete key and rotates with R', () => {
    const { fixture, plan, tables, addButton, stats } = setup();
    addButton('longTable').click();
    fixture.detectChanges();
    const long = fixture.nativeElement.querySelector('g.item[data-kind="longTable"]') as SVGGElement;
    long.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    fixture.detectChanges();
    expect(long.getAttribute('transform')).toContain('rotate(90)');
    const seatsWithLong = stats.at(-1)!.seats;
    expect(seatsWithLong).toBeGreaterThan(plan.capacity);
    long.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('g.item[data-kind="longTable"]')).toBeNull();
    expect(tables().length).toBe(plan.tables.length);
    expect(stats.at(-1)!.seats).toBe(plan.capacity);
  });

  it('marks editing controls so report screenshots leave them out', () => {
    const { el } = setup();
    expect(el.querySelector('.toolbar')?.getAttribute('data-html2canvas-ignore')).toBe('true');
    expect(el.querySelector('.inspector')?.getAttribute('data-html2canvas-ignore')).toBe('true');
  });

  it('shows the dimension prompt instead of the editor when there is no plan', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(FloorPlanComponent);
    fixture.componentRef.setInput('zones', ZONES);
    fixture.componentRef.setInput('plan', null);
    fixture.componentRef.setInput('guests', 10);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('svg')).toBeNull();
    expect(el.textContent).toContain('ai.designer.enterDims');
  });
});
