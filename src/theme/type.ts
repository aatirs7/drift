import type { TextStyle } from 'react-native';
import { colors } from './colors';

export const fonts = {
  '400': 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
} as const;

type Weight = keyof typeof fonts;

type Spec = {
  size: number;
  weight: Weight;
  letterSpacing?: number;
  uppercase?: boolean;
  color?: keyof typeof colors;
  lineHeight?: number;
};

export const type = {
  wordmark: { size: 17, weight: '600', letterSpacing: 2.5, uppercase: true, color: 'textPrimary' },
  microLabel: { size: 11, weight: '500', letterSpacing: 1.8, uppercase: true, color: 'textTertiary' },
  heroTitle: { size: 30, weight: '700', color: 'textPrimary', lineHeight: 36 },
  countdown: { size: 26, weight: '700', color: 'textPrimary' },
  rowTitle: { size: 15, weight: '600', color: 'textPrimary' },
  rowSubtitle: { size: 13, weight: '400', color: 'textSecondary' },
  rowMeta: { size: 12, weight: '400', color: 'textTertiary' },
  onboardTitle: { size: 33, weight: '700', color: 'textPrimary', lineHeight: 38 },
  sheetValue: { size: 16, weight: '400', color: 'textPrimary' },
  calendarMonth: { size: 15, weight: '600', color: 'textPrimary' },
  calendarWeekday: { size: 12, weight: '400', color: 'textTertiary' },
  calendarDay: { size: 15, weight: '400', color: 'textPrimary' },
  pillLabel: { size: 16, weight: '600', color: 'bg' },
  // The pill at chip size, for the planner's question chips.
  chipLabel: { size: 13, weight: '500', color: 'bg' },
  emptyTitle: { size: 17, weight: '600', color: 'textPrimary' },
  emptyBody: { size: 14, weight: '400', color: 'textSecondary', lineHeight: 20 },
  // A suggestion card carries a place's name over its own photo, so it sits
  // between a row title and a hero title: bigger than a list, smaller than a
  // screen. Nothing in the scale filled that gap before the planner's feed.
  cardTitle: { size: 20, weight: '600', color: 'textPrimary', lineHeight: 24 },
  // The one written line under a card title, and the description lines on a
  // place detail sheet. Longer than a subtitle, so it needs the line height.
  cardBody: { size: 14, weight: '400', color: 'textSecondary', lineHeight: 19 },
} satisfies Record<string, Spec>;

export type TypeName = keyof typeof type;

/** Resolve a named type scale entry into a react-native TextStyle. */
export function t(name: TypeName): TextStyle {
  const spec: Spec = type[name];
  return {
    fontFamily: fonts[spec.weight],
    fontSize: spec.size,
    letterSpacing: spec.letterSpacing,
    lineHeight: spec.lineHeight,
    textTransform: spec.uppercase ? 'uppercase' : undefined,
    color: spec.color ? colors[spec.color] : undefined,
  };
}
