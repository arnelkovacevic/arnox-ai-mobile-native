// Cloud modeli na ovom telefonu (za izbor modela, Hub i slanje). Vrijede samo veze koje su UKLJUČENE:
// glavni prekidač, prekidač veze i sačuvan ključ. Sve je vezano za prijavljeni nalog.
import { phoneCloudModels, type ModelEntry } from '@/api/models';
import { CLOUD_PROVIDERS, type CloudProviderConfig } from '@/connections/cloud-config';
import { getFlag } from '@/storage/settings';

export type CloudState = 'on' | 'off' | 'no_key';

export interface CloudGroup {
  id: CloudProviderConfig['id'];
  name: string;
  models: ModelEntry[];
}

export async function cloudState(config: CloudProviderConfig): Promise<CloudState> {
  if (!getFlag('connectionsEnabled', true) || !(await config.store.loadEnabled())) return 'off';
  return (await config.store.loadKey()) ? 'on' : 'no_key';
}

// Uključene veze sa izabranim modelima, poredane po imenu provajdera.
export async function loadPhoneCloudGroups(): Promise<CloudGroup[]> {
  const groups: CloudGroup[] = [];
  for (const config of CLOUD_PROVIDERS) {
    if ((await cloudState(config)) !== 'on') continue;
    const { id, name, store } = config;
    const models = phoneCloudModels(await store.loadModels(), await store.loadNames(), id, await store.loadVision());
    if (models.length > 0) groups.push({ id, name, models });
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}
