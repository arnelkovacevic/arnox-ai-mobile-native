// Biranje fajla: jedan poziv u isto vrijeme, zastavica se vraća posle otkaza i greške, greška "u toku" je "busy".
import { isInProgressError, pickDocument } from '@/attachments/pickAttachment';

const mockGetDocumentAsync = jest.fn();

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: (...args: unknown[]) => mockGetDocumentAsync(...args),
}));

const noWait = () => Promise.resolve();

beforeEach(() => {
  mockGetDocumentAsync.mockReset();
});

describe('pickDocument', () => {
  it('vraća izabrani fajl', async () => {
    mockGetDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///c/a.pdf', name: 'a.pdf', mimeType: 'application/pdf', size: 10 }] });
    const r = await pickDocument(noWait);
    expect(r).toEqual({ status: 'picked', file: { uri: 'file:///c/a.pdf', name: 'a.pdf', mimeType: 'application/pdf', size: 10 } });
  });

  it('otkaz je "canceled", a sljedeći poziv radi (zastavica se resetuje)', async () => {
    mockGetDocumentAsync.mockResolvedValueOnce({ canceled: true, assets: [] });
    expect(await pickDocument(noWait)).toEqual({ status: 'canceled' });
    mockGetDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'u', name: 'b.csv', mimeType: 'text/csv', size: 1 }] });
    expect((await pickDocument(noWait)).status).toBe('picked');
  });

  it('obična greška je "error", a zastavica se i tada resetuje', async () => {
    mockGetDocumentAsync.mockRejectedValueOnce(new Error('neka greska'));
    expect(await pickDocument(noWait)).toEqual({ status: 'error' });
    mockGetDocumentAsync.mockResolvedValueOnce({ canceled: true, assets: [] });
    expect((await pickDocument(noWait)).status).toBe('canceled');
  });

  it('greška "u toku" je "busy", ne ruši aplikaciju', async () => {
    mockGetDocumentAsync.mockRejectedValueOnce(new Error('Different document picking in progress. Await other document picking first'));
    expect(await pickDocument(noWait)).toEqual({ status: 'busy' });
  });

  it('dva poziva u isto vrijeme: samo jedan otvara izbor, drugi je "busy"', async () => {
    let release: (v: unknown) => void = () => undefined;
    mockGetDocumentAsync.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    const first = pickDocument(noWait);
    const second = await pickDocument(noWait);
    expect(second).toEqual({ status: 'busy' });
    expect(mockGetDocumentAsync).toHaveBeenCalledTimes(1);
    release({ canceled: true, assets: [] });
    expect((await first).status).toBe('canceled');
  });

  it('čeka zadano vrijeme prije otvaranja izbora', async () => {
    const order: string[] = [];
    mockGetDocumentAsync.mockImplementationOnce(async () => {
      order.push('picker');
      return { canceled: true, assets: [] };
    });
    await pickDocument(async (ms) => {
      expect(ms).toBe(300);
      order.push('wait');
    });
    expect(order).toEqual(['wait', 'picker']);
  });
});

describe('isInProgressError', () => {
  it('prepoznaje native poruku i ignoriše ostale', () => {
    expect(isInProgressError(new Error('Different document picking in progress. Await other document picking first'))).toBe(true);
    expect(isInProgressError(new Error('nesto drugo'))).toBe(false);
    expect(isInProgressError('Different document picking in progress')).toBe(true);
  });
});
