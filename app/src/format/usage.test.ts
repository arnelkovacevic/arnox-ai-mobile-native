/** @jest-environment node */
// Boje i decimalni prikaz zauzeća: 0 do 79 zeleno, 80 do 94 narandžasto, 95 do 100 crveno.
import { gbValue, percentOf, USAGE_DANGER, USAGE_OK, USAGE_WARN, usageColor } from '@/format/usage';

describe('zauzeće', () => {
  it('boje po opsezima', () => {
    expect(usageColor(0)).toBe(USAGE_OK);
    expect(usageColor(79)).toBe(USAGE_OK);
    expect(usageColor(80)).toBe(USAGE_WARN);
    expect(usageColor(94)).toBe(USAGE_WARN);
    expect(usageColor(95)).toBe(USAGE_DANGER);
    expect(usageColor(100)).toBe(USAGE_DANGER);
  });

  it('procenat je zaokružen i bez kapaciteta 0', () => {
    expect(percentOf(1, 4)).toBe(25);
    expect(percentOf(5, 0)).toBe(0);
  });

  it('decimalni prikaz sa jednom decimalom', () => {
    expect(gbValue(12.8 * 1024 ** 3, 1024)).toBe('12.8');
    expect(gbValue(399 * 1000 ** 3, 1000)).toBe('399.0');
  });
});
