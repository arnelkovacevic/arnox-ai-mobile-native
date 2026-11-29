// Glas: govor u tekst i tekst u govor dolaze u fazi M9.
import { useI18n } from '@/i18n';
import { ComingSoonScreen } from '@/components/settings-ui';

export default function VoiceSettings() {
  const { t } = useI18n();
  return <ComingSoonScreen title={t('navVoice')} text={t('comingSoonText')} />;
}
