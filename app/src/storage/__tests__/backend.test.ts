import { chooseTokenBackend, normalizeServerUrl } from '@/storage/backend';

describe('chooseTokenBackend', () => {
  it('na iOS i Androidu koristi sigurni spremnik', () => {
    expect(chooseTokenBackend('ios')).toBe('secure-store');
    expect(chooseTokenBackend('android')).toBe('secure-store');
  });

  it('na webu koristi razvojni localStorage (nije zaštićen)', () => {
    expect(chooseTokenBackend('web')).toBe('web-dev-local');
  });
});

describe('normalizeServerUrl', () => {
  it('prihvata https i http adrese i skida završni slash', () => {
    expect(normalizeServerUrl('https://moj.example.com/')).toBe('https://moj.example.com');
    expect(normalizeServerUrl('  http://192.168.1.10:8080  ')).toBe('http://192.168.1.10:8080');
  });

  it('odbija adrese bez šeme i prazne unose', () => {
    expect(normalizeServerUrl('moj.example.com')).toBeNull();
    expect(normalizeServerUrl('ftp://x.y')).toBeNull();
    expect(normalizeServerUrl('   ')).toBeNull();
  });
});
