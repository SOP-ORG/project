import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SecretaryWakeService, isRetivaCall } from './secretary-wake.service';

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  constructor() { FakeRecognition.instances.push(this); }
  start = vi.fn();
  abort = vi.fn();
  onresult?: (e: unknown) => void;
  onerror?: (e: unknown) => void;
  onend?: () => void;
}
afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  FakeRecognition.instances = [];
});

describe('Retiva wake word', () => {
  it('recognizes the name in Arabic and English without matching unrelated words', () => {
    expect(isRetivaCall('Hey Retiva!')).toBe(true);
    expect(isRetivaCall('يا ريتيفا')).toBe(true);
    expect(isRetivaCall('Rattiva')).toBe(true);
    for (const call of ['Hey, Rettivea!', 'RETTIVEA', 'يا ريتيفيا', 'ياريتيڤيا', 'رِتِّيڤَا', 'ريتي فيا']) {
      expect(isRetivaCall(call)).toBe(true);
    }
    expect(isRetivaCall('Rettiveable')).toBe(false);
    expect(isRetivaCall('retrieval')).toBe(false);
  });
  it('only listens after opt-in, wakes once, pauses during speech and stops on revocation', () => {
    vi.useFakeTimers();
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const service = TestBed.inject(SecretaryWakeService);
    const wake = vi.fn();
    expect(FakeRecognition.instances).toHaveLength(0);
    service.enable('ar', wake);
    const rec = FakeRecognition.instances[0];
    rec.onresult?.({ resultIndex: 0, results: [[{ transcript: 'Retiva' }]] });
    expect(wake).toHaveBeenCalledOnce();
    service.pause(true);
    vi.advanceTimersByTime(5000);
    expect(FakeRecognition.instances).toHaveLength(1);
    service.pause(false);
    expect(FakeRecognition.instances).toHaveLength(2);
    service.disable();
    vi.advanceTimersByTime(10000);
    expect(FakeRecognition.instances).toHaveLength(2);
    expect(service.active()).toBe(false);
  });
  it.each([['ar', 'Hey Rettivea'], ['en', 'يا ريتيفيا']] as const)('matches both scripts in %s mode', (lang, call) => {
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const wake = vi.fn();
    TestBed.inject(SecretaryWakeService).enable(lang, wake);
    FakeRecognition.instances[0].onresult?.({resultIndex: 0, results: [[
      {transcript: 'retrieval'}, {transcript: call}, {transcript: 'Rettivea'}
    ]]});
    expect(wake).toHaveBeenCalledOnce();
  });
  it('disables retries when microphone permission is denied', () => {
    vi.useFakeTimers();
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const service = TestBed.inject(SecretaryWakeService);
    service.enable('en', vi.fn());
    FakeRecognition.instances[0].onerror?.({ error: 'not-allowed' });
    vi.advanceTimersByTime(10000);
    expect(service.enabled()).toBe(false);
    expect(service.failed()).toBe(true);
    expect(FakeRecognition.instances).toHaveLength(1);
  });
});
