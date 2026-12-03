// Sidebar u stilu screenshota: brend i pretraga, navigacija (Nuova chat, Hub modela, Progetti,
// Libreria, Immagini, Addestra, Altro), lista razgovora po datumu i dugme za postavke dole.
// Stavke koje još nisu aktivne otvaraju poruku "Uskoro" (frontend je pripremljen).
import { useCallback, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { Image, Keyboard, Pressable, SectionList, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from '@/db';
import {
  deleteConversation,
  getConversationUuid,
  renameConversation,
  setPinned,
  type ListedConversation,
} from '@/db/conversations';
import { groupConversations, type SectionKey } from '@/chat/grouping';
import { Layout, Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import { useCallWithToast, useDialog, useToast } from '@/components/overlays';
import { useAppDrawer } from '@/components/app-drawer';
import { useTheme } from '@/theme/theme';
import { useProfile } from '@/profile/use-profile';
import { syncConversationDelete, syncConversationUpdate } from '@/chat/sync';
import { useConversations } from '@/chat/use-conversations';
import { notifyConversationsChanged } from '@/chat/conversationsStore';
import { profileInitials } from '@/profile/initials';
import { imagesOfConversation, purgeImagesNow } from '@/attachments/image-cleanup';


const brandMark = require('@/assets/images/logo.png');

type IconName = ComponentProps<typeof Ionicons>['name'];

// Visina kartice izbornika (četiri reda po 52 pt plus razmak), za pozicioniranje uz red.
const MENU_HEIGHT = 4 * 52 + 12;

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
  const drawer = useAppDrawer();
  // Odabir stavke zatvara meni, i kad je već otvorena ista ruta (npr. Nova chat na /new).
  const go = (href: Href) => {
    drawer.close();
    router.push(href);
  };
  const { top, bottom } = useSafeAreaInsets();
  const toast = useToast();
  const dialog = useDialog();
  const callSafe = useCallWithToast();
  const { colors, scheme } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [searchOpen, setSearchOpen] = useState(false);
  // Profil se čita pri svakom iscrtavanju (vraćanje sa ekrana Profil osvježava prikaz).
  // Profil je sa servera (vezan za prijavljeni račun).
  const { profile, avatarUri: profilePhoto } = useProfile();
  const fullNameValue = profile?.fullName ?? '';
  const nicknameValue = profile?.nickname ?? '';
  const initials = profileInitials(fullNameValue, nicknameValue || (profile?.email ?? ''));
  const footerName = fullNameValue || nicknameValue || profile?.email || t('appName');
  const [query, setQuery] = useState('');
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Dodir van polja za pretragu (stavke, lista, donji red) zatvara pretragu i briše upit.
  const closeSearch = useCallback(() => {
    if (!searchOpen) return;
    setSearchOpen(false);
    setQuery('');
    Keyboard.dismiss();
  }, [searchOpen]);
  // Lista se osvježava odmah pri svakoj promjeni razgovora (vidi conversationsStore).
  const items = useConversations(db, query);
  const reload = useCallback(() => notifyConversationsChanged(), []);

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
    // callSafe vraća rezultat funkcije; funkcija mora vratiti true da bi uspjeh bio vidljiv (inače se uspjeh ne javlja).
    const ok = await callSafe(async () => {
      await renameConversation(db, item.id, name);
      return true;
    }, t('errorGeneric'));
    if (ok === true) {
      // Lista se osvježava odmah, pa tek onda ide sinhronizacija (ne čeka mrežu).
      reload();
      await syncConversationUpdate(db, item.id, { title: name }, () => toast.show(t('syncLater'))).catch(() => undefined);
    }
  };

  const onTogglePin = async (item: ListedConversation) => {
    const ok = await callSafe(async () => {
      await setPinned(db, item.id, !item.pinned);
      return true;
    }, t('errorGeneric'));
    if (ok === true) {
      reload();
      await syncConversationUpdate(db, item.id, { pinned: !item.pinned }, () => toast.show(t('syncLater'))).catch(() => undefined);
    }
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
    // UUID se uzima prije lokalnog brisanja, da se isti razgovor obriše i na serveru.
    const uuid = await getConversationUuid(db, item.id).catch(() => null);
    const ok = await callSafe(async () => {
      await purgeImagesNow(db, await imagesOfConversation(db, item.id));
      await deleteConversation(db, item.id);
      return true;
    }, t('errorGeneric'));
    if (ok !== true) return;
    // Lokalno brisanje je gotovo: lista se odmah osvježava, a ako je obrisani chat otvoren, ulazi se u novi.
    reload();
    toast.show(t('chatDeleted'));
    if (pathname === `/chat/${item.id}`) router.replace('/new');
    await syncConversationDelete(db, uuid, () => toast.show(t('syncLater'))).catch(() => undefined);
  };

  // Izbornik uz chat (tri tačkice ili dugi pritisak), kao na slici 18: kartica uz red, bez naslova.
  const { height: winHeight, width: winWidth } = useWindowDimensions();
  const [menu, setMenu] = useState<{ item: ListedConversation; top: number } | null>(null);
  const panelWidth = winWidth * Layout.drawerWidthRatio;
  const menuWidth = Math.min(panelWidth - 24, 280);
  // Kad se meni zatvori (npr. dodir na glavni ekran), zatvara se i izbornik.
  const [wasOpen, setWasOpen] = useState(drawer.isOpen);
  if (wasOpen !== drawer.isOpen) {
    setWasOpen(drawer.isOpen);
    if (!drawer.isOpen) setMenu(null);
  }

  const openActions = (item: ListedConversation, pageY: number) => {
    const y = Math.max(top + 8, Math.min(pageY - 12, winHeight - bottom - MENU_HEIGHT - 12));
    setMenu({ item, top: y });
  };
  const runMenu = (action: (item: ListedConversation) => void | Promise<void>) => {
    if (!menu) return;
    const item = menu.item;
    setMenu(null);
    void action(item);
  };
  const menuItems: { key: string; label: string; icon: IconName; danger?: boolean; onPress?: () => void }[] = menu
    ? [
        { key: 'pin', label: menu.item.pinned ? t('unpin') : t('pin'), icon: menu.item.pinned ? 'pin' : 'pin-outline', onPress: () => runMenu(onTogglePin) },
        { key: 'rename', label: t('rename'), icon: 'pencil-outline', onPress: () => runMenu(onRename) },
        { key: 'delete', label: t('delete'), icon: 'trash-outline', danger: true, onPress: () => runMenu(onDelete) },
        { key: 'cancel', label: t('cancel'), icon: 'close-outline' },
      ]
    : [];

  // Navigacijske stavke: aktivne vode na rutu, ostale su "uskoro".
  const nav: { key: TKey; icon: IconName; onPress: () => void }[] = [
    { key: 'newChat', icon: 'create-outline', onPress: () => go('/new') },
    { key: 'navHub', icon: 'grid-outline', onPress: () => go('/hub') },
    { key: 'navProjects', icon: 'folder-outline', onPress: () => toast.show(t('comingSoonText')) },
    { key: 'navLibrary', icon: 'library-outline', onPress: () => toast.show(t('comingSoonText')) },
    { key: 'navImages', icon: 'image-outline', onPress: () => toast.show(t('comingSoonText')) },
    { key: 'navMore', icon: 'ellipsis-horizontal', onPress: () => toast.show(t('comingSoonText')) },
  ];

  return (
    <View style={[styles.container, { paddingTop: top + 8 }]}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image source={brandMark} style={styles.brandMark} />
          <Text style={styles.brand}>{t('sidebarBrand')}</Text>
        </View>
        <View style={styles.headerActions}>
          {/* Staklena lupa (kao na slici 16). */}
          <Pressable
            style={styles.glassCircle}
            onPress={() => setSearchOpen((v) => !v)}
            accessibilityLabel={t('searchPlaceholder')}>
            <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <Ionicons name="search" size={24} color={colors.icon} />
          </Pressable>
        </View>
      </View>

      {searchOpen && (
        <View style={styles.searchWrap}>
          <TextInput
            ref={searchRef}
            style={styles.search}
            placeholder={t('searchPlaceholder')}
            placeholderTextColor={colors.textSecondary}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoFocus
          />
          {query.length > 0 ? (
            <Pressable
              style={styles.clearSearch}
              hitSlop={8}
              accessibilityLabel={t('close')}
              onPress={() => {
                // Brisanje cijelog teksta, uz zadržavanje fokusa u polju.
                setQuery('');
                searchRef.current?.focus();
              }}>
              <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      )}

      <View style={styles.nav}>
        {nav.map((item) => (
          <Pressable key={item.key} style={styles.navItem} onPressIn={closeSearch} onPress={item.onPress}>
            <Ionicons name={item.icon} size={23} color={colors.icon} />
            <Text style={styles.navText}>{t(item.key)}</Text>
          </Pressable>
        ))}
      </View>
      {/* Razdjelnik između glavnih dugmadi i liste razgovora. */}
      <View style={styles.divider} />

      <SectionList
        onTouchStart={closeSearch}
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
              onPress={() => go(`/chat/${item.id}`)}
              onLongPress={(e) => openActions(item, e.nativeEvent.pageY)}>
              {item.pinned ? <Ionicons name="pin" size={13} color={colors.textSecondary} /> : null}
              <Text numberOfLines={1} style={styles.chatTitle}>
                {item.title}
              </Text>
              <Pressable hitSlop={10} onPress={(e) => openActions(item, e.nativeEvent.pageY)} accessibilityLabel={t('rename')}>
                <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
              </Pressable>
            </Pressable>
          );
        }}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
      />

      <View style={[styles.footer, { paddingBottom: bottom + 10 }]}>
        <Pressable style={styles.footerProfile} onPressIn={closeSearch} onPress={() => go('/settings/profile')} accessibilityLabel={t('navProfile')}>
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
        <Pressable style={styles.gear} onPress={() => go('/settings')} accessibilityLabel={t('settings')}>
          <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <Ionicons name="settings-outline" size={22} color={colors.icon} />
        </Pressable>
      </View>

      {menu ? (
        <View style={[styles.menuLayer, { width: winWidth, height: winHeight }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(null)} accessibilityLabel={t('cancel')} />
          <View style={[styles.menuCard, { top: menu.top, width: menuWidth }]}>
            <BlurView intensity={60} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            {menuItems.map((mi) => (
              <Pressable
                key={mi.key}
                style={[styles.menuRow, mi.key === 'cancel' && styles.menuCancel]}
                onPress={mi.onPress ?? (() => setMenu(null))}>
                <Ionicons name={mi.icon} size={22} color={mi.danger ? colors.danger : colors.text} />
                <Text style={[styles.menuText, mi.danger && { color: colors.danger }]}>{mi.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bg,
    },
    menuLayer: {
      position: 'absolute',
      left: 0,
      top: 0,
    },
    menuCard: {
      position: 'absolute',
      left: 12,
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: c.surface,
      paddingVertical: 6,
    },
    menuRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 18,
      height: 52,
    },
    menuCancel: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.separator,
    },
    menuText: {
      fontSize: 17,
      color: c.text,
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
      width: 36,
      height: 36,
      borderRadius: 9,
    },
    brand: {
      fontSize: 23,
      fontWeight: '700',
      color: c.text,
    },
    headerActions: {
      flexDirection: 'row',
      gap: 8,
    },
    roundButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchWrap: {
      marginHorizontal: 16,
      marginBottom: 8,
      justifyContent: 'center',
    },
    search: {
      height: 40,
      borderRadius: Radius.pill,
      paddingHorizontal: 14,
      paddingRight: 40,
      backgroundColor: c.surface,
      color: c.text,
      fontSize: Type.body,
    },
    clearSearch: {
      position: 'absolute',
      right: 10,
      height: 40,
      justifyContent: 'center',
    },
    glassCircle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    nav: {
      paddingHorizontal: 8,
      paddingBottom: 6,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.separator,
      marginHorizontal: 16,
      marginVertical: 12,
    },
    navItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      height: 50,
      paddingHorizontal: 12,
      borderRadius: 12,
    },
    navText: {
      fontSize: 19,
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
      paddingVertical: 14,
      paddingHorizontal: 12,
      gap: 8,
    },
    chatRowActive: {
      backgroundColor: c.surfaceHigh,
    },
    chatTitle: {
      flex: 1,
      fontSize: 18,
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
      width: 48,
      height: 48,
      borderRadius: 24,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
  });
}
