// Sidebar u stilu screenshota: brend i pretraga, navigacija (Nuova chat, Hub modela, Progetti,
// Libreria, Immagini, Addestra, Altro), lista razgovora po datumu i dugme za postavke dole.
// Stavke koje još nisu aktivne otvaraju poruku "Uskoro" (frontend je pripremljen).
import { useCallback, useEffect, useMemo, useState, type ComponentProps } from 'react';
import { Image, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from '@/db';
import {
  deleteConversation,
  listConversations,
  renameConversation,
  setPinned,
  type ListedConversation,
} from '@/db/conversations';
import { groupConversations, type SectionKey } from '@/chat/grouping';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import { useActionSheet, useCallWithToast, useDialog, useToast } from '@/components/overlays';
import { useTheme } from '@/theme/theme';
import { getFullName, getNickname, getProfilePhoto } from '@/storage/settings';
import { profileInitials } from '@/profile/initials';


const brandMark = require('@/assets/images/logo.png');

type IconName = ComponentProps<typeof Ionicons>['name'];

const SECTION_TITLE: Record<SectionKey, TKey> = {
  pinned: 'sectionPinned',
  today: 'sectionToday',
  yesterday: 'sectionYesterday',
  earlier: 'sectionEarlier',
};

export function DrawerContent() {
  const db = useSQLiteContext();
  const router = useRouter();
  const pathname = usePathname();
  const { top, bottom } = useSafeAreaInsets();
  const toast = useToast();
  const dialog = useDialog();
  const sheet = useActionSheet();
  const callSafe = useCallWithToast();
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [searchOpen, setSearchOpen] = useState(false);
  // Profil se čita pri svakom iscrtavanju (vraćanje sa ekrana Profil osvježava prikaz).
  const fullNameValue = getFullName();
  const nicknameValue = getNickname();
  const profilePhoto = getProfilePhoto();
  const initials = profileInitials(fullNameValue, nicknameValue);
  const footerName = fullNameValue || nicknameValue || t('appName');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ListedConversation[]>([]);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    listConversations(db, query)
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch(() => {
        if (!cancelled) toast.show(t('errorGeneric'), 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [db, query, pathname, version, toast, t]);

  const sections = useMemo(
    () =>
      groupConversations(items, new Date()).map((section) => ({
        key: section.key,
        title: t(SECTION_TITLE[section.key]),
        data: section.items,
      })),
    [items, t]
  );

  const onRename = async (item: ListedConversation) => {
    const name = await dialog.prompt({
      title: t('renameTitle'),
      message: t('renamePrompt'),
      initialValue: item.title,
      confirmText: t('save'),
      cancelText: t('cancel'),
    });
    if (!name) return;
    const ok = await callSafe(() => renameConversation(db, item.id, name), t('errorGeneric'));
    if (ok !== undefined) reload();
  };

  const onTogglePin = async (item: ListedConversation) => {
    const ok = await callSafe(() => setPinned(db, item.id, !item.pinned), t('errorGeneric'));
    if (ok !== undefined) reload();
  };

  const onDelete = async (item: ListedConversation) => {
    const confirmed = await dialog.confirm({
      title: t('deleteTitle'),
      message: t('deleteMessage'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!confirmed) return;
    const ok = await callSafe(() => deleteConversation(db, item.id), t('errorGeneric'));
    if (ok === undefined) return;
    toast.show(t('chatDeleted'));
    if (pathname === `/chat/${item.id}`) router.replace('/new');
    reload();
  };

  const openActions = (item: ListedConversation) => {
    sheet.show({
      title: item.title,
      cancelText: t('cancel'),
      items: [
        { label: item.pinned ? t('unpin') : t('pin'), onPress: () => void onTogglePin(item) },
        { label: t('rename'), onPress: () => void onRename(item) },
        { label: t('delete'), onPress: () => void onDelete(item), destructive: true },
      ],
    });
  };

  // Navigacijske stavke: aktivne vode na rutu, ostale su "uskoro".
  const nav: { key: TKey; icon: IconName; onPress: () => void }[] = [
    { key: 'newChat', icon: 'create-outline', onPress: () => router.push('/new') },
    { key: 'navHub', icon: 'grid-outline', onPress: () => router.push('/hub') },
    { key: 'navProjects', icon: 'folder-outline', onPress: () => toast.show(t('comingSoonText')) },
    { key: 'navLibrary', icon: 'library-outline', onPress: () => toast.show(t('comingSoonText')) },
    { key: 'navImages', icon: 'image-outline', onPress: () => toast.show(t('comingSoonText')) },
    { key: 'navTrain', icon: 'flask-outline', onPress: () => toast.show(t('comingSoonText')) },
    { key: 'navMore', icon: 'ellipsis-horizontal', onPress: () => toast.show(t('comingSoonText')) },
  ];

  return (
    <View style={[styles.container, { paddingTop: top + 8 }]}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image source={brandMark} style={styles.brandMark} />
          <Text style={styles.brand}>{t('appName')}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.roundButton}
            onPress={() => setSearchOpen((v) => !v)}
            accessibilityLabel={t('searchPlaceholder')}>
            <Ionicons name="search" size={18} color={colors.icon} />
          </Pressable>
        </View>
      </View>

      {searchOpen && (
        <TextInput
          style={styles.search}
          placeholder={t('searchPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoFocus
        />
      )}

      <View style={styles.nav}>
        {nav.map((item) => (
          <Pressable key={item.key} style={styles.navItem} onPress={item.onPress}>
            <Ionicons name={item.icon} size={20} color={colors.icon} />
            <Text style={styles.navText}>{t(item.key)}</Text>
          </Pressable>
        ))}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={<Text style={styles.recents}>{t('recentsTitle')}</Text>}
        renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
        ListEmptyComponent={
          <Text style={styles.empty}>{query.trim() ? t('searchEmpty') : t('emptyChats')}</Text>
        }
        renderItem={({ item }) => {
          const active = pathname === `/chat/${item.id}`;
          return (
            <Pressable
              style={[styles.chatRow, active && styles.chatRowActive]}
              onPress={() => router.push(`/chat/${item.id}`)}
              onLongPress={() => openActions(item)}>
              {item.pinned ? <Ionicons name="pin" size={13} color={colors.textSecondary} /> : null}
              <Text numberOfLines={1} style={styles.chatTitle}>
                {item.title}
              </Text>
              <Pressable hitSlop={10} onPress={() => openActions(item)} accessibilityLabel={t('rename')}>
                <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
              </Pressable>
            </Pressable>
          );
        }}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
      />

      <View style={[styles.footer, { paddingBottom: bottom + 10 }]}>
        <Pressable style={styles.footerProfile} onPress={() => router.push('/settings/profile')} accessibilityLabel={t('navProfile')}>
          {profilePhoto ? (
            <Image source={{ uri: profilePhoto }} style={styles.avatarImg} />
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
          )}
          <View style={styles.footerText}>
            <Text style={styles.footerName} numberOfLines={1}>{footerName}</Text>
            <Text style={styles.footerSub}>{t('navProfile')}</Text>
          </View>
        </Pressable>
        <Pressable style={styles.gear} onPress={() => router.push('/settings')} accessibilityLabel={t('settings')}>
          <Ionicons name="settings-outline" size={22} color={colors.icon} />
        </Pressable>
      </View>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    brandMark: {
      width: 30,
      height: 30,
      borderRadius: 8,
    },
    brand: {
      fontSize: 17,
      fontWeight: '700',
      color: c.text,
    },
    headerActions: {
      flexDirection: 'row',
      gap: 8,
    },
    roundButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    search: {
      marginHorizontal: 16,
      marginBottom: 8,
      height: 40,
      borderRadius: Radius.pill,
      paddingHorizontal: 14,
      backgroundColor: c.surface,
      color: c.text,
      fontSize: Type.body,
    },
    nav: {
      paddingHorizontal: 8,
      paddingBottom: 6,
    },
    navItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      height: 42,
      paddingHorizontal: 12,
      borderRadius: 12,
    },
    navText: {
      fontSize: Type.body,
      color: c.text,
      fontWeight: '500',
    },
    recents: {
      fontSize: Type.small,
      color: c.textSecondary,
      paddingHorizontal: 22,
      marginTop: 8,
      marginBottom: 2,
    },
    section: {
      fontSize: Type.small,
      color: c.textSecondary,
      paddingHorizontal: 22,
      marginTop: 10,
      marginBottom: 4,
    },
    list: {
      paddingHorizontal: 10,
      paddingBottom: 10,
    },
    chatRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      gap: 8,
    },
    chatRowActive: {
      backgroundColor: c.surfaceHigh,
    },
    chatTitle: {
      flex: 1,
      fontSize: Type.body,
      color: c.text,
    },
    empty: {
      textAlign: 'center',
      color: c.textSecondary,
      marginTop: 24,
      fontSize: Type.body,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.separator,
    },
    avatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: c.avatar,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      color: '#FFFFFF',
      fontSize: Type.small,
      fontWeight: '700',
    },
    avatarImg: {
      width: 38,
      height: 38,
      borderRadius: 19,
    },
    footerProfile: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    footerText: {
      flex: 1,
    },
    footerName: {
      color: c.text,
      fontSize: Type.body,
      fontWeight: '600',
    },
    footerSub: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    gear: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
