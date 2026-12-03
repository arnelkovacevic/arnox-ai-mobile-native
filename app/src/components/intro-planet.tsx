// Planeta za uvod: znak ARNOX AI STUDIO kao planeta u sredini, sa tri orbite iz različitih smjerova.
// Sateliti prolaze ispred ili iza planete (zavisno od položaja na orbiti), i svaki ima svoju osu
// i sopstveno okretanje. Ako je uključeno "smanji kretanje", orbite miruju.
import { memo, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import type { Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

const planet = require('@/assets/images/planet.png');

const PLANET = 176; // prečnik planete (px)
// Osa planete: duža od planete, crta je ISPOD planete (ne prelazi preko znaka),
// pa se vide samo krajevi koji izlaze, i blijede prema vrhu.
const AXIS_LEN = 300; // ukupna dužina ose (px)
const AXIS_SEGMENTS = 12; // broj segmenata za blijeđenje
const STAGE = 340; // prostor za orbite (px)

interface OrbitSpec {
  radius: number; // poluprečnik orbite (px)
  squash: number; // 1 = kružnica, manje = elipsa (nagnuta orbita)
  tilt: number; // nagib orbite (stepeni)
  period: number; // trajanje jednog kruga (ms)
  reverse: boolean; // smjer kretanja
  offset: number; // početni položaj (stepeni)
  size: number; // prečnik satelita (px)
}

// Tri orbite: jedna skoro horizontalna, jedna gotovo vertikalna, jedna u kosom položaju.
const ORBITS: OrbitSpec[] = [
  { radius: 128, squash: 0.36, tilt: -16, period: 16000, reverse: false, offset: 0, size: 14 },
  { radius: 150, squash: 0.3, tilt: 66, period: 24000, reverse: true, offset: 140, size: 10 },
  { radius: 104, squash: 0.52, tilt: 30, period: 11000, reverse: false, offset: 250, size: 8 },
];

const DEG = Math.PI / 180;

// Položaj satelita na orbiti. depth > 0 znači da je satelit ispred planete.
function orbitPoint(angleDeg: number, spec: OrbitSpec): { x: number; y: number; depth: number } {
  'worklet';
  const a = angleDeg * DEG;
  const x0 = spec.radius * Math.cos(a);
  const y0 = spec.radius * spec.squash * Math.sin(a);
  const t = spec.tilt * DEG;
  const x = x0 * Math.cos(t) - y0 * Math.sin(t);
  const y = x0 * Math.sin(t) + y0 * Math.cos(t);
  return { x, y, depth: Math.sin(a) };
}

function Satellite({
  spec,
  progress,
  spin,
  layer,
  color,
}: {
  spec: OrbitSpec;
  progress: SharedValue<number>;
  spin: SharedValue<number>;
  layer: 'back' | 'front';
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    const p = spec.reverse ? -progress.value : progress.value;
    const { x, y, depth } = orbitPoint(p + spec.offset, spec);
    // Iza planete: manji i prigušen. Ispred: veći i jasan.
    const visible = layer === 'front' ? depth >= 0 : depth < 0;
    const scale = 0.82 + 0.18 * ((depth + 1) / 2);
    return {
      opacity: visible ? 0.4 + 0.6 * ((depth + 1) / 2) : 0,
      transform: [{ translateX: x }, { translateY: y }, { scale }],
    };
  });

  // Osa satelita je kratka linija; prstenasti dio se okreće oko nje (scaleX = cos).
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.cos(spin.value * DEG) }],
  }));

  const d = spec.size;
  return (
    <Animated.View style={[styles.center, style]} pointerEvents="none">
      <View style={[styles.satBody, { width: d, height: d, borderRadius: d / 2, backgroundColor: color }]} />
      <Animated.View
        style={[
          styles.satRing,
          { width: d * 2.4, height: d * 2.4, borderRadius: d * 1.2, borderColor: color },
          ringStyle,
        ]}
      />
      <View style={[styles.satAxis, { width: d * 3.4, backgroundColor: color, transform: [{ rotate: '28deg' }] }]} />
    </Animated.View>
  );
}

