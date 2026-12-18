// Animacija dok se slika pravi: svjetleći rub koji se vrti i iskre koje trepere, u obliku izabranog formata.
// Animiraju se samo transform i providnost View-ova na UI niti; SVG gradijent je statičan.
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { Type } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

interface Props {
  width: number;
  height: number;
  label: string;
}

export function GeneratingCard({ width, height, label }: Props) {
  const { colors } = useTheme();
  const spin = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    spin.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1, false);
    pulse.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => {
      cancelAnimation(spin);
      cancelAnimation(pulse);
    };
  }, [spin, pulse]);

  const ring = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));
  const glow = useAnimatedStyle(() => ({ opacity: 0.25 + pulse.value * 0.35 }));
  const spark = useAnimatedStyle(() => ({ opacity: 0.5 + pulse.value * 0.5, transform: [{ scale: 0.85 + pulse.value * 0.3 }] }));
  const sparkBack = useAnimatedStyle(() => ({ opacity: 1 - pulse.value * 0.7, transform: [{ scale: 1.15 - pulse.value * 0.35 }] }));
  // Kvadrat dovoljno velik da pokrije okvir pod svakim uglom.
  const side = Math.ceil(Math.hypot(width, height));

  return (
    <View style={[styles.frame, { width, height }]} accessibilityLabel={label} accessibilityRole="progressbar">
      <Animated.View style={[{ position: 'absolute', width: side, height: side, left: (width - side) / 2, top: (height - side) / 2 }, ring]}>
        <Svg width={side} height={side}>
          <Defs>
            <LinearGradient id="rub" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={colors.accent} />
              <Stop offset="0.35" stopColor="#B36BFF" />
              <Stop offset="0.65" stopColor="#FF6BB5" stopOpacity="0.2" />
              <Stop offset="1" stopColor="#3FE0C5" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={side} height={side} fill="url(#rub)" />
        </Svg>
      </Animated.View>
      <View style={[styles.inner, { backgroundColor: colors.surfaceHigh }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }, glow]} />
        <View style={styles.sparks}>
          <Animated.View style={sparkBack}>
            <Ionicons name="sparkles-outline" size={20} color={colors.textSecondary} />
          </Animated.View>
          <Animated.View style={spark}>
            <Ionicons name="sparkles" size={44} color={colors.accent} />
          </Animated.View>
          <Animated.View style={sparkBack}>
            <Ionicons name="star" size={14} color={colors.textSecondary} />
          </Animated.View>
        </View>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', borderRadius: 22, alignSelf: 'center' },
  inner: { position: 'absolute', top: 3, left: 3, right: 3, bottom: 3, borderRadius: 19, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 14 },
  sparks: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontSize: Type.body, fontWeight: '600' },
});
