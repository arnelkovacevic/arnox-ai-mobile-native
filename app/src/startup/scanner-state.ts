// Stanje skenera QR koda kao čista logika (testira se bez kamere).
// idle -> scanning -> detected -> checking -> done (zatvara se), scanning -> invalid -> scanning (pokušaj ponovo).
export type ScannerState = 'idle' | 'scanning' | 'detected' | 'invalid' | 'checking' | 'done' | 'error';

export type ScannerEvent =
  | { type: 'open' }
  | { type: 'detect-valid' }
  | { type: 'detect-invalid' }
  | { type: 'check' }
  | { type: 'check-ok' }
  | { type: 'check-fail' }
  | { type: 'retry' }
  | { type: 'close' };

// Događaji koji ne vrijede u trenutnom stanju ne mijenjaju stanje.
export function scannerReducer(state: ScannerState, event: ScannerEvent): ScannerState {
  switch (event.type) {
    case 'open':
      return state === 'idle' || state === 'done' || state === 'error' ? 'scanning' : state;
    case 'detect-valid':
      return state === 'scanning' ? 'detected' : state;
    case 'detect-invalid':
      return state === 'scanning' ? 'invalid' : state;
    case 'check':
      return state === 'detected' ? 'checking' : state;
    case 'check-ok':
      return state === 'checking' ? 'done' : state;
    case 'check-fail':
      return state === 'checking' ? 'error' : state;
    case 'retry':
      return state === 'invalid' || state === 'error' ? 'scanning' : state;
    case 'close':
      return 'idle';
  }
}
