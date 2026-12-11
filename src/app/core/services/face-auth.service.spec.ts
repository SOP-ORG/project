import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { FaceAuthService } from './face-auth.service';

describe('FaceAuthService enrollment', () => {
  let service: FaceAuthService;
  let http: HttpTestingController;
  const base = environment.facepp.baseUrl;
  const token = 'test-face';
  const failed = (reason: string) => ({
    face_added: 0,
    request_id: 'test-request',
    failure_detail: [{ face_token: token, reason }],
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FaceAuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function enroll() {
    const result = firstValueFrom(service.enroll('data:image/jpeg;base64,TEST')).then(
      (value) => ({ value, error: null }),
      (error) => ({ value: null, error }),
    );
    const detect = http.expectOne(`${base}/detect`);
    expect(detect.request.body.get('image_base64')).toBe('TEST');
    detect.flush({ faces: [{ face_token: token }] });
    return result;
  }

  it('accepts a successful enrollment without retrying', async () => {
    const result = enroll();
    const merge = http.expectOne(`${base}/faceset/create`);
    expect(merge.request.body.get('force_merge')).toBe('1');
    expect(merge.request.body.get('outer_id')).toBe(environment.facepp.outerId);
    merge.flush({ face_added: 1 });
    expect((await result).value).toBe(token);
    await vi.advanceTimersByTimeAsync(5000);
    http.expectNone(`${base}/faceset/create`);
  });

  it('retries only face enrollment, using the same token after an explicit internal error', async () => {
    const result = enroll();
    http.expectOne(`${base}/faceset/create`).flush(failed('INTERNAL_ERROR'));
    await vi.advanceTimersByTimeAsync(999);
    http.expectNone(`${base}/faceset/create`);
    await vi.advanceTimersByTimeAsync(1);
    const retry = http.expectOne(`${base}/faceset/create`);
    expect(retry.request.body.get('face_tokens')).toBe(token);
    expect(retry.request.body.get('outer_id')).toBe(environment.facepp.outerId);
    retry.flush({ face_added: 1 });
    expect((await result).value).toBe(token);
    http.expectNone(`${base}/detect`);
  });

  it('stops after two retries and preserves the provider request ID without logging the face token', async () => {
    const result = enroll();
    for (const wait of [1000, 2000]) {
      http.expectOne(`${base}/faceset/create`).flush(failed('INTERNAL_ERROR'));
      await vi.advanceTimersByTimeAsync(wait);
    }
    http.expectOne(`${base}/faceset/create`).flush(failed('INTERNAL_ERROR'));
    const { error } = await result;
    expect(error).toMatchObject({
      code: 'INTERNAL_ERROR',
      reason: 'INTERNAL_ERROR',
      requestId: 'test-request',
    });
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(token);
    await vi.advanceTimersByTimeAsync(5000);
    http.expectNone(`${base}/faceset/create`);
  });

  it('does not retry a storage quota rejection or report it as a connection failure', async () => {
    const result = enroll();
    http.expectOne(`${base}/faceset/create`).flush(failed('QUOTA_EXCEEDED'));
    expect((await result).error).toMatchObject({
      code: 'ENROLLMENT_FAILED',
      reason: 'QUOTA_EXCEEDED',
    });
    await vi.advanceTimersByTimeAsync(5000);
    http.expectNone(`${base}/faceset/create`);
  });

  it('does not retry an ambiguous network failure', async () => {
    const result = enroll();
    http.expectOne(`${base}/faceset/create`).error(new ProgressEvent('error'));
    expect((await result).error.code).toBe('SERVICE');
    await vi.advanceTimersByTimeAsync(5000);
    http.expectNone(`${base}/faceset/create`);
  });

  it('still rejects a photo with multiple faces before adding anything', async () => {
    const result = firstValueFrom(service.enroll('TEST')).catch((error) => error);
    http
      .expectOne(`${base}/detect`)
      .flush({ faces: [{ face_token: 'one' }, { face_token: 'two' }] });
    expect((await result).code).toBe('MANY_FACES');
    http.expectNone(`${base}/faceset/create`);
  });

  it('compares a fresh capture to the enrolled token without calling Search', async () => {
    const result = firstValueFrom(service.verify('PHOTO', 'enrolled-face'));
    http.expectOne(`${base}/detect`).flush({ faces: [{ face_token: 'live-face' }] });
    const compare = http.expectOne(`${base}/compare`);
    expect(compare.request.body.get('face_token1')).toBe('enrolled-face');
    expect(compare.request.body.get('face_token2')).toBe('live-face');
    compare.flush({ confidence: 96, thresholds: { '1e-5': 74 } });
    await expect(result).resolves.toBeUndefined();
    http.expectNone(`${base}/search`);
  });

  it('rejects a low-confidence face and allows password fallback', async () => {
    const result = firstValueFrom(service.verify('PHOTO', 'enrolled-face')).catch((err) => err);
    http.expectOne(`${base}/detect`).flush({ faces: [{ face_token: 'live-face' }] });
    http.expectOne(`${base}/compare`).flush({ confidence: 63, thresholds: { '1e-5': 74 } });
    expect(await result).toMatchObject({ code: 'NO_MATCH' });
  });
});
