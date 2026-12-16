// Postavke veze Mistral (zajednički ekran u components/cloud-provider-screen.tsx).
import { CloudProviderScreen } from '@/components/cloud-provider-screen';
import { cloudConfig } from '@/connections/cloud-config';

export default function MistralScreen() {
  return <CloudProviderScreen config={cloudConfig('mistral')} />;
}
