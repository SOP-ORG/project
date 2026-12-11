import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExportService } from './export.service';

describe('ExportService Arabic PDF', () => {
  afterEach(() => vi.restoreAllMocks());

  it('prints Arabic content through the browser with user data kept as text', async () => {
    const added: HTMLIFrameElement[] = [];
    const append = document.body.appendChild.bind(document.body);
    const print = vi.fn();
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      append(node);
      const frame = node as unknown as HTMLIFrameElement;
      added.push(frame);
      frame.contentWindow!.print = print;
      frame.contentWindow!.focus = () => undefined;
      return node;
    });

    await new ExportService().toPdf(
      'report',
      'التقارير',
      [{ key: 'item', header: 'العنصر' }],
      [{ item: '<img src=x>' }],
    );

    const doc = added[0].contentDocument!;
    expect(print).toHaveBeenCalledOnce();
    expect(doc.querySelector('td')?.textContent).toBe('<img src=x>');
    expect(doc.querySelector('img')).toBeNull();
    added[0].remove();
  });
});
