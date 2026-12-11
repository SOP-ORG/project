import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneSoundService } from './scene-sound.service';

class FakeAudio {
  static instances: FakeAudio[] = [];
  currentTime = 0;
  paused = true;
  preload = '';
  private ended: (() => void) | null = null;
  constructor(readonly src: string) {
    FakeAudio.instances.push(this);
  }
  addEventListener(_: string, fn: () => void): void {
    this.ended = fn;
  }
  play(): Promise<void> {
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
  finish(): void {
    this.ended?.();
  }
}

describe('SceneSoundService', () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    localStorage.clear();
    vi.stubGlobal('Audio', FakeAudio);
    TestBed.configureTestingModule({});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is muted by default, then plays once from the start and can be stopped', () => {
    const s = TestBed.inject(SceneSoundService);
    expect(s.enabled()).toBe(false);
    s.play();
    expect(FakeAudio.instances).toHaveLength(0);
    s.toggle();
    expect(s.enabled()).toBe(true);
    s.play();
    s.play(); // لا يبدأ من جديد أثناء التشغيل
    expect(FakeAudio.instances).toHaveLength(1);
    expect(FakeAudio.instances[0].src).toContain('audio/truck-unload.mp3');
    expect(s.playing()).toBe(true);
    s.stop();
    expect(s.playing()).toBe(false);
    expect(FakeAudio.instances[0].paused).toBe(true);
  });

  it('remembers the user choice, and stays silent while off', () => {
    const s = TestBed.inject(SceneSoundService);
    s.toggle();
    expect(localStorage.getItem('rattiva.sceneSound')).toBe('on');
    s.toggle();
    expect(s.enabled()).toBe(false);
    expect(localStorage.getItem('rattiva.sceneSound')).toBe('off');
    s.play();
    expect(FakeAudio.instances).toHaveLength(0);
    s.toggle();
    TestBed.resetTestingModule();
    expect(TestBed.inject(SceneSoundService).enabled()).toBe(true);
  });

  it('can play again after the clip ends', () => {
    const s = TestBed.inject(SceneSoundService);
    s.toggle();
    s.play();
    FakeAudio.instances[0].finish();
    expect(s.playing()).toBe(false);
    s.play();
    expect(s.playing()).toBe(true);
  });
});
