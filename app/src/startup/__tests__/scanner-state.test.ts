// Stanje skenera QR koda: prelazi idle -> scanning -> detected -> checking -> done i pokušaj ponovo.
import { scannerReducer, type ScannerState } from '@/startup/scanner-state';

describe('scannerReducer', () => {
  function run(events: Parameters<typeof scannerReducer>[1][], start: ScannerState = 'idle'): ScannerState {
    return events.reduce<ScannerState>((s, e) => scannerReducer(s, e), start);
  }

  it('idle -> scanning -> detected -> checking -> done', () => {
    expect(run([{ type: 'open' }])).toBe('scanning');
    expect(run([{ type: 'open' }, { type: 'detect-valid' }])).toBe('detected');
    expect(run([{ type: 'open' }, { type: 'detect-valid' }, { type: 'check' }])).toBe('checking');
    expect(run([{ type: 'open' }, { type: 'detect-valid' }, { type: 'check' }, { type: 'check-ok' }])).toBe('done');
  });

  it('scanning -> invalid -> scanning (pokušaj ponovo)', () => {
    expect(run([{ type: 'open' }, { type: 'detect-invalid' }])).toBe('invalid');
    expect(run([{ type: 'open' }, { type: 'detect-invalid' }, { type: 'retry' }])).toBe('scanning');
  });

  it('neuspjela provjera daje grešku, zatvaranje vraća u idle', () => {
    expect(run([{ type: 'open' }, { type: 'detect-valid' }, { type: 'check' }, { type: 'check-fail' }])).toBe('error');
    expect(run([{ type: 'open' }, { type: 'detect-valid' }, { type: 'check' }, { type: 'check-fail' }, { type: 'close' }])).toBe('idle');
  });

  it('događaj koji ne vrijedi ne mijenja stanje', () => {
    expect(run([{ type: 'detect-valid' }])).toBe('idle');
    expect(run([{ type: 'check' }], 'scanning')).toBe('scanning');
  });
});
