// Stavka reda čekanja koju server odbije sa 404 (tuđi ili nepostojeći razgovor) ne smije se ponavljati.
import { HistoryApiError } from '@/api/history';
import { isDroppableSyncError } from '@/sync/engine';

describe('isDroppableSyncError', () => {
  it('404 (not_found) se briše iz reda', () => {
    expect(isDroppableSyncError(new HistoryApiError('not_found'))).toBe(true);
  });
  it('greška servera, mreže i neovlašten pristup se ponavljaju ili zaustavljaju kao i prije', () => {
    expect(isDroppableSyncError(new HistoryApiError('server'))).toBe(false);
    expect(isDroppableSyncError(new HistoryApiError('network'))).toBe(false);
    expect(isDroppableSyncError(new HistoryApiError('unauthorized'))).toBe(false);
    expect(isDroppableSyncError(new Error('nesto'))).toBe(false);
  });
});
