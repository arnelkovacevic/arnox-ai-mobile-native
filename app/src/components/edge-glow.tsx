// Suptilan sjaj po ivici ekrana u praznom chatu: gradijent u boji naglaska (iz teme).
// Sjaj sporo pulsira i po ivici putuje valovit talas (svaki segment ima malo pomaknutu fazu).
// Ne prima dodir. Kad je uključeno "smanji kretanje", sjaj miruje.
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '@/theme/theme';

const EDGE = 40; // debljina sjaja po ivici (px): tanji sjaj
const MAX_OPACITY = 0.26; // subtilno: najjače pulsiranje
const MIN_OPACITY = 0.09;
// Svaka ivica diše svojim tempom i sa svojim pomakom u startu, pa se boja ne pali i gasi svuda istovremeno.
const BREATH = {
  top: { period: 4200, delay: 0 },
  bottom: { period: 5100, delay: 900 },
  left: { period: 3600, delay: 1800 },
  right: { period: 4700, delay: 2700 },
} as const;
const WAVE_MS = 6000; // jedan obilazak talasa po ivici
const WAVE_COUNT = 1.5; // koliko talasa stane na jednu ivicu
const SEGMENTS = 48; // segmenti po ivici (što više, to glatkije)

const AnimatedRect = Animated.createAnimatedComponent(Rect);

interface SegmentProps {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  index: number;
  phase: SharedValue<number>;
  breath: SharedValue<number>;
}

// Jedan segment ivice: providnost zavisi od položaja na ivici (talas) i od disanja.
function Segment({ x, y, width, height, fill, index, phase, breath }: SegmentProps) {
  const animatedProps = useAnimatedProps(() => {
    const wave = 0.5 + 0.5 * Math.sin(phase.value - (index / SEGMENTS) * 2 * Math.PI * WAVE_COUNT);
    const level = MIN_OPACITY + (MAX_OPACITY - MIN_OPACITY) * wave;
    return { fillOpacity: level * (0.75 + 0.25 * breath.value) };
  });
  return <AnimatedRect x={x} y={y} width={width} height={height} fill={fill} animatedProps={animatedProps} />;
}

export function EdgeGlow() {
  const { colors } = useTheme();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [reduce, setReduce] = useState(false);
  const phase = useSharedValue(0); // položaj talasa (radijani)
  const breathTop = useSharedValue(0); // disanje po ivici, 0..1
  const breathBottom = useSharedValue(0);
  const breathLeft = useSharedValue(0);
  const breathRight = useSharedValue(0);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (alive) setReduce(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (reduce) return;
    phase.value = withRepeat(withTiming(2 * Math.PI, { duration: WAVE_MS, easing: Easing.linear }), -1, false);
    const breathe = (sv: SharedValue<number>, edge: keyof typeof BREATH) => {
      const { period, delay } = BREATH[edge];
      sv.value = withDelay(
        delay,
        withRepeat(withTiming(1, { duration: period / 2, easing: Easing.inOut(Easing.sin) }), -1, true)
      );
    };
    breathe(breathTop, 'top');
    breathe(breathBottom, 'bottom');
    breathe(breathLeft, 'left');
    breathe(breathRight, 'right');
  }, [reduce, phase, breathTop, breathBottom, breathLeft, breathRight]);

  const accent = colors.accent;
  const segs: React.ReactElement[] = [];
  if (size) {
    // Granice segmenata su cijeli brojevi i susjedni segmenti tačno naležu (bez preklapanja),
    // pa se na spojevima ne sabira providnost (nema svijetlih crta) i nema rupa.
    const bounds = (total: number) => Array.from({ length: SEGMENTS + 1 }, (_, k) => Math.round((k * total) / SEGMENTS));
    const bx = bounds(size.w);
    const by = bounds(size.h);
    for (let k = 0; k < SEGMENTS; k++) {
      // Gore i dolje: segmenti idu po širini. Lijevo i desno: po visini.
      segs.push(
        <Segment key={`t${k}`} phase={phase} breath={breathTop} index={k} x={bx[k]} y={0} width={bx[k + 1] - bx[k]} height={EDGE} fill="url(#edge-top)" />,
        <Segment key={`b${k}`} phase={phase} breath={breathBottom} index={k} x={bx[k]} y={size.h - EDGE} width={bx[k + 1] - bx[k]} height={EDGE} fill="url(#edge-bottom)" />,
        <Segment key={`l${k}`} phase={phase} breath={breathLeft} index={k} x={0} y={by[k]} width={EDGE} height={by[k + 1] - by[k]} fill="url(#edge-left)" />,
        <Segment key={`r${k}`} phase={phase} breath={breathRight} index={k} x={size.w - EDGE} y={by[k]} width={EDGE} height={by[k + 1] - by[k]} fill="url(#edge-right)" />
      );
    }
  }

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size ? (
        <Svg width={size.w} height={size.h}>
          <Defs>
            {/* Gore: od naglaska prema providnom (ka unutrašnjosti ekrana). */}
            <LinearGradient id="edge-top" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={accent} stopOpacity="1" />
              <Stop offset="1" stopColor={accent} stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="edge-bottom" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={accent} stopOpacity="1" />
              <Stop offset="1" stopColor={accent} stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="edge-left" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={accent} stopOpacity="1" />
              <Stop offset="1" stopColor={accent} stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="edge-right" x1="1" y1="0" x2="0" y2="0">
              <Stop offset="0" stopColor={accent} stopOpacity="1" />
              <Stop offset="1" stopColor={accent} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {segs}
        </Svg>
      ) : null}
    </View>
  );
}
