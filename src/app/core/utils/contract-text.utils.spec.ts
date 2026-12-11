import { describe, expect, it } from 'vitest';
import { clampContractText, cleanExtractedText, docxXmlToText } from './contract-text.utils';

describe('contract-text.utils', () => {
  it('turns Word XML into lines, keeping table cells on one row', () => {
    const xml = `<w:document><w:body>
      <w:p><w:r><w:t>عقد خدمات</w:t></w:r></w:p>
      <w:p><w:r><w:t xml:space="preserve">المبلغ: </w:t></w:r><w:r><w:t>1,500 &amp; ضريبة</w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>قاعة</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>900</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    </w:body></w:document>`;
    expect(docxXmlToText(xml)).toBe('عقد خدمات\nالمبلغ: 1,500 & ضريبة\nقاعة\t900');
  });

  it('cleans repeated spaces, blank lines and control characters', () => {
    expect(cleanExtractedText('a   b \u0000\n\n\n\n c\r\nd')).toBe('a b\n\nc\nd');
  });

  it('clamps long text near a sentence end and reports it', () => {
    const long = 'x'.repeat(50) + '. ' + 'y'.repeat(100);
    const r = clampContractText(long, 60);
    expect(r.truncated).toBe(true);
    expect(r.chars).toBe(long.length);
    expect(r.text.length).toBeLessThanOrEqual(60);
    expect(clampContractText('short', 60)).toEqual({ text: 'short', truncated: false, chars: 5 });
  });
});
