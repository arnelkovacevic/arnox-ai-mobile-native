// Profil (slika 11): fotografija (čuva se lokalno), puno ime i nadimak. Bez fotografije prikazuju se
// inicijali. Potvrda (kvačica) čuva sve. Podaci ostaju samo na uređaju.
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { InputRow, Row, Section, SettingsHeader, RoundHeaderButton, useSettingsStyles } from '@/components/settings-ui';
import { useDialog, useToast } from '@/components/overlays';
import { loadAccount, type Account } from '@/storage/account';
import { signOut } from '@/auth/session-flow';
import { profileInitials } from '@/profile/initials';
import {
  getFullName,
  getNickname,
  getProfilePhoto,
  setFullName,
  setNickname,
  setProfilePhoto,
} from '@/storage/settings';
import { useTheme } from '@/theme/theme';

export default function ProfileScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const local = useLocalStyles(colors.accent, colors.text, colors.avatar);

  const [fullName, setFullNameState] = useState(getFullName());
  const [nickname, setNicknameState] = useState(getNickname());
  const [photo, setPhoto] = useState<string | null>(getProfilePhoto());
  const dialog = useDialog();
  const [account, setAccount] = useState<Account | null>(null);

  // E-mail i uloga prijavljenog računa (samo za prikaz).
  useEffect(() => {
    loadAccount().then(setAccount).catch(() => setAccount(null));
  }, []);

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

  const changePhoto = async () => {
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const source = picked.assets[0].uri;
      if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
        // Na webu nema trajnog lokalnog fajla; fotografija važi za ovu sesiju.
        setPhoto(source);
        return;
      }
      // Na uređaju: kopija u documents da ostane i poslije zatvaranja.
      const dir = `${FileSystem.documentDirectory}profile/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const dest = `${dir}avatar.jpg`;
      await FileSystem.deleteAsync(dest, { idempotent: true });
      await FileSystem.copyAsync({ from: source, to: dest });
      setPhoto(dest);
    } catch {
      toast.show(t('errorGeneric'), 'error');
    }
  };

  const save = () => {
    setFullName(fullName);
    setNickname(nickname);
    setProfilePhoto(photo);
    toast.show(t('profileSaved'));
    router.back();
  };

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader
        title={t('navProfile')}
        leftIcon="chevron-back"
        onLeft={() => router.back()}
        right={<RoundHeaderButton icon="checkmark" label={t('save')} onPress={save} />}
      />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={local.avatarWrap}>
          <View style={local.avatar}>
            {photo ? (
              <Image source={{ uri: photo }} style={local.avatarImg} />
            ) : (
              <Text style={local.avatarText}>{initials}</Text>
            )}
          </View>
          <Pressable style={local.editPill} onPress={changePhoto} accessibilityLabel={t('profilePhotoEdit')}>
            <Ionicons name="camera-outline" size={14} color={colors.text} />
            <Text style={local.editText}>{t('profilePhotoEdit')}</Text>
          </Pressable>
        </View>

        <Section>
          <Row label={t('profileEmail')} subtitle={account?.email ?? t('signedOut')} disabled />
          <Row label={t('profileRole')} value={account?.isAdmin ? t('roleAdmin') : t('roleUser')} disabled last />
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
