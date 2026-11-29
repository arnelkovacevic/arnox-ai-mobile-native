// Obavještenja: dolaze u kasnijoj fazi.
import { useI18n } from '@/i18n';
import { ComingSoonScreen } from '@/components/settings-ui';

export default function NotificationsSettings() {
  const { t } = useI18n();
  return <ComingSoonScreen title={t('navNotifications')} text={t('comingSoonText')} />;
}