// Kosa crta preko planete (kao na Grok znaku): sužava se na oba kraja, sa mekšim sjajem iza.
// Sastavljena je od dva trougla (border trik), pa nema novih zavisnosti.
function IntroPlanetBase({ reduce }: { reduce: boolean }) {
  const { colors } = useTheme();
  const styles2 = useMemo(() => makeStyles(colors), [colors]);

  const p0 = useSharedValue(0);
  const p1 = useSharedValue(0);
  const p2 = useSharedValue(0);
  const s0 = useSharedValue(0);
  const s1 = useSharedValue(0);
  const s2 = useSharedValue(0);
  const progress = [p0, p1, p2];
  const spins = [s0, s1, s2];

  // Orbite i okretanje satelita (ako nije smanjeno kretanje).
  useEffect(() => {
    if (reduce) return;
    ORBITS.forEach((spec, i) => {
      progress[i].value = withRepeat(withTiming(360, { duration: spec.period, easing: Easing.linear }), -1, false);
    });
    spins.forEach((sv, i) => {
      sv.value = withRepeat(withTiming(360, { duration: 2000 + i * 900, easing: Easing.linear }), -1, false);
    });
    // Sami shared values se ne mijenjaju; efekat zavisi samo od reduce.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  return (
    <View style={styles2.stage} accessible={false}>
      {/* Staze orbita (iza planete) */}
      {ORBITS.map((spec, i) => (
        <View
          key={`path-${i}`}
          pointerEvents="none"
          style={[
            styles2.path,
            {
              width: spec.radius * 2,
              height: spec.radius * 2,
              borderRadius: spec.radius,
              transform: [{ rotate: `${spec.tilt}deg` }, { scaleY: spec.squash }],
            },
          ]}
        />
      ))}

      {/* Sateliti iza planete */}
      {ORBITS.map((spec, i) => (
        <Satellite key={`back-${i}`} spec={spec} progress={progress[i]} spin={spins[i]} layer="back" color={colors.accent} />
      ))}

      {/* Osa ispod planete: vidi se samo ono što izlazi van znaka */}
      <View style={styles2.axisWrap} pointerEvents="none">
        {axisSegments(colors.accent)}
      </View>

      {/* Planeta: znak u krugu, sa sjajem */}
      <View style={styles2.planetGlow}>
        <Image source={planet} style={styles2.planet} resizeMode="cover" />
      </View>

      {/* Sateliti ispred planete */}
      {ORBITS.map((spec, i) => (
        <Satellite key={`front-${i}`} spec={spec} progress={progress[i]} spin={spins[i]} layer="front" color={colors.text} />
      ))}
    </View>
  );
}

// Segmenti ose: prozirnost pada prema vrhu (vanjski dio), unutrašnji dio je pokriven planetom.
function axisSegments(color: string) {
  const segW = AXIS_LEN / AXIS_SEGMENTS;
  return Array.from({ length: AXIS_SEGMENTS }, (_, i) => {
    const center = (i + 0.5) * segW - AXIS_LEN / 2;
    const dist = Math.abs(center);
    const fade = Math.min(1, Math.max(0, 1 - (dist - PLANET / 2) / (AXIS_LEN / 2 - PLANET / 2)));
    return (
      <View
        key={`axis-${i}`}
        style={{ width: segW, height: 2, backgroundColor: color, opacity: 0.8 * fade }}
      />
    );
  });
}

export const IntroPlanet = memo(IntroPlanetBase);

// Ista planeta kao u uvodu, smanjena transformacijom (npr. kao znak na praznom chatu). Zauzima prostor
// srazmjeran veličini, pa ne gura raspored. Poštuje "smanji kretanje".
export function PlanetMark({ scale = 0.45 }: { scale?: number }) {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (alive) setReduce(v);
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <View style={{ width: STAGE * scale, height: STAGE * scale, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
      <View style={{ transform: [{ scale }] }}>
        <IntroPlanet reduce={reduce} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  satBody: {
    position: 'absolute',
  },
  satRing: {
    position: 'absolute',
    borderWidth: 1,
    opacity: 0.7,
  },
  satAxis: {
    position: 'absolute',
    height: 1.5,
    opacity: 0.8,
  },
});

function makeStyles(c: Palette) {
  return StyleSheet.create({
    stage: {
      width: STAGE,
      height: STAGE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    path: {
      position: 'absolute',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      opacity: 0.8,
    },
    planetGlow: {
      width: PLANET,
      height: PLANET,
      borderRadius: PLANET / 2,
      shadowColor: c.accent,
      shadowOpacity: 0.6,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 0 },
      elevation: 12,
    },
    planet: {
      width: PLANET,
      height: PLANET,
      borderRadius: PLANET / 2,
    },
    axisWrap: {
      ...StyleSheet.absoluteFill,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      transform: [{ rotate: '-23deg' }],
    },
  });
}
