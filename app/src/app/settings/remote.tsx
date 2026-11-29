// Daljinski pristup: dolazi kasnije (npr. tailscale serve). Trenutno nije aktivno.
import { useI18n } from '@/i18n';
import { ComingSoonScreen } from '@/components/settings-ui';

export default function RemoteSettings() {
  const { t } = useI18n();
  return <ComingSoonScreen title={t('navRemote')} text={t('comingSoonText')} />;
}
