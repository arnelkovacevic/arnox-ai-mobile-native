// Projekat: naslov sa folder ikonom, tri tačkice (uredi, obriši), lista razgovora i dugme Nova chat.
// Izbornik razgovora ima iste radnje kao bočni meni, plus "Ukloni iz projekta" (kao na slici 41).
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from '@/db';
import type { ListedConversation } from '@/db/conversations';
import { deleteProject, searchProjectConversations, setConversationProject } from '@/db/projects';
import { BottomSearch } from '@/components/bottom-search';
import { RoundHeaderButton, useSettingsStyles } from '@/components/settings-ui';
import { ActionMenu, type ActionItem } from '@/components/action-menu';
import { PinIcon } from '@/components/pin-icon';
import { useCallWithToast, useDialog } from '@/components/overlays';
import { getConversationsVersion, notifyConversationsChanged, subscribeConversations } from '@/chat/conversationsStore';
import { useChatActions } from '@/chat/use-chat-actions';
import { useOwner, useProject } from '@/projects/use-projects';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { Palette } from '@/constants/tokens';

// Visina kartice izbornika (za položaj uz red, da ne izađe ispod ekrana).
const MENU_HEIGHT = 4 * 52 + 12;

type Menu = { kind: 'project'; top: number } | { kind: 'chat'; item: ListedConversation; top: number } | null;

