// Sadržaj drawera, u stilu screenshota: naslov i pretraga, stavke s ikonama, lista nedavnih,
// plava pilula "Novi chat" i avatar za postavke.
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useI18n } from '@/i18n';
import { useActionSheet, useCallWithToast, useDialog, useToast } from '@/components/overlays';
import { useTheme } from '@/theme/theme';

const brandMark = require('@/assets/images/logo.png');

const SECTION_TITLE: Record<SectionKey, 'sectionPinned' | 'sectionToday' | 'sectionYesterday' | 'sectionEarlier'> = {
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
        { label: item.pinned ? t('unpin') : t('pin'), onPress: () => onTogglePin(item) },
        { label: t('rename'), onPress: () => onRename(item) },
        { label: t('delete'), onPress: () => onDelete(item), destructive: true },
      ],
    });
  };

  return (
    <View style={[styles.container, { paddingTop: top + 8 }]}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image source={brandMark} style={styles.brandMark} />
          <Text style={styles.brand}>{t('appName')}</Text>
        </View>
        <Pressable
          style={styles.roundButton}
          onPress={() => setSearchOpen((v) => !v)}
          accessibilityLabel={t('searchPlaceholder')}>
          <Ionicons name="search" size={20} color={colors.icon} />
        </Pressable>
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

      <Pressable style={styles.item} onPress={() => router.push('/settings')}>
        <Ionicons name="settings-outline" size={22} color={colors.icon} />
        <Text style={styles.itemText}>{t('settings')}</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={() => router.push('/settings')}>
        <Ionicons name="color-palette-outline" size={22} color={colors.icon} />
        <Text style={styles.itemText}>{t('drawerAppearance')}</Text>
      </Pressable>

      <View style={styles.separator} />

      <SectionList
        sections={sections}
        keyExtractor={(item) => String(item.id)}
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

      <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
        <Pressable style={styles.newChat} onPress={() => router.push('/new')}>
          <Ionicons name="create-outline" size={20} color={colors.accentText} />
          <Text style={styles.newChatText}>{t('newChat')}</Text>
        </Pressable>
        <Pressable style={styles.avatar} onPress={() => router.push('/settings')}>
          <Text style={styles.avatarText}>{t('avatarInitials')}</Text>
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
      paddingHorizontal: 20,
      paddingBottom: 12,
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
      fontSize: Type.large,
      fontWeight: '700',
      color: c.text,
    },
    roundButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: c.surface,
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
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 22,
      height: 48,
    },
    itemText: {
      fontSize: Type.body,
      color: c.text,
      fontWeight: '500',
    },
    separator: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.separator,
      marginHorizontal: 20,
      marginVertical: 12,
    },
    section: {
      fontSize: Type.small,
      color: c.textSecondary,
      paddingHorizontal: 22,
      marginBottom: 6,
    },
    list: {
      paddingHorizontal: 12,
      paddingBottom: 12,
    },
    chatRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: 12,
      paddingVertical: 12,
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
      paddingHorizontal: 16,
      paddingTop: 10,
      gap: 12,
    },
    newChat: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 50,
      borderRadius: Radius.pill,
      backgroundColor: c.accent,
    },
    newChatText: {
      color: c.accentText,
      fontSize: Type.body,
      fontWeight: '600',
    },
    avatar: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: c.avatar,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      color: '#FFFFFF',
      fontSize: Type.body,
      fontWeight: '600',
    },
  });
}
