// Zajednički donji modal (bottom sheet) za modale "+" i izbor modela. Nije native modal: iscrtava se
// preko ekrana, pa je isti na telefonu i na webu. Pozadina je ODVOJENA od sadržaja, pa skrolovanje
// unutra nikad ne zatvara modal. Zaglavlje: naslov u sredini i staklen X desno (bez praznog dugmeta).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Dimensions, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';
import { useKeyboardHeight } from '@/components/use-keyboard-height';

interface Props {
  visible: boolean;
  title: string;
  // Ikona uz naslov (npr. ikona modela). Opcionalno.
  titleIcon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

export function BottomSheet({ visible, title, titleIcon, onClose, children }: Props) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [dragY] = useState(() => new Animated.Value(0));
  // Kad je tastatura otvorena, prozor se diže iznad nje i skraćuje se (sadržaj se skroluje).
  const keyboardHeight = useKeyboardHeight();

  // Ulazak: prozor klizi odozdo kad se otvori (bez nativnog modala, pa nema zaključavanja ekrana).
  useEffect(() => {
    if (!visible) return;
    dragY.setValue(600);
    Animated.timing(dragY, { toValue: 0, duration: 220, useNativeDriver: true }).start();
  }, [visible, dragY]);

  // Zatvaranje: vraća pomak na nulu (da sljedeće otvaranje počne čisto), pa javi roditelju.
  const dismiss = useCallback(() => {
    dragY.setValue(0);
    onClose();
  }, [dragY, onClose]);

  // Povlačenje ručke ili zaglavlja nadolje zatvara modal (ili se vraća ako je kratko).
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) dragY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 120 || g.vy > 0.9) {
            Animated.timing(dragY, { toValue: 900, duration: 180, useNativeDriver: true }).start(() => dismiss());
          } else {
            Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
      }),
    [dragY, dismiss]
  );

  // Povlačenje sadržaja nadolje dok je na vrhu (iOS odbijanje): sheet prati prst, a pušten daleko zatvara.
  const onScroll = (y: number) => {
    if (y < 0) dragY.setValue(-y);
  };
  const onScrollEnd = (y: number) => {
    if (y < -80) {
      Animated.timing(dragY, { toValue: 900, duration: 180, useNativeDriver: true }).start(() => dismiss());
    } else {
      Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
    }
  };

  // Zatvoreno: ništa se ne iscrtava (ni dodiri ni sloj iznad ekrana).
  if (!visible) return null;

  return (
    <View style={[styles.root, StyleSheet.absoluteFill]}>
      <View style={styles.root}>
        {/* Pozadina je sloj ispod prozora: dodir na nju zatvara prozor, ali sadržaj nije njen dio. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel="close">
          <BlurView intensity={35} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        </Pressable>
        <Animated.View
          style={[
            styles.sheet,
            { marginBottom: keyboardHeight, maxHeight: (Dimensions.get('window').height - keyboardHeight) * 0.88 },
            { transform: [{ translateY: dragY }] },
          ]}>
          <View {...pan.panHandlers}>
            <View style={styles.handle} />
            <View style={styles.header}>
            <View style={styles.spacer} />
            <View style={styles.titleRow}>
              {titleIcon ? <View style={styles.titleIcon}>{titleIcon}</View> : null}
              <Text style={[styles.title, titleIcon ? styles.titleWithIcon : null]} numberOfLines={1}>
                {title}
              </Text>
            </View>
              <Pressable style={styles.glass} onPress={dismiss} hitSlop={8} accessibilityLabel="close">
                <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
                <Ionicons name="close" size={18} color={colors.icon} />
              </Pressable>
            </View>
          </View>
          {/* Sadržaj se skroluje sam; povlačenje na vrhu nadolje zatvara modal. */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(e) => onScroll(e.nativeEvent.contentOffset.y)}
            onScrollEndDrag={(e) => onScrollEnd(e.nativeEvent.contentOffset.y)}>
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: c.overlay,
      zIndex: 100,
    },
    sheet: {
      maxHeight: Dimensions.get('window').height * 0.88,
      backgroundColor: c.surface,
      borderTopLeftRadius: Radius.card,
      borderTopRightRadius: Radius.card,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 28,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 5,
      borderRadius: 3,
      backgroundColor: c.border,
      marginBottom: 6,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    spacer: {
      width: 44,
      height: 44,
    },
    glass: {
      width: 44,
      height: 44,
      borderRadius: 22,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    titleRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    titleIcon: {
      width: 26,
      height: 26,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titleWithIcon: {
      flex: 0,
      flexShrink: 1,
    },
    title: {
      flex: 1,
      fontSize: Type.title,
      fontWeight: '600',
      color: c.text,
      textAlign: 'center',
    },
    body: {
      flexGrow: 0,
      flexShrink: 1,
    },
    bodyContent: {
      gap: 6,
      paddingBottom: 12,
    },
  });
}
