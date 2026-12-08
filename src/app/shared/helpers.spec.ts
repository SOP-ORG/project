import { errorMessageKey } from '../core/interceptors/error.interceptor';
import { statusTone } from './directives/status-color.directive';
import { formatRemaining } from './pipes/countdown.pipe';

describe('shared helpers', () => {
  it('errorMessageKey maps HTTP statuses to translation keys', () => {
    expect(errorMessageKey(0)).toBe('errors.network');
    expect(errorMessageKey(401)).toBe('errors.forbidden');
    expect(errorMessageKey(403)).toBe('errors.forbidden');
    expect(errorMessageKey(429)).toBe('errors.rateLimited');
    expect(errorMessageKey(503)).toBe('errors.server');
    expect(errorMessageKey(400)).toBe('errors.generic');
  });

  it('statusTone colours statuses', () => {
    expect(statusTone('Confirmed')).toBe('success');
    expect(statusTone('AwaitingPayment')).toBe('warning');
    expect(statusTone('Cancelled')).toBe('danger');
    expect(statusTone('Closed')).toBe('neutral');
    expect(statusTone(undefined)).toBe('info');
  });

  it('formatRemaining formats a countdown and never goes negative', () => {
    expect(formatRemaining(3_725_000)).toBe('01:02:05');
    expect(formatRemaining(90_061_000)).toBe('1d 01:01:01');
    expect(formatRemaining(-5000)).toBe('00:00:00');
  });
});