export default function ProjectScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  const settings = useSettingsStyles();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { height: winHeight } = useWindowDimensions();
  const dialog = useDialog();
  const callSafe = useCallWithToast();
  const { onRename, onTogglePin, onDelete } = useChatActions();

  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = Number(id);
  const { owner } = useOwner();
  const { project, chats, loaded } = useProject(owner, projectId);
  const [menu, setMenu] = useState<Menu>(null);
  // Pretraga razgovora u ovom projektu (po naslovu i sadržaju poruka).
  const [query, setQuery] = useState('');
  const q = query.trim();
  const version = useSyncExternalStore(subscribeConversations, getConversationsVersion, getConversationsVersion);
  const [found, setFound] = useState<ListedConversation[]>([]);
  useEffect(() => {
    if (owner === null || q === '') return;
    let alive = true;
    searchProjectConversations(db, owner, projectId, q)
      .then((rows) => {
        if (alive) setFound(rows);
      })
      .catch(() => {
        if (alive) setFound([]);
      });
    return () => {
      alive = false;
    };
  }, [db, owner, projectId, q, version]);
  const shown = q === '' ? chats : found;

  const onEditProject = () => router.push({ pathname: '/projects/new', params: { id: String(projectId) } });

  const onDeleteProject = async () => {
    const confirmed = await dialog.confirm({
      title: t('projectDeleteTitle'),
      message: t('projectDeleteMessage'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!confirmed) return;
    const ok = await callSafe(async () => {
      await deleteProject(db, projectId);
      return true;
    }, t('errorGeneric'));
    if (ok !== true) return;
    notifyConversationsChanged();
    router.replace('/projects');
  };

  const onRemoveFromProject = async (item: ListedConversation) => {
    const ok = await callSafe(async () => {
      await setConversationProject(db, item.id, null);
      return true;
    }, t('errorGeneric'));
    if (ok === true) notifyConversationsChanged();
  };

  const newChat = () => router.push({ pathname: '/new', params: { project: String(projectId) } });

  const menuItems: ActionItem[] =
    menu?.kind === 'project'
      ? [
          { key: 'edit', label: t('projectEdit'), icon: 'pencil-outline', onPress: onEditProject },
          { key: 'delete', label: t('projectDelete'), icon: 'trash-outline', danger: true, onPress: () => void onDeleteProject() },
        ]
      : menu?.kind === 'chat'
        ? [
            { key: 'pin', label: menu.item.pinned ? t('unpin') : t('pin'), iconNode: <PinIcon size={22} color={colors.text} filled={menu.item.pinned} />, onPress: () => void onTogglePin(menu.item) },
            { key: 'rename', label: t('rename'), icon: 'pencil-outline', onPress: () => void onRename(menu.item) },
            { key: 'remove', label: t('projectRemoveChat'), icon: 'folder-outline', onPress: () => void onRemoveFromProject(menu.item) },
            { key: 'delete', label: t('delete'), icon: 'trash-outline', danger: true, onPress: () => void onDelete(menu.item) },
          ]
        : [];

  const openChatMenu = (item: ListedConversation, pageY: number) => {
    const y = Math.max(top + 8, Math.min(pageY - 12, winHeight - bottom - MENU_HEIGHT - 12));
    setMenu({ kind: 'chat', item, top: y });
  };

  return (
    <View style={[settings.page, { paddingTop: top + 8 }]}>
      <View style={styles.header}>
        <RoundHeaderButton icon="chevron-back" onPress={() => router.back()} label={t('cancel')} />
        <View style={styles.titleWrap}>
          <Ionicons name="folder-outline" size={18} color={colors.text} />
          <Text style={styles.title} numberOfLines={1}>
            {project?.name ?? ''}
          </Text>
        </View>
        <RoundHeaderButton icon="ellipsis-horizontal" onPress={() => setMenu({ kind: 'project', top: top + 60 })} label={t('projectEdit')} />
      </View>

      {!loaded ? null : !project ? (
        <Text style={styles.missing}>{t('projectMissing')}</Text>
      ) : q === '' && chats.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Ionicons name="chatbubble-outline" size={36} color={colors.icon} />
          </View>
          <Text style={styles.emptyTitle}>{t('projectChatsEmptyTitle')}</Text>
          <Text style={styles.emptyText}>{t('projectChatsEmptyText')}</Text>
          <Pressable style={styles.pill} onPress={newChat}>
            <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <Text style={styles.pillText}>{t('projectNewChat')}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: bottom + 150, paddingHorizontal: 10, paddingTop: 6 }} keyboardShouldPersistTaps="handled">
          {q !== '' && shown.length === 0 ? <Text style={styles.missing}>{t('searchNone')}</Text> : null}
          {shown.map((c) => (
            <Pressable
              key={String(c.id)}
              style={styles.chatRow}
              onPress={() => router.push(`/chat/${c.id}`)}
              onLongPress={(e) => openChatMenu(c, e.nativeEvent.pageY)}>
              {c.pinned ? <PinIcon size={14} color={colors.textSecondary} filled /> : null}
              <Text numberOfLines={1} style={styles.chatTitle}>
                {c.title}
              </Text>
              <Pressable hitSlop={10} onPress={(e) => openChatMenu(c, e.nativeEvent.pageY)} accessibilityLabel={t('rename')}>
                <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
              </Pressable>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {project && chats.length > 0 ? (
        <View style={[styles.bottomBar, { paddingBottom: bottom + 76 }]} pointerEvents="box-none">
          <Pressable style={styles.bottomPill} onPress={newChat}>
            <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <Ionicons name="create-outline" size={20} color={colors.icon} />
            <Text style={styles.pillText}>{t('projectNewChat')}</Text>
          </Pressable>
        </View>
      ) : null}

      {project && chats.length > 0 ? <BottomSearch value={query} onChangeText={setQuery} /> : null}

      {menu ? <ActionMenu items={menuItems} top={menu.top} side={menu.kind === 'project' ? 'right' : 'left'} onClose={() => setMenu(null)} /> : null}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    titleWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 8,
    },
    title: {
      flexShrink: 1,
      fontSize: 19,
      fontWeight: '600',
      color: c.text,
    },
    missing: {
      textAlign: 'center',
      color: c.textSecondary,
      marginTop: 40,
      fontSize: 16,
    },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 80,
    },
    emptyIcon: {
      width: 92,
      height: 92,
      borderRadius: 46,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 22,
    },
    emptyTitle: {
      fontSize: 21,
      fontWeight: '600',
      color: c.text,
      textAlign: 'center',
      marginBottom: 8,
    },
    emptyText: {
      fontSize: 16,
      color: c.textSecondary,
      textAlign: 'center',
      lineHeight: 22,
      marginBottom: 26,
    },
    pill: {
      height: 56,
      minWidth: 220,
      borderRadius: 28,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 28,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    pillText: {
      fontSize: 18,
      fontWeight: '600',
      color: c.text,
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
    chatTitle: {
      flex: 1,
      fontSize: 18,
      color: c.text,
    },
    bottomBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
    },
    bottomPill: {
      height: 52,
      minWidth: 200,
      borderRadius: 26,
      overflow: 'hidden',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingHorizontal: 24,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
  });
}
