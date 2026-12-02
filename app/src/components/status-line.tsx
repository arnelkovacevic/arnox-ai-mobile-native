// Statusna linija u chatu: kružni indikator, tekst koji se ispisuje slovo-po-slovo i tri tačkice
// odmah uz tekst koje se vrte. Tekst nema završne tačkice: tačkice su animirane (bez fiksnih).
// Nema naziva alata ni sadržaja, samo kategorija. Nestaje čim počne tekst odgovora (vidi chat-screen).
// Sa uključenim "smanji kretanje": tekst se pojavi odmah, a tačkice su statične.
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Type } from '@/constants/tokens';
import { TYPE_MS, typewriterSteps, typewriterText } from '@/chat/status-typing';
import { useTheme } from '@/theme/theme';

// Trajanja animacije (ms): jedan korak tačkice i ciklus pulsiranja teksta.
const DOT_STEP_MS = 300;
const DOT_CYCLE_MS = 1200;
const PULSE_MS = 1400;

// Ključ po tekstu: promjena statusa (drugi tekst) ponovo pokreće ispis; isti tekst ne pokreće ga ponovo.
export function StatusLine({ text, tool = false }: { text: string; tool?: boolean }) {
  return <StatusLineBody key={text} text={text} tool={tool} />;
}

function StatusLineBody({ text, tool }: { text: string; tool: boolean }) {
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const steps = useMemo(() => typewriterSteps(text), [text]);
  const lastIndex = steps.length - 1;
  const [index, setIndex] = useState(0);

  // Ispis: jedan korak svakih TYPE_MS, dok se ne dođe do punog teksta. Čisti se pri unmountu.
  useEffect(() => {
    if (reduce || index >= lastIndex) return;
    const id = setTimeout(() => setIndex((i) => i + 1), TYPE_MS);
    return () => clearTimeout(id);
  }, [index, lastIndex, reduce]);

  const shown = typewriterText(text, index, reduce);
  // Tačkice se pokrenu čim se pojavi prvo slovo.
  const showDots = shown.length > 0;

  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={colors.textSecondary} style={styles.spinner} />
      {/* Ikona alata samo kad radi alat (ne kad model razmišlja). */}
      {tool ? <Ionicons name="construct-outline" size={14} color={colors.textSecondary} style={styles.icon} /> : null}
      {reduce ? (
        <Text style={[styles.text, { color: colors.textSecondary }]}>{shown}</Text>
      ) : (
        <PulseText text={shown} color={colors.textSecondary} />
      )}
      {showDots ? (
        <View style={styles.dots}>
          <Dot delay={0} color={colors.textSecondary} animate={!reduce} />
          <Dot delay={1} color={colors.textSecondary} animate={!reduce} />
          <Dot delay={2} color={colors.textSecondary} animate={!reduce} />
        </View>
      ) : null}
    </View>
  );
}

// Tekst koji blago pulsira (neprozirnost 1 do 0.55), dok traje status.
function PulseText({ text, color }: { text: string; color: string }) {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.55, duration: PULSE_MS, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: PULSE_MS, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.Text style={[styles.text, { color, opacity }]}>{text}</Animated.Text>;
}

// Jedna tačkica (točka): svijetli u ciklusu pomjerenom za `delay` koraka. Sa `animate=false` je statična.
function Dot({ delay, color, animate }: { delay: number; color: string; animate: boolean }) {
  // Vrijednost se pravi jednom (lazy initializer), ne pri svakom renderovanju.
  const [opacity] = useState(() => new Animated.Value(0.2));
  useEffect(() => {
    if (!animate) {
      opacity.setValue(1);
      return;
    }
    opacity.setValue(0.2);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay * DOT_STEP_MS),
        Animated.timing(opacity, { toValue: 1, duration: DOT_STEP_MS, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.2, duration: DOT_STEP_MS, useNativeDriver: true }),
        Animated.delay(DOT_CYCLE_MS - delay * DOT_STEP_MS - 2 * DOT_STEP_MS),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [animate, delay, opacity]);
  // Tačka (.) stoji na istoj liniji kao slova, pa su tačkice tačno tamo gdje su bile tri tačke.
  return <Animated.Text style={[styles.dot, { color, opacity }]}>.</Animated.Text>;
}

// Sistemsko "smanji kretanje" (isti obrazac kao u animated-intro).
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (mounted) setReduce(v);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return reduce;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  spinner: {
    marginRight: 8,
  },
  icon: {
    marginRight: 6,
  },
  text: {
    fontSize: Type.body,
  },
  dots: {
    flexDirection: 'row',
  },
  dot: {
    fontSize: Type.body,
  },
});
