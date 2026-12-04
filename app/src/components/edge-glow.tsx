// Suptilan sjaj po ivici ekrana u praznom chatu: gradijent u boji naglaska (iz teme).
// Sjaj sporo pulsira i po ivici putuje valovit talas. Animira se SAMO providnost običnih View-ova
// na UI niti (useAnimatedStyle), a SVG gradijenti i maske su statični (nema JS posla po frejmu).
// Segmenti se preklapaju 50% sa susjedima, a providnost im opada prema krajevima (Hann prozor),
// pa nema tvrdih ivica ni linija između segmenata. Ne prima dodir. Kad je uključeno "smanji kretanje", sjaj miruje.
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTheme } from '@/theme/theme';

const EDGE = 40; // debljina sjaja po ivici (px): tanji sjaj
const MAX_OPACITY = 0.26; // subtilno: najjače pulsiranje
const MIN_OPACITY = 0.09;
const WAVE_MS = 6000; // jedan obilazak talasa po ivici
const WAVE_COUNT = 1.5; // koliko talasa stane na jednu ivicu
const INTRO_MS = 1400; // koliko traje lagano pojavljivanje iz pozadine
const SEGMENTS = 24; // centara po ivici (segment je dvostruko širi i preklapa se sa susjedima)

// Svaka ivica diše svojim tempom i sa svojim pomakom u startu, pa se boja ne gasi i ne pali svuda istovremeno.
const BREATH = {
  top: { period: 4200, delay: 0 },
  bottom: { period: 5100, delay: 900 },
  left: { period: 3600, delay: 1800 },
  right: { period: 4700, delay: 2700 },
} as const;

type Edge = keyof typeof BREATH;

type Dir = { x1: string; y1: string; x2: string; y2: string };

// Okomito na ivicu: od naglaska (uz ivicu) prema providnom (ka unutrašnjosti ekrana).
const ACROSS: Record<Edge, Dir> = {
  top: { x1: '0', y1: '0', x2: '0', y2: '1' },
  bottom: { x1: '0', y1: '1', x2: '0', y2: '0' },
  left: { x1: '0', y1: '0', x2: '1', y2: '0' },
  right: { x1: '1', y1: '0', x2: '0', y2: '0' },
};

// Duž ivice: Hann prozor (0 na krajevima, 1 u sredini), da se segmenti stope bez spoja.
const ALONG: Record<Edge, Dir> = {
  top: { x1: '0', y1: '0', x2: '1', y2: '0' },
  bottom: { x1: '0', y1: '0', x2: '1', y2: '0' },
  left: { x1: '0', y1: '0', x2: '0', y2: '1' },
  right: { x1: '0', y1: '0', x2: '0', y2: '1' },
};

interface SegmentProps {
  edge: Edge;
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
  accent: string;
  phase: SharedValue<number>;
  breath: SharedValue<number>;
}

