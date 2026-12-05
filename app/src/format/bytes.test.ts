/** @jest-environment node */
// Čitljive veličine: decimalne jedinice, bez praznih vrijednosti.
import { formatBytes } from '@/format/bytes';

describe('formatBytes', () => {
  it('bira jedinicu i zaokružuje', () => {
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(13_000)).toBe('13 KB');
    expect(formatBytes(65_000_000)).toBe('65 MB');
    expect(formatBytes(1_500_000_000)).toBe('1.5 GB');
    expect(formatBytes(NaN)).toBe('0 KB');
  });
});
