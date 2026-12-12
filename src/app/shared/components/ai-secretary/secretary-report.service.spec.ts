import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageReport, wantsPageReport } from './secretary-report.service';

afterEach(() => { document.body.innerHTML=''; vi.restoreAllMocks(); });

describe('page report', () => {
  it('matches report downloads without intercepting normal navigation or a negation', () => {
    expect(wantsPageReport('نزللي البيانات هاي كتقرير')).toBe(true);
    expect(wantsPageReport('export this table as PDF')).toBe(true);
    expect(wantsPageReport('افتح صفحة التقارير')).toBe(false);
    expect(wantsPageReport('لا تنزل تقرير')).toBe(false);
  });
  it('keeps table rows in small groups with headings, separates adjacent text, and excludes hidden records and passwords', () => {
    vi.spyOn(Element.prototype,'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const main=document.createElement('main');
    main.innerHTML='<h1>Requests</h1><input type="password" value="private"><table><tr><th>Name</th><th>Total</th></tr>'+Array.from({length:7},(_,i)=>'<tr><td>Request '+i+'</td><td>10 JOD</td></tr>').join('')+'</table><ul><li><button><span>Order</span><span>Confirmed</span></button></li></ul><p hidden>secret hidden data</p>';
    document.body.append(main);
    const doc=pageReport(main,'en','/admin/orders')!;
    const tables=doc.blocks.filter(b=>b.type==='table');
    expect(tables.map(b=>b.rows.length)).toEqual([6,1]);
    expect(tables[1].head).toEqual(['Name','Total']);
    expect(JSON.stringify(doc.blocks)).toContain('Order Confirmed');
    expect(JSON.stringify(doc.blocks)).not.toContain('private');
    expect(JSON.stringify(doc.blocks)).not.toContain('secret hidden');
    expect(doc.brand).toBe('rattiva');
  });
});
