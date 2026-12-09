import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { environment } from '../../../environments/environment';
import { AiError, aiErrorKey, AiService, parseAiJson, stripDataUrl, toAiError } from './ai.service';

describe('AiService helpers', () => {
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
      providers: [provideHttpClient(), provideHttpClientTesting()],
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
});