// Jedan segment: providnost zavisi od položaja na ivici (talas) i od disanja. Radi na UI niti.
function Segment({ edge, index, left, top, width, height, accent, phase, breath }: SegmentProps) {
  const style = useAnimatedStyle(() => {
    // Središte segmenta je na (index + 0.5) / SEGMENTS dužine ivice.
    const wave = 0.5 + 0.5 * Math.sin(phase.value - ((index + 0.5) / SEGMENTS) * 2 * Math.PI * WAVE_COUNT);
    const level = MIN_OPACITY + (MAX_OPACITY - MIN_OPACITY) * wave;
    return { opacity: level * (0.75 + 0.25 * breath.value) };
  });
  const across = ACROSS[edge];
  const along = ALONG[edge];
  return (
    <Animated.View style={[{ position: 'absolute', left, top, width, height }, style]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={`across-${edge}`} x1={across.x1} y1={across.y1} x2={across.x2} y2={across.y2}>
            <Stop offset="0" stopColor={accent} stopOpacity="1" />
            <Stop offset="1" stopColor={accent} stopOpacity="0" />
          </LinearGradient>
          {/* Hann prozor duž ivice (aproksimiran stopovima): svjetlo je u sredini, na krajevima nema ničega. */}
          <LinearGradient id={`along-${edge}`} x1={along.x1} y1={along.y1} x2={along.x2} y2={along.y2}>
            <Stop offset="0" stopColor="#000000" stopOpacity="1" />
            <Stop offset="0.25" stopColor="#7F7F7F" stopOpacity="1" />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="1" />
            <Stop offset="0.75" stopColor="#7F7F7F" stopOpacity="1" />
            <Stop offset="1" stopColor="#000000" stopOpacity="1" />
          </LinearGradient>
          <Mask id={`mask-${edge}`}>
            <Rect x="0" y="0" width={width} height={height} fill={`url(#along-${edge})`} />
          </Mask>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#across-${edge})`} mask={`url(#mask-${edge})`} />
      </Svg>
    </Animated.View>
  );
}

export function EdgeGlow() {
  const { colors } = useTheme();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [reduce, setReduce] = useState(false);
  const phase = useSharedValue(0); // položaj talasa (radijani)
  const intro = useSharedValue(0); // pojavljivanje: 0 nevidljiv, 1 potpuno vidljiv
  const breathTop = useSharedValue(0); // disanje po ivici, 0..1
  const breathBottom = useSharedValue(0);
  const breathLeft = useSharedValue(0);
  const breathRight = useSharedValue(0);
  const breaths: Record<Edge, SharedValue<number>> = { top: breathTop, bottom: breathBottom, left: breathLeft, right: breathRight };

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (alive) setReduce(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Sjaj se lagano pojavi iz pozadine (ne odjednom kad se otvori prazan chat).
  useEffect(() => {
    intro.value = withTiming(1, { duration: INTRO_MS, easing: Easing.out(Easing.cubic) });
  }, [intro]);

  useEffect(() => {
    if (reduce) return;
    phase.value = withRepeat(withTiming(2 * Math.PI, { duration: WAVE_MS, easing: Easing.linear }), -1, false);
    const breathe = (sv: SharedValue<number>, edge: Edge) => {
      const { period, delay } = BREATH[edge];
      sv.value = withDelay(delay, withRepeat(withTiming(1, { duration: period / 2, easing: Easing.inOut(Easing.sin) }), -1, true));
    };
    breathe(breathTop, 'top');
    breathe(breathBottom, 'bottom');
    breathe(breathLeft, 'left');
    breathe(breathRight, 'right');
  }, [reduce, phase, breathTop, breathBottom, breathLeft, breathRight]);

  const accent = colors.accent;
  const segs: React.ReactElement[] = [];
  if (size) {
    // Korak između centara segmenata duž ivice; segment je širok dva koraka (preklapanje 50%).
    const stepX = size.w / SEGMENTS;
    const stepY = size.h / SEGMENTS;
    for (let k = 0; k < SEGMENTS; k++) {
      const cx = (k + 0.5) * stepX;
      const cy = (k + 0.5) * stepY;
      segs.push(
        <Segment key={`t${k}`} edge="top" index={k} left={cx - stepX} top={0} width={2 * stepX} height={EDGE} accent={accent} phase={phase} breath={breaths.top} />,
        <Segment key={`b${k}`} edge="bottom" index={k} left={cx - stepX} top={size.h - EDGE} width={2 * stepX} height={EDGE} accent={accent} phase={phase} breath={breaths.bottom} />,
        <Segment key={`l${k}`} edge="left" index={k} left={0} top={cy - stepY} width={EDGE} height={2 * stepY} accent={accent} phase={phase} breath={breaths.left} />,
        <Segment key={`r${k}`} edge="right" index={k} left={size.w - EDGE} top={cy - stepY} width={EDGE} height={2 * stepY} accent={accent} phase={phase} breath={breaths.right} />
      );
    }
  }

  const introStyle = useAnimatedStyle(() => ({ opacity: intro.value }));

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <Animated.View style={[StyleSheet.absoluteFill, introStyle]}>{segs}</Animated.View>
    </View>
  );
}
