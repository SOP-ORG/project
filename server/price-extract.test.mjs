import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPriceReport,
  extractJodPrices,
  searchQueries,
  summarizePrices,
} from './price-extract.mjs';

test('extracts JOD amounts in Arabic and English forms', () => {
  assert.deepEqual(extractJodPrices('كرسي بسعر 25 دينار فقط'), [25]);
  assert.deepEqual(extractJodPrices('السعر ٣٥ د.أ'), [35]);
  assert.deepEqual(extractJodPrices('Price: JOD 1,250.50 or 40 JD'), [40, 1250.5]);
  assert.deepEqual(extractJodPrices('Only $30 and 12 kg'), []);
});

test('suggests the median, not the cheapest, and needs three prices', () => {
  assert.equal(summarizePrices([10, 20]), null);
  assert.deepEqual(summarizePrices([5, 20, 22, 25, 200]), {
    count: 5,
    median: 22,
    low: 20,
    high: 25,
  });
});

test('keeps only http(s) sources that contain prices, without duplicates', () => {
  const report = buildPriceReport([
    { title: 'A', url: 'https://a.jo/x', content: 'كرسي 20 دينار' },
    { title: 'A again', url: 'https://a.jo/x', content: 'كرسي 99 دينار' },
    { title: 'B', url: 'javascript:alert(1)', content: '30 دينار' },
    { title: 'C', url: 'https://c.jo', content: 'no price here' },
    { title: 'D', url: 'https://d.jo', content: '24 JOD and 26 JOD' },
  ]);
  assert.deepEqual(
    report.sources.map((s) => s.url),
    ['https://a.jo/x', 'https://d.jo'],
  );
  assert.equal(report.summary.median, 24);
});

test('builds Arabic and English queries for sale or rent in Jordan', () => {
  assert.match(searchQueries('كرسي', 'rent')[0], /ايجار/);
  assert.match(searchQueries('chair', 'sale')[1], /Jordan JOD/);
});
