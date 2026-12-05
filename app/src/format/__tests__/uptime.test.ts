/** @jest-environment node */
// Vrijeme rada: dani i sati iz sekundi.
import { uptimeParts } from '@/format/uptime';

describe('vrijeme rada', () => {
  it('pretvara sekunde u dane i sate', () => {
    expect(uptimeParts(90061)).toEqual({ d: 1, h: 1 });
    expect(uptimeParts(3600)).toEqual({ d: 0, h: 1 });
    expect(uptimeParts(-5)).toEqual({ d: 0, h: 0 });
  });
});
