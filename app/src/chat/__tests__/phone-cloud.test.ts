// Cloud modeli u izboru: samo uključene veze s ključem, po provajderima; greške imaju svoj kod.
import { CLOUD_PROVIDERS } from '@/connections/cloud-config';
import { getFlag } from '@/storage/settings';
import { cloudErrorCode } from '../cloud-error';
import { errorKeyFor } from '../history';
import { loadPhoneCloudGroups } from '../phone-cloud';

jest.mock('@/storage/settings', () => ({ getFlag: jest.fn(() => true) }));
jest.mock('@/api/models', () => ({
  phoneCloudModels: (ids: string[], _names: unknown, provider: string) => ids.map((id) => ({ name: `${provider}:${id}`, provider })),
}));
jest.mock('@/connections/cloud-config', () => {
  const make = (id: string, name: string, enabled: boolean, key: string | null) => ({
    id,
    name,
    store: { loadEnabled: async () => enabled, loadKey: async () => key, loadModels: async () => ['m'], loadNames: async () => ({}), loadVision: async () => ({}) },
  });
  return { CLOUD_PROVIDERS: [make('openai', 'OpenAI', true, 'k'), make('gemini', 'Google Gemini', false, 'k'), make('kimi', 'Kimi', true, null)] };
});

test('isključena veza i veza bez ključa se ne prikazuju', async () => {
  expect(CLOUD_PROVIDERS).toHaveLength(3);
  expect((await loadPhoneCloudGroups()).map((g) => g.name)).toEqual(['OpenAI']);
});

test('glavni prekidač isključen: nema cloud modela', async () => {
  (getFlag as jest.Mock).mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValueOnce(false);
  expect(await loadPhoneCloudGroups()).toEqual([]);
});

test('svaka greška provajdera ima svoju poruku, ne "server nedostupan"', () => {
  const codes = ['unauthorized', 'rate_limited', 'no_credit', 'model_not_found', 'no_images', 'network', 'server_error'] as const;
  const keys = codes.map((c) => errorKeyFor(cloudErrorCode(c)));
  expect(new Set(keys).size).toBe(codes.length);
  expect(keys).not.toContain('testUnreachable');
});
