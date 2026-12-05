// Arhiviranje: koliko prostora zauzimaju slike i fajlovi, na telefonu (lokalne kopije slika) i na serveru (prilozi).
// Samo pregled; brisanje ide kroz brisanje razgovora.
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { localImagesUsage } from '@/attachments/image-files';
import { fetchAttachmentUsage, type AttachmentUsage } from '@/api/system';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { formatBytes } from '@/format/bytes';
import { useTheme } from '@/theme/theme';

// Prikaz kapaciteta (kao na slici 48): fiksno 512 MB. To je samo prikaz, nije stvarno ograničenje.
const DISPLAY_CAPACITY_BYTES = 512_000_000;

export default function ArchiveSettings() {
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const { colors } = useTheme();
  const [phone, setPhone] = useState<{ count: number; bytes: number } | null>(null);
  const [server, setServer] = useState<AttachmentUsage | null>(null);
  const [serverDown, setServerDown] = useState(false);

  useEffect(() => {
    let alive = true;
    void localImagesUsage().then((u) => {
      if (alive) setPhone(u);
    });
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) {
        if (alive) setServerDown(true);
        return;
      }
      const usage = await fetchAttachmentUsage(url, token);
      if (!alive) return;
      setServer(usage);
      setServerDown(usage === null);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const fmt = (n: number, bytes: number) => t('archiveItems', { n: String(n), size: formatBytes(bytes) });

  // Zauzeće na serveru je mjerodavno (kopije na telefonu su dupli). Traka je u odnosu na fiksnih 512 MB.
  const serverUsed = server ? server.documents.bytes + server.images.bytes : 0;
  const percent = Math.min(100, Math.round((serverUsed / DISPLAY_CAPACITY_BYTES) * 100));

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navArchive')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <View style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 18 }}>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
            {server ? t('archiveUsed', { used: formatBytes(serverUsed), total: formatBytes(DISPLAY_CAPACITY_BYTES) }) : serverDown ? t('archiveNoServer') : '—'}
          </Text>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceHigh, marginTop: 12, overflow: 'hidden' }}>
            <View style={{ height: 8, width: `${percent}%`, borderRadius: 4, backgroundColor: colors.text }} />
          </View>
        </View>

        <Section title={t('archivePhoneSection')} footer={t('archiveLocalHint')}>
          <Row label={t('archiveImages')} value={phone ? fmt(phone.count, phone.bytes) : '—'} last />
        </Section>

        <Section title={t('archiveServerSection')} footer={serverDown ? t('archiveNoServer') : t('archiveServerHint')}>
          <Row label={t('archiveDocs')} value={server ? fmt(server.documents.count, server.documents.bytes) : '—'} />
          <Row label={t('archiveImages')} value={server ? fmt(server.images.count, server.images.bytes) : '—'} last />
        </Section>
      </ScrollView>
    </View>
  );
}
