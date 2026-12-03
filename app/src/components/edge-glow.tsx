// Suptilan sjaj po ivici ekrana u praznom chatu: gradijent u boji naglaska (iz teme) koji sporo pulsira.
// Ne prima dodir. Kad je uključeno "smanji kretanje", sjaj miruje.
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme/theme';

const EDGE = 56; // debljina sjaja po ivici (px): tanji sjaj
const MAX_OPACITY = 0.26; // subtilno: najjače pulsiranje
const MIN_OPACITY = 0.09;
const PERIOD_MS = 4200; // jedan puni ciklus disanja

export function EdgeGlow() {
  const { colors } = useTheme();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [reduce, setReduce] = useState(false);
  const pulse = useSharedValue(0);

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
    pulse.value = withRepeat(withTiming(1, { duration: PERIOD_MS / 2, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduce, pulse]);

  const style = useAnimatedStyle(() => ({
    opacity: MIN_OPACITY + (MAX_OPACITY - MIN_OPACITY) * pulse.value,
  }));

  const accent = colors.accent;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size ? (
        <Animated.View style={[StyleSheet.absoluteFill, style]}>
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
            <Rect x="0" y="0" width={size.w} height={EDGE} fill="url(#edge-top)" />
            <Rect x="0" y={size.h - EDGE} width={size.w} height={EDGE} fill="url(#edge-bottom)" />
            <Rect x="0" y="0" width={EDGE} height={size.h} fill="url(#edge-left)" />
            <Rect x={size.w - EDGE} y="0" width={EDGE} height={size.h} fill="url(#edge-right)" />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}
