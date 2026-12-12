import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import {
  AiError,
  aiErrorKey,
  AiService,
  DEFAULT_AI_TIMEOUT_MS,
  hasForeignScript,
  replyLanguage,
  declaredLanguage,
  matchesAiSchema,
  parseAiJson,
  stripDataUrl,
  toAiError,
} from './ai.service';
import { LanguageService } from './language.service';

describe('AiService helpers', () => {
  it('rejects malformed nested JSON while allowing nullable schema fields', () => {
    const schema = {
      type: 'object',
      properties: {
        lines: {
          type: 'array',
          items: {
            type: 'object',
            properties: { quantity: { type: 'integer' } },
            required: ['quantity'],
          },
        },
        note: { type: ['string', 'null'] },
      },
      required: ['lines'],
    };
    expect(matchesAiSchema({ lines: [{ quantity: 2 }], note: null }, schema)).toBe(true);
    for (const value of [
      null,
      {},
      { lines: 'bad' },
      { lines: [{ quantity: 1.5 }] },
      { lines: [{}] },
    ])
      expect(matchesAiSchema(value, schema)).toBe(false);
  });
  it('parseAiJson accepts plain and fenced JSON', () => {
    expect(parseAiJson<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(parseAiJson<{ a: number }>('```json\n{"a":2}\n```')).toEqual({ a: 2 });
  });

  it('parseAiJson throws badResponse on garbage', () => {
    expect(() => parseAiJson('not json')).toThrowError(AiError);
    try {
      parseAiJson('nope');
    } catch (e) {
      expect(aiErrorKey(e)).toBe('ai.errors.badResponse');
    }
  });

  it('toAiError maps status 0 to unavailable', () => {
    expect(toAiError(new HttpErrorResponse({ status: 0 })).code).toBe('unavailable');
    expect(toAiError(new HttpErrorResponse({ status: 500 })).code).toBe('failed');
    expect(aiErrorKey(new Error('x'))).toBe('ai.errors.failed');
  });

  it('stripDataUrl removes the data: prefix', () => {
    expect(stripDataUrl('data:image/png;base64,AAAA')).toBe('AAAA');
    expect(stripDataUrl('AAAA')).toBe('AAAA');
  });
});

describe('AiService.ask', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LanguageService, useValue: { lang: signal('ar') } },
      ],
    });
    return {
      ai: TestBed.inject(AiService),
      http: TestBed.inject(HttpTestingController),
    };
  }

  it('posts schema and parses the reply; uses the vision model with images', async () => {
    const { ai, http } = setup();
    const p = firstValueFrom(ai.ask<{ ok: boolean }>('sys', 'hi', { type: 'object' }, ['IMG']));
    expect(ai.busy()).toBe(true);
    const req = http.expectOne(environment.ollama.url);
    expect(req.request.body.model).toBe(environment.ollama.visionModel);
    expect(req.request.body.format).toEqual({ type: 'object' });
    expect(req.request.body.stream).toBe(false);
    expect(req.request.body.messages[1].images).toEqual(['IMG']);
    req.flush({ message: { content: '{"ok":true}' } });
    expect(await p).toEqual({ ok: true });
    expect(ai.busy()).toBe(false);
  });

  it('reports unavailable when Ollama is not running', async () => {
    const { ai, http } = setup();
    const p = firstValueFrom(ai.ask('s', 'u', {}));
    http
      .expectOne(environment.ollama.url)
      .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    await expect(p).rejects.toMatchObject({ code: 'unavailable' });
    expect(ai.busy()).toBe(false);
  });
  it('rejects valid JSON with the wrong shape before a feature can crash', async () => {
    const { ai, http } = setup();
    const request = firstValueFrom(
      ai.ask('s', 'u', {
        type: 'object',
        properties: { items: { type: 'array' } },
        required: ['items'],
      }),
    );
    http.expectOne(environment.ollama.url).flush({ message: { content: '{"items":null}' } });
    // يعيد المحاولة مرة واحدة قبل أن يرفض.
    http.expectOne(environment.ollama.url).flush({ message: { content: '{"items":null}' } });
    await expect(request).rejects.toMatchObject({ code: 'badResponse' });
    expect(ai.busy()).toBe(false);
  });
  it('does not mark itself busy until subscribed and releases a cancelled request', () => {
    const { ai, http } = setup();
    const pending = ai.ask('s', 'u', {});
    expect(ai.busy()).toBe(false);
    const sub = pending.subscribe();
    expect(ai.busy()).toBe(true);
    http.expectOne(environment.ollama.url);
    sub.unsubscribe();
    expect(ai.busy()).toBe(false);
  });

  it('answers in the language the user typed, and retries once on a foreign script', async () => {
    const { ai, http } = setup();
    const p = firstValueFrom(
      ai.ask<{ text: string }>('sys', 'I need 50 chairs', { type: 'object' }),
    );
    const first = http.expectOne(environment.ollama.url);
    expect(first.request.body.messages[0].content).toContain('in English');
    first.flush({ message: { content: '{"text":"Привет"}' } });
    const retry = http.expectOne(environment.ollama.url);
    expect(retry.request.body.messages[0].content).toContain('Rewrite all text in English only');
    retry.flush({ message: { content: '{"text":"Hello"}' } });
    expect(await p).toEqual({ text: 'Hello' });
  });

  it('follows the site language when the tool built the prompt itself', async () => {
    const { ai, http } = setup();
    const ar = firstValueFrom(ai.ask('s', 'أحتاج كراسي', { type: 'object' }, undefined, ''));
    const en = firstValueFrom(ai.ask('s', 'Event: Wedding', { type: 'object' }, undefined, ''));
    const [a, b] = http.match(environment.ollama.url);
    const rule = (r: typeof a) =>
      /in (Arabic|English)/.exec(r.request.body.messages[0].content)?.[1];
    expect(rule(a)).toBe(rule(b));
    a.flush({ message: { content: '{}' } });
    b.flush({ message: { content: '{}' } });
    await Promise.all([ar, en]);
  });

  it('translates an all-English image reply when the site is Arabic', async () => {
    const { ai, http } = setup();
    const p = firstValueFrom(
      ai.ask<{ text: string }>('s', 'أحتاج وصفاً', { type: 'object' }, ['img']),
    );
    http
      .expectOne(environment.ollama.url)
      .flush({ message: { content: '{"text":"Stage","keywords":["منصة"]}' } });
    const translate = http.expectOne(environment.ollama.url);
    expect(translate.request.body.model).toBe(environment.ollama.textModel);
    translate.flush({ message: { content: '{"text":"منصة"}' } });
    expect(await p).toEqual({ text: 'منصة' });
  });

  it('rejects a reply that is still in a foreign script after the retry', async () => {
    const { ai, http } = setup();
    const p = firstValueFrom(ai.ask('s', 'أحتاج كراسي', { type: 'object' }));
    const first = http.expectOne(environment.ollama.url);
    expect(first.request.body.messages[0].content).toContain('in Arabic');
    first.flush({ message: { content: '{"t":"Привет"}' } });
    http.expectOne(environment.ollama.url).flush({ message: { content: '{"t":"你好"}' } });
    // المحاولة الثانية كاملة: رد أول مشوّه ثم ثانٍ مشوّه أيضاً.
    http.expectOne(environment.ollama.url).flush({ message: { content: '{"t":"Привет"}' } });
    http.expectOne(environment.ollama.url).flush({ message: { content: '{"t":"你好"}' } });
    await expect(p).rejects.toMatchObject({ code: 'badResponse' });
  });
});

