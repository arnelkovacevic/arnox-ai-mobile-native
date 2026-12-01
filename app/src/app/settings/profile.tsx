// Profil (slika 11): fotografija (čuva se lokalno), puno ime i nadimak. Bez fotografije prikazuju se
// inicijali. Potvrda (kvačica) čuva sve. Podaci ostaju samo na uređaju.
import { useEffect, useState } from 'react';
// (Podaci profila su na serveru; lokalni ostaci se koriste samo za jednokratnu ponudu prenosa.)
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { InputRow, Row, Section, SettingsHeader, RoundHeaderButton, useSettingsStyles } from '@/components/settings-ui';
import { useDialog, useToast } from '@/components/overlays';
import { loadAccount, type Account } from '@/storage/account';
import { signOut } from '@/auth/session-flow';
import { profileInitials } from '@/profile/initials';
import { clearLegacyProfile, getFlag, getServerUrl, readLegacyProfile, setFlag } from '@/storage/settings';
import { clearProfileCache, useProfile } from '@/profile/use-profile';
import { notifyProfileChanged } from '@/profile/profile-store';
import { prepareAvatar } from '@/profile/avatar-resize';
import { patchProfile, putAvatar, ProfileApiError, type ProfileErrorCode } from '@/api/profile';
import { loadToken } from '@/storage/token';
import { useTheme } from '@/theme/theme';

