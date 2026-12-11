import { describe, expect, it } from 'vitest';
import { blockHtml, escapeHtml, safeFileName } from './report.utils';

describe('report.utils', () => {
  it('escapes everything that comes from the model or the user', () => {
    expect(escapeHtml('<img src=x onerror=1>"&')).toBe('&lt;img src=x onerror=1&gt;&quot;&amp;');
    const html = blockHtml({ type: 'list', title: '<b>t</b>', items: ['<script>alert(1)</script>'] });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>t</b>');
  });

  it('renders tables with a footer and bars scaled to the largest value', () => {
    const t = blockHtml({ type: 'table', head: ['A'], rows: [['1']], foot: [['sum']] });
    expect(t).toContain('<th');
    expect(t).toContain('sum');
    const bars = blockHtml({ type: 'bars', title: 'x', items: [{ label: 'a', value: 50, text: '50' }, { label: 'b', value: 100, text: '100' }] });
    expect(bars).toContain('width:50%');
    expect(bars).toContain('width:100%');
  });

  it('builds a safe file name and keeps Arabic letters', () => {
    expect(safeFileName('تقرير: الميزانية/1')).toBe('تقرير-الميزانية-1');
    expect(safeFileName('///')).toBe('report');
  });
});
