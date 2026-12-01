// Ekrani chata koji su u bočnom meniju. Meni je vlastita komponenta (AppDrawer), ne expo-router Drawer,
// jer native ekrani Drawer-a ignorišu zaobljene uglove (vidi components/app-drawer.tsx).
import { Slot } from 'expo-router';
import { AppDrawer } from '@/components/app-drawer';

export default function DrawerLayout() {
  return (
    <AppDrawer>
      <Slot />
    </AppDrawer>
  );
}