export default function ProfileScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const local = useLocalStyles(colors.accent, colors.text, colors.avatar);

  // Profil je sa servera. Izmjene se čuvaju tek na "Sačuvaj".
  const { profile, avatarUri, reload } = useProfile();
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const [nickEdit, setNickEdit] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{ uri: string; mime: string } | null>(null);
  const [resizing, setResizing] = useState(false);
  const fullName = nameEdit ?? profile?.fullName ?? '';
  const nickname = nickEdit ?? profile?.nickname ?? '';
  const setFullNameState = setNameEdit;
  const setNicknameState = setNickEdit;
  const photo = pendingPhoto?.uri ?? avatarUri;
  const dialog = useDialog();
  const [account, setAccount] = useState<Account | null>(null);

  // E-mail i uloga prijavljenog računa (samo za prikaz).
  useEffect(() => {
    loadAccount().then(setAccount).catch(() => setAccount(null));
  }, []);

  // Ponuda prenosa starog lokalnog profila: samo kad je profil na serveru prazan i samo jednom po korisniku.
  // Vrijednosti se popunjavaju u formi, a ne spremaju dok korisnik ne klikne "Sačuvaj".
  useEffect(() => {
    if (!profile) return;
    const flag = `profileOffered.${profile.id}`;
    const legacy = readLegacyProfile();
    const hasLegacy = legacy.fullName !== '' || legacy.nickname !== '' || legacy.photo !== null;
    const serverEmpty = !profile.fullName && !profile.nickname && !profile.hasAvatar;
    if (!serverEmpty || !hasLegacy || getFlag(flag, false)) return;
    void (async () => {
      const ok = await dialog.confirm({
        title: t('profileOfferTitle'),
        message: t('profileOfferBody'),
        confirmText: t('profileOfferYes'),
        cancelText: t('profileOfferNo'),
      });
      if (ok) {
        setNameEdit(legacy.fullName);
        setNickEdit(legacy.nickname);
        if (legacy.photo) setPendingPhoto({ uri: legacy.photo, mime: 'image/jpeg' });
      }
      setFlag(flag, true);
      clearLegacyProfile();
    })();
    // Ponuda se pita jednom: promjena dialoga ne ponavlja pitanje.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const logout = async () => {
    const ok = await dialog.confirm({
      title: t('profileLogoutTitle'),
      message: t('profileLogoutBody'),
      confirmText: t('profileLogout'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!ok) return;
    await signOut();
    toast.show(t('loggedOut'));
    router.replace('/');
  };

  const initials = profileInitials(fullName, nickname);

  // Slika se bira, smanjuje na telefonu (512 px, JPEG, do 256 KB) i čuva na "Sačuvaj" (PUT /auth/avatar).
  // Izbor je bez sažimanja pri biranju: smanjivanje radi aplikacija.
  const changePhoto = async () => {
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setResizing(true);
      const result = await prepareAvatar({
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        fileSize: asset.fileSize ?? null,
        mimeType: asset.mimeType ?? null,
      });
      if (!result.ok) {
        toast.show(t(result.reason === 'too_large_input' ? 'profileInputTooLarge' : 'profileCannotShrink'), 'error');
        return;
      }
      setPendingPhoto({ uri: result.uri, mime: result.mime });
    } catch {
      toast.show(t('errorGeneric'), 'error');
    } finally {
      setResizing(false);
    }
  };

  // Čuvanje: ime i nadimak (PATCH), pa slika (PUT). Greška se prikazuje, ne tiho se gubi.
  const save = async () => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) {
      toast.show(t('serverNotConfigured'), 'error');
      return;
    }
    try {
      const textChanged = fullName !== (profile?.fullName ?? '') || nickname !== (profile?.nickname ?? '');
      if (textChanged) await patchProfile(url, token, { fullName, nickname });
      if (pendingPhoto) {
        await putAvatar(url, token, pendingPhoto.uri, pendingPhoto.mime);
        // Nova slika: stari keš se briše, da se odmah vidi nova (ne stara do ponovnog pokretanja).
        clearProfileCache();
      }
      await reload();
      notifyProfileChanged();
      toast.show(t('profileSaved'));
      router.back();
    } catch (err) {
      toast.show(t(profileErrorKey(err)), 'error');
    }
  };

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader
        title={t('navProfile')}
        leftIcon="chevron-back"
        onLeft={() => router.back()}
        right={<RoundHeaderButton icon="checkmark" label={t('save')} onPress={() => void save()} />}
      />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={local.avatarWrap}>
          <View style={local.avatar}>
            {photo ? (
              <Image source={{ uri: photo }} style={local.avatarImg} />
            ) : (
              <Text style={local.avatarText}>{initials}</Text>
            )}
            {/* Smanjivanje slike traje kratko: spinner na avataru, ostatak ekrana radi. */}
            {resizing ? <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.text} /> : null}
          </View>
          <Pressable style={local.editPill} onPress={changePhoto} accessibilityLabel={t('profilePhotoEdit')}>
            <Ionicons name="camera-outline" size={14} color={colors.text} />
            <Text style={local.editText}>{t('profilePhotoEdit')}</Text>
          </Pressable>
        </View>

        <Section>
          <Row label={t('profileEmail')} subtitle={account?.email ?? t('signedOut')} disabled />
          <Row label={t('profileRole')} value={account?.isAdmin ? t('roleAdmin') : t('roleUser')} disabled />
          {profile?.isAdmin ? <Row label={t('usersTitle')} chevron onPress={() => router.push('/settings/users')} last /> : null}
        </Section>

        <Section footer={t('profileNicknameHint')}>
          <InputRow
            label={t('profileFullName')}
            value={fullName}
            onChangeText={setFullNameState}
            placeholder={t('profileFullNamePlaceholder')}
          />
          <InputRow
            label={t('profileNickname')}
            value={nickname}
            onChangeText={setNicknameState}
            placeholder={t('profileNicknamePlaceholder')}
            last
          />
        </Section>
              <Section>
          <Row label={t('profileLogout')} icon="log-out-outline" danger onPress={logout} last />
        </Section>
      </ScrollView>
    </View>
  );
}

function useLocalStyles(accent: string, textColor: string, avatarBg: string) {
  return StyleSheet.create({
    avatarWrap: {
      alignItems: 'center',
      gap: 10,
      marginBottom: 18,
    },
    avatar: {
      width: 120,
      height: 120,
      borderRadius: 60,
      backgroundColor: avatarBg,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImg: {
      width: 120,
      height: 120,
    },
    avatarText: {
      color: '#FFFFFF',
      fontSize: 44,
      fontWeight: '600',
    },
    editPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: Radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: accent,
    },
    editText: {
      color: textColor,
      fontSize: Type.small,
      fontWeight: '600',
    },
  });
}

// Ključ poruke za grešku profila (greške servera se ne prikazuju kao "nema veze").
function profileErrorKey(err: unknown): 'profileNetwork' | 'profileTooLarge' | 'profileUnsupported' | 'profileError' {
  const code: ProfileErrorCode | 'x' = err instanceof ProfileApiError ? err.code : 'x';
  if (code === 'network' || code === 'timeout') return 'profileNetwork';
  if (code === 'too_large') return 'profileTooLarge';
  if (code === 'unsupported_type') return 'profileUnsupported';
  return 'profileError';
}

