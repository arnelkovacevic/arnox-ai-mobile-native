/* eslint-disable react-hooks/immutability -- Reanimated shared values (.value) su namjerno mutabilni;
   React Compiler lint ih ovdje pogrešno tretira kao nepromjenjive. */
// Animirani uvod (intro). Prenijeto iz components/AnimatedIntro.tsx. Tekst se mijenja preko
// React stanja (runOnJS), umjesto react-native-redash (ReText), koji nije u M1 zavisnostima.
import { memo, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { runOnJS } from 'react-native-worklets';
import { useI18n } from '@/i18n';

// Boje svakog koraka intro animacije (fiksne, kao u originalu; nisu dio teme).
const palette = [
  { bg: '#D7FFD4', fontColor: '#F655FF' },
  { bg: '#29271D', fontColor: '#E5EDFF' },
  { bg: '#EF580B', fontColor: '#0000FA' },
  { bg: '#0E4D45', fontColor: '#FCBB80' },
  { bg: '#172E15', fontColor: '#F655FF' },
];

function AnimatedIntroBase() {
  const { width } = useWindowDimensions();
  const { tList } = useI18n();
  const titles = tList('introTitles');
  const ballWidth = 34;
  const half = width / 2 - ballWidth / 2;

  const [index, setIndex] = useState(0);
  const currentX = useSharedValue(half);
  const currentIndex = useSharedValue(0);
  const isAtStart = useSharedValue(true);
  const labelWidth = useSharedValue(0);
  const canGoToNext = useSharedValue(false);

  const textStyle = useAnimatedStyle(() => {
    const next = isAtStart.value ? currentIndex.value : (currentIndex.value + 1) % palette.length;
    return {
      color: interpolateColor(
        currentX.value,
        [half, half + labelWidth.value / 2],
        [palette[next].fontColor, palette[currentIndex.value].fontColor],
        'RGB'
      ),
      transform: [
        {
          translateX: interpolate(
            currentX.value,
            [half, half + labelWidth.value / 2],
            [half + 4, half - labelWidth.value / 2]
          ),
        },
      ],
    };
  });

  const ballStyle = useAnimatedStyle(() => {
    const next = isAtStart.value ? currentIndex.value : (currentIndex.value + 1) % palette.length;
    return {
      backgroundColor: interpolateColor(
        currentX.value,
        [half, half + labelWidth.value / 2],
        [palette[next].fontColor, palette[currentIndex.value].fontColor],
        'RGB'
      ),
      transform: [{ translateX: currentX.value }],
    };
  });

  const maskStyle = useAnimatedStyle(() => {
    const next = isAtStart.value ? currentIndex.value : (currentIndex.value + 1) % palette.length;
    return {
      backgroundColor: interpolateColor(
        currentX.value,
        [half, half + labelWidth.value / 2],
        [palette[next].bg, palette[currentIndex.value].bg],
        'RGB'
      ),
      transform: [{ translateX: currentX.value }],
      width: width / 1.5,
      borderTopLeftRadius: 20,
      borderBottomLeftRadius: 20,
    };
  });

  // Prvi korak: tekst ulazi, zatim se čeka kraj animacije i prelazi se na sljedeći naslov.
  useAnimatedReaction(
    () => labelWidth.value,
    (newWidth) => {
      currentX.value = withDelay(
        1000,
        withTiming(half + newWidth / 2, { duration: 800 }, (finished) => {
          if (finished) {
            canGoToNext.value = true;
            isAtStart.value = false;
          }
        })
      );
    },
    [labelWidth, currentX, half]
  );

  useAnimatedReaction(
    () => canGoToNext.value,
    (next) => {
      if (next) {
        canGoToNext.value = false;
        currentX.value = withDelay(
          1000,
          withTiming(half, { duration: 800 }, (finished) => {
            if (finished) {
              const nextIndex = (currentIndex.value + 1) % palette.length;
              currentIndex.value = nextIndex;
              isAtStart.value = true;
              runOnJS(setIndex)(nextIndex);
            }
          })
        );
      }
    },
    [currentX, labelWidth]
  );

  const title = titles[index] ?? titles[0];

  return (
    <Animated.View style={styles.wrapper}>
      <Animated.View style={styles.content}>
        <Animated.View style={[styles.ball, ballStyle]} />
        <Animated.View style={[styles.mask, maskStyle]} />
        <Animated.Text
          onLayout={(e) => {
            labelWidth.value = e.nativeEvent.layout.width + 4;
          }}
          style={[styles.title, textStyle]}>
          {title}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

export const AnimatedIntro = memo(AnimatedIntroBase);

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
  },
  mask: {
    zIndex: 1,
    position: 'absolute',
    left: '0%',
    height: 44,
  },
  ball: {
    width: 40,
    zIndex: 10,
    height: 40,
    backgroundColor: '#000',
    borderRadius: 20,
    position: 'absolute',
    left: '0%',
  },
  title: {
    fontSize: 36,
    fontWeight: '600',
    left: '0%',
    position: 'absolute',
  },
  content: {
    marginTop: 300,
  },
});
