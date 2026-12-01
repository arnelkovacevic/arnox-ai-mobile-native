// Uvod (intro): planeta ARNOX AI STUDIO sa orbitama i satelitima (intro-planet.tsx), naslovi koji se
// rastvaraju riječ po riječ (ista pet rečenica), i staklena pilula "Počni". Boje dolaze iz teme
// (naglasak). Ako je u sistemu uključeno "smanji kretanje", orbite miruju i prelazi su kraći.
import { memo, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { useI18n } from '@/i18n';
import { Radius, type Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';
import { IntroPlanet } from '@/components/intro-planet';

// Vrijeme (ms): ulazak, zadržavanje, izlazak.
const ENTER_MS = 900;
const HOLD_MS = 1700;
const EXIT_MS = 500;

function Word({ word, index, count, enter, styles }: {
  word: string;
  index: number;
  count: number;
  enter: { value: number };
  styles: Styles;
}) {
  // Svaka riječ kasni malo više; ulazi uz blagi pomak i zumiranje (efekat rastvaranja).
  const start = (index / Math.max(count + 2, 1)) * 0.6;
  const style = useAnimatedStyle(() => {
    const p = interpolate(enter.value, [start, Math.min(1, start + 0.45)], [0, 1], 'clamp');
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * 10 }, { scale: 0.96 + p * 0.04 }],
    };
  });
  return <Animated.Text style={[styles.word, style]}>{word}</Animated.Text>;
}

// busy: dugme prikazuje spinner umjesto teksta (dok se provjerava prijava i dok se ne uđe u aplikaciju).
function AnimatedIntroBase({ onStart, busy = false }: { onStart: () => void; busy?: boolean }) {
  const { colors, scheme } = useTheme();
  const { tList, t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const titles = tList('introTitles');
  const [index, setIndex] = useState(0);
  const [reduce, setReduce] = useState(false);

  const enter = useSharedValue(0);
  const button = useSharedValue(0);

  // Sistemsko "smanji kretanje".
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (mounted) setReduce(v);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Dugme se pojavi nakon uvoda.
  useEffect(() => {
    button.value = withDelay(reduce ? 200 : 1400, withTiming(1, { duration: reduce ? 150 : 500 }));
  }, [reduce, button]);

  // Ciklus naslova: ulaz, zadržavanje, izlaz, sljedeći.
  useEffect(() => {
    const enterMs = reduce ? 200 : ENTER_MS;
    const exitMs = reduce ? 150 : EXIT_MS;
    const holdMs = reduce ? 1800 : HOLD_MS;
    enter.value = withTiming(1, { duration: enterMs, easing: Easing.out(Easing.cubic) });
    const exitTimer = setTimeout(() => {
      enter.value = withTiming(0, { duration: exitMs, easing: Easing.in(Easing.cubic) });
    }, enterMs + holdMs);
    const nextTimer = setTimeout(() => {
      setIndex((i) => (i + 1) % titles.length);
    }, enterMs + holdMs + exitMs + 60);
    return () => {
      clearTimeout(exitTimer);
      clearTimeout(nextTimer);
    };
  }, [index, reduce, enter, titles.length]);

  const buttonStyle = useAnimatedStyle(() => ({
    opacity: button.value,
    transform: [{ translateY: (1 - button.value) * 12 }],
  }));

  const words = (titles[index] ?? titles[0]).split(' ');

  return (
    <View style={styles.wrap}>
      <View style={styles.center}>
        <IntroPlanet reduce={reduce} />

        <View style={styles.titleBox} accessibilityLiveRegion="polite">
          <View style={styles.titleRow}>
            {words.map((w, i) => (
              <Word key={`${index}-${i}`} word={w} index={i} count={words.length} enter={enter} styles={styles} />
            ))}
          </View>
        </View>
      </View>

      <Animated.View style={[styles.buttonWrap, buttonStyle]}>
        <Pressable onPress={onStart} disabled={busy} accessibilityRole="button" accessibilityLabel={t('start')} accessibilityState={{ busy }}>
          <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={styles.pill}>
            {busy ? <ActivityIndicator color={colors.accent} /> : <Text style={styles.pillText}>{t('start')}</Text>}
          </BlurView>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export const AnimatedIntro = memo(AnimatedIntroBase);

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(c: Palette) {
  return StyleSheet.create({
    wrap: {
      flex: 1,
      justifyContent: 'space-between',
      paddingTop: 80,
      paddingBottom: 60,
      paddingHorizontal: 24,
    },
    center: {
      alignItems: 'center',
      gap: 16,
    },
    titleBox: {
      minHeight: 110,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    titleRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 8,
    },
    word: {
      color: c.text,
      fontSize: 30,
      fontWeight: '600',
      textAlign: 'center',
    },
    buttonWrap: {
      alignItems: 'stretch',
    },
    pill: {
      height: 56,
      borderRadius: Radius.pill,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    pillText: {
      color: c.accent,
      fontSize: 18,
      fontWeight: '600',
    },
  });
}
