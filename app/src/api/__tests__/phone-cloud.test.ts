// Cloud modeli sa telefona u listi: bez duplikata, i radi i kad server nije dostupan (bez mreže).
import { phoneCloudModels, withPhoneCloud, type ModelsResult } from '../models';

const ID = 'nvidia/nemotron-3-ultra-550b-a55b:free';

test('telefonski modeli dobijaju prefiks i ime za prikaz iz sačuvanih naziva', () => {
  const list = phoneCloudModels([ID], { [ID]: 'NVIDIA: Nemotron 3 Ultra' });
  expect(list).toEqual([
    {
      name: `openrouter:${ID}`,
      displayName: 'NVIDIA: Nemotron 3 Ultra',
      provider: 'openrouter',
      supportsTools: false,
      supportsVision: false,
      supportsThinking: false,
      supportsAudio: false,
    },
  ]);
  expect(phoneCloudModels([ID], {})[0].displayName).toBeNull();
});

test('server nedostupan: ostaju samo cloud modeli sa telefona', () => {
  const phone = phoneCloudModels([ID], {});
  const out = withPhoneCloud({ ok: false, code: 'unreachable' }, phone);
  expect(out).toEqual({ ok: true, models: phone });
});

test('server dostupan: telefonski modeli se dodaju bez duplikata', () => {
  const serverModel = {
    name: `openrouter:${ID}`,
    displayName: 'Nemotron-550b',
    provider: 'openrouter' as const,
    supportsTools: true,
    supportsVision: false,
    supportsThinking: false,
    supportsAudio: false,
  };
  const server: ModelsResult = { ok: true, models: [serverModel] };
  const out = withPhoneCloud(server, phoneCloudModels([ID], {}));
  expect(out.ok && out.models).toEqual([serverModel]);
});

test('bez telefonskih modela rezultat ostaje isti', () => {
  const server: ModelsResult = { ok: true, models: [] };
  expect(withPhoneCloud(server, [])).toBe(server);
});
