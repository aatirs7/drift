import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { colors } from '@/theme/colors';
import { t } from '@/theme/type';

type Props = {
  /** Outer diameter. The arcs are laid out as fractions of it. */
  size?: number;
};

/**
 * The mark that says the planner is working.
 *
 * Three concentric arcs at different speeds and opacities, plus a core that
 * breathes. Nothing here reports progress, because there is no honest progress
 * to report: the model calls a tool, thinks, calls another, and the only true
 * statement is that it has not finished. A spinner claims the same thing but
 * says "the app is busy"; this says "something is being considered", which is
 * what is actually happening and is worth the second of attention.
 *
 * Monochrome, like everything that is not a photograph.
 *
 * Built on react-native-svg and react-native Animated, both of which are
 * already in the bundle. The obvious alternative was Skia, which draws a
 * lovelier orb and is a native module, and a native module means this could
 * not ship over the air. It is worth revisiting when a build is being cut for
 * other reasons.
 *
 * Every animation drives transform and opacity only, so all of it runs on the
 * native driver and none of it competes with the JavaScript thread, which is
 * busy parsing a stream while this is on screen.
 */
export function ThinkingOrb({ size = 30 }: Props) {
  // One value per ring, so the speeds stay independent and legible here.
  const outer = useRef(new Animated.Value(0)).current;
  const middle = useRef(new Animated.Value(0)).current;
  const core = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const spin = (value: Animated.Value, duration: number) =>
      Animated.loop(
        Animated.timing(value, {
          toValue: 1,
          duration,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );

    // The core is the only part that is not linear: a breath has a shape.
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(core, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(core, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    const animations = [spin(outer, 2600), spin(middle, 1700), breathe];
    animations.forEach((animation) => animation.start());
    return () => animations.forEach((animation) => animation.stop());
  }, [outer, middle, core]);

  const spinOuter = outer.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  // Counter rotation, so the two rings read as two things rather than as one
  // thick ring that is slightly out of focus.
  const spinMiddle = middle.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-360deg'],
  });
  const scaleCore = core.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] });
  const fadeCore = core.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] });

  const r1 = size / 2 - 1.5;
  const r2 = size / 2 - 6;

  return (
    <View
      style={[styles.root, { width: size, height: size }]}
      accessibilityRole="progressbar"
      accessibilityLabel="Thinking"
    >
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spinOuter }] }]}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r1}
            stroke={colors.textPrimary}
            strokeWidth={1.5}
            strokeOpacity={0.5}
            strokeLinecap="round"
            // A gap three times the drawn length, so it reads as an arc
            // travelling rather than as a dashed circle.
            strokeDasharray={`${r1 * 1.1} ${r1 * 3.2}`}
            fill="none"
          />
        </Svg>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spinMiddle }] }]}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r2}
            stroke={colors.textPrimary}
            strokeWidth={1.5}
            strokeOpacity={0.3}
            strokeLinecap="round"
            strokeDasharray={`${r2 * 0.9} ${r2 * 2.6}`}
            fill="none"
          />
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.core,
          {
            width: size * 0.24,
            height: size * 0.24,
            borderRadius: size * 0.12,
            opacity: fadeCore,
            transform: [{ scale: scaleCore }],
          },
        ]}
      />
    </View>
  );
}

/**
 * The orb with a line beside it, which is how it is used everywhere.
 *
 * The label is what makes the wait legible; the orb only makes it pleasant.
 */
export function ThinkingLine({ label }: { label: string }) {
  return (
    <View style={styles.line}>
      <ThinkingOrb />
      <Text style={[t('rowMeta'), styles.lineLabel]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  core: {
    backgroundColor: colors.textPrimary,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lineLabel: {
    marginLeft: 12,
  },
});
