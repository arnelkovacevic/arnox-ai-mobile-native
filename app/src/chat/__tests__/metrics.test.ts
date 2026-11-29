/** @jest-environment node */
import { badgeSpeed, formatSeconds, formatSpeed, tokensPerSecond } from '@/chat/metrics';

describe('metrike', () => {
  it('brzina u tokenima po sekundi', () => {
    expect(tokensPerSecond(54, 4880)).toBeCloseTo(11.07, 1);
    expect(tokensPerSecond(10, 0)).toBeNull();
    expect(tokensPerSecond(null, 100)).toBeNull();
  });

  it('format sekundi i brzine', () => {
    expect(formatSeconds(4880)).toBe('4.88s');
    expect(formatSeconds(null)).toBeNull();
    expect(formatSpeed(11.07)).toBe('11.1 tok/s');
    expect(formatSpeed(null)).toBeNull();
  });

  it('značka brzine koristi tokene i trajanje generisanja', () => {
    expect(badgeSpeed({ completionTokens: 54, evalMs: 4880 })).toBe('11.1 tok/s');
    expect(badgeSpeed(null)).toBeNull();
    expect(badgeSpeed({ completionTokens: 10, totalMs: 2000 })).toBe('5.0 tok/s');
    expect(badgeSpeed({})).toBe('— tok/s');
  });
});