describe('reply language', () => {
  it('uses the typed language, or the site language for JSON data', () => {
    expect(replyLanguage('أريد 100 كرسي', 'en')).toBe('ar');
    expect(replyLanguage('100 gold chairs please', 'ar')).toBe('en');
    expect(replyLanguage('{"name":"chair"}', 'ar')).toBe('ar');
    expect(replyLanguage('120', 'en')).toBe('en');
  });

  it('a tool prompt that declares its output language beats the language of generated facts', () => {
    // «Event type: Other. Guests: 50» إنجليزي مولَّد من الكود، والواجهة عربية
    expect(declaredLanguage('OUTPUT LANGUAGE: Arabic. Write every user-facing text value')).toBe('ar');
    expect(declaredLanguage('You plan.\nOUTPUT LANGUAGE: English.')).toBe('en');
    expect(declaredLanguage('Reply in the same language the user wrote in.')).toBeNull();
  });

  it('detects foreign scripts anywhere in the reply', () => {
    expect(hasForeignScript({ a: ['ok', { b: 'Цена' }] })).toBe(true);
    expect(hasForeignScript({ a: 'سعر مناسب', b: 'Good price', n: 4 })).toBe(false);
  });
});

describe('AiService timeout and malformed output (QA 2026-12-11)', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LanguageService, useValue: { lang: signal('ar') } },
      ],
    });
    return { ai: TestBed.inject(AiService), http: TestBed.inject(HttpTestingController) };
  }

  it('stops waiting after the timeout with a timeout error and clears busy', async () => {
    vi.useFakeTimers();
    try {
      const { ai, http } = setup();
      const p = firstValueFrom(ai.ask('s', 'u', { type: 'object' }));
      const req = http.expectOne(environment.ollama.url);
      expect(ai.busy()).toBe(true);
      vi.advanceTimersByTime(environment.ollama.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS);
      await expect(p).rejects.toMatchObject({ code: 'timeout' });
      expect(req.cancelled).toBe(true);
      expect(ai.busy()).toBe(false);
      expect(aiErrorKey(new AiError('timeout'))).toBe('ai.errors.timeout');
    } finally {
      vi.useRealTimers();
    }
  });

  it('recovers when the first reply is malformed but the retry is good', async () => {
    const { ai, http } = setup();
    const schema = { type: 'object', properties: { a: { type: 'number' } }, required: ['a'] };
    const p = firstValueFrom(ai.ask('s', 'u', schema));
    http.expectOne(environment.ollama.url).flush({ message: { content: 'not json' } });
    http.expectOne(environment.ollama.url).flush({ message: { content: '{"a":1}' } });
    expect(await p).toEqual({ a: 1 });
  });

  it('does not retry timeouts or connection errors', async () => {
    const { ai, http } = setup();
    const p = firstValueFrom(ai.ask('s', 'u', { type: 'object' }));
    http.expectOne(environment.ollama.url).error(new ProgressEvent('error'), { status: 0 });
    await expect(p).rejects.toMatchObject({ code: 'unavailable' });
    http.verify();
  });

  it('rejects empty, malformed and wrong-shape replies as badResponse', async () => {
    const { ai, http } = setup();
    const schema = { type: 'object', properties: { notes: { type: 'array', items: { type: 'string' } } }, required: ['notes'] };
    for (const content of ['', 'not json at all', '{"notes":"one"}']) {
      const p = firstValueFrom(ai.ask('s', 'u', schema));
      http.expectOne(environment.ollama.url).flush({ message: { content } });
      http.expectOne(environment.ollama.url).flush({ message: { content } });
      await expect(p).rejects.toMatchObject({ code: 'badResponse' });
    }
  });
});
