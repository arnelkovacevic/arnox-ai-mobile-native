// Libreria: slike i fajlovi koje si slala u chatovima. Kartice: Suggeriti (najnovije), Preferiti, Immagini, Tutti.
// Slika se otvara u pregledu (kao u chatu), fajl otvara chat u kojem je poslan. Pretraga je na dnu.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSearch } from '@/components/bottom-search';
import { useSQLiteContext } from '@/db';
import { listLibrary, type LibraryItem } from '@/db/library';
import { ImageViewerProvider, useImageViewer } from '@/components/image-viewer';
import { RoundHeaderButton, useSettingsStyles } from '@/components/settings-ui';
import { useAppDrawer } from '@/components/app-drawer';
import { useToast } from '@/components/overlays';
import { useLocalImage } from '@/attachments/use-local-image';
import { getConversationsVersion, subscribeConversations } from '@/chat/conversationsStore';
import { useOwner } from '@/projects/use-projects';
import { useI18n, type TKey } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { Palette } from '@/constants/tokens';

type Tab = 'suggested' | 'favorites' | 'images' | 'all';

const TABS: { key: Tab; label: TKey }[] = [
  { key: 'suggested', label: 'libTabSuggested' },
  { key: 'favorites', label: 'libTabFavorites' },
  { key: 'images', label: 'libTabImages' },
  { key: 'all', label: 'libTabAll' },
];

// Koliko najnovijih priloga ide u "Suggeriti".
const SUGGESTED_COUNT = 20;

export default function LibraryScreen() {
  const toast = useToast();
  const { t } = useI18n();
  // Slika se iz Libreria ne šalje ponovo; za ponovno slanje ide se u chat.
  return (
    <ImageViewerProvider onResend={async () => toast.show(t('libResendHint'))}>
      <LibraryContent />
    </ImageViewerProvider>
  );
}

function LibraryContent() {
  const db = useSQLiteContext();
  const router = useRouter();
  const drawer = useAppDrawer();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const settings = useSettingsStyles();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { owner } = useOwner();
  // Lista se osvježava pri svakoj promjeni razgovora (isto obavještenje kao sidebar).
  const version = useSyncExternalStore(subscribeConversations, getConversationsVersion, getConversationsVersion);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [tab, setTab] = useState<Tab>('suggested');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (owner === null) return;
    let alive = true;
    listLibrary(db, owner)
      .then((rows) => {
        if (alive) setItems(rows);
      })
      .catch(() => {
        if (alive) setItems([]);
      });
    return () => {
      alive = false;
    };
  }, [db, owner, version]);

  const visible = useMemo(() => {
    const byTab = (() => {
      switch (tab) {
        case 'favorites':
          return items.filter((i) => i.favorite);
        case 'images':
          return items.filter((i) => i.kind === 'image');
        case 'suggested':
          return items.slice(0, SUGGESTED_COUNT);
        default:
          return items;
      }
    })();
    const q = query.trim().toLowerCase();
    return q === '' ? byTab : byTab.filter((i) => i.name.toLowerCase().includes(q));
  }, [items, tab, query]);

  return (
    <View style={[settings.page, { paddingTop: top + 8 }]}>
      <View style={styles.header}>
        <RoundHeaderButton icon="menu" onPress={() => drawer.open()} label={t('navLibrary')} />
        <Text style={styles.title} numberOfLines={1}>
          {t('navLibrary')}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsScroll} contentContainerStyle={styles.tabs}>
        {TABS.map((tb) => {
          const on = tb.key === tab;
          return (
            <Pressable key={tb.key} style={[styles.tab, on && styles.tabOn]} onPress={() => setTab(tb.key)} accessibilityRole="tab">
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t(tb.label)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {owner === null || visible.length === 0 ? (
        <Text style={styles.empty}>{t('libEmpty')}</Text>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => String(item.serverId)}
          renderItem={({ item }) => <LibraryRow item={item} styles={styles} colors={colors} onDocument={(id) => router.push(`/chat/${id}`)} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottom + 80 }}
        />
      )}

      <BottomSearch value={query} onChangeText={setQuery} />
    </View>
  );
}

interface RowProps {
  item: LibraryItem;
  styles: LibraryStyles;
  colors: Palette;
  onDocument: (conversationId: number) => void;
}

// Jedan prilog: slika (sličica, otvara se u pregledu) ili fajl (otvara chat u kojem je poslan).
function LibraryRow({ item, styles, colors, onDocument }: RowProps) {
  const viewer = useImageViewer();
  const thumb = useLocalImage(item.kind === 'image' ? item.serverId : undefined);
  const open = () => {
    if (item.kind === 'image') viewer.open(item.serverId);
    else onDocument(item.conversationId);
  };
  const icon = item.kind === 'pdf' ? 'document-text-outline' : 'grid-outline';
  return (
    <Pressable style={styles.row} onPress={open} accessibilityRole="button" accessibilityLabel={item.name}>
      {item.kind === 'image' ? (
        thumb ? (
          <Image source={{ uri: thumb }} style={styles.thumb} />
        ) : (
          <View style={styles.thumb} />
        )
      ) : (
        <View style={styles.thumb}>
          <Ionicons name={icon} size={24} color={colors.icon} />
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {new Date(item.createdAt).toLocaleDateString()} · {item.conversationTitle}
        </Text>
      </View>
      {item.favorite ? <Ionicons name="bookmark" size={16} color={colors.textSecondary} /> : null}
    </Pressable>
  );
}

type LibraryStyles = ReturnType<typeof makeStyles>;

function makeStyles(c: Palette) {
  return StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    title: {
      flex: 1,
      textAlign: 'center',
      fontSize: 20,
      fontWeight: '600',
      color: c.text,
    },
    headerSpacer: {
      width: 44,
    },
    tabsScroll: {
      flexGrow: 0,
    },
    tabs: {
      paddingHorizontal: 16,
      gap: 8,
      paddingVertical: 8,
    },
    tab: {
      height: 40,
      paddingHorizontal: 18,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surface,
    },
    tabOn: {
      backgroundColor: c.surfaceHigh,
    },
    tabText: {
      fontSize: 16,
      color: c.textSecondary,
    },
    tabTextOn: {
      color: c.text,
      fontWeight: '600',
    },
    empty: {
      textAlign: 'center',
      color: c.textSecondary,
      marginTop: 40,
      fontSize: 16,
      paddingHorizontal: 32,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
    },
    thumb: {
      width: 56,
      height: 56,
      borderRadius: 14,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    rowText: {
      flex: 1,
    },
    rowName: {
      fontSize: 17,
      color: c.text,
    },
    rowSub: {
      fontSize: 13,
      color: c.textSecondary,
      marginTop: 2,
    },
    searchWrap: {
      position: 'absolute',
      left: 16,
      alignItems: 'center',
    },
    search: {
      height: 48,
      borderRadius: 24,
      overflow: 'hidden',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 18,
      width: '100%',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    searchInput: {
      flex: 1,
      fontSize: 16,
      color: c.text,
    },
  });
}
