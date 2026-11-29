// Drawer s listom chatova. Bez navigacijskog headera: ekrani imaju vlastitu gornju traku (kao u screenshotovima).
import { useWindowDimensions } from 'react-native';
import { Drawer } from 'expo-router/drawer';
import { DrawerContent } from '@/components/drawer-content';
import { Layout } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

export default function DrawerLayout() {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();

  return (
    <Drawer
      drawerContent={() => <DrawerContent />}
      screenOptions={{
        headerShown: false,
        drawerStyle: { width: width * Layout.drawerWidthRatio, backgroundColor: colors.bg },
        sceneStyle: { backgroundColor: colors.bg },
        overlayColor: colors.overlay,
      }}>
      <Drawer.Screen name="new" />
      <Drawer.Screen name="chat/[id]" options={{ drawerItemStyle: { display: 'none' } }} />
    </Drawer>
  );
}
