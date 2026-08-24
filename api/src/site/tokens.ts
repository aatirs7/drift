/**
 * The app's design system, ported to the web.
 *
 * Values are copied verbatim from the app repo (src/theme/colors.ts,
 * gradient.ts, layout.ts, type.ts). This file is the only place the site is
 * allowed to name a colour or a size. If a value here stops matching the app,
 * fix it here rather than patching a component.
 *
 * The app repo is read only from this side. Nothing here imports from it,
 * because this deployment builds from api/ alone.
 */

export const colors = {
  bg: '#0A0A0B',
  bgElevated: '#121214',
  textPrimary: 'rgba(255,255,255,0.96)',
  textSecondary: 'rgba(255,255,255,0.55)',
  textTertiary: 'rgba(255,255,255,0.38)',
  hairline: 'rgba(255,255,255,0.08)',
  iconCircle: 'rgba(255,255,255,0.06)',
  pill: 'rgba(255,255,255,0.10)',
  accent: 'rgba(255,255,255,0.96)',
  rangeFill: 'rgba(255,255,255,0.08)',
} as const;

export const BG_RGB = '10,10,11';

/**
 * Alpha values sampled at 11 evenly spaced points of easeInOutSine. The app
 * feeds these to expo-linear-gradient as colour alphas with evenly spaced
 * locations. On the web the same thing is a CSS linear-gradient whose stops
 * are the positions and whose colours carry the alphas.
 *
 * A two stop fade puts the seam back. These are not negotiable.
 */
export const EASED_STOPS = [0, 0.0245, 0.0955, 0.206, 0.345, 0.5, 0.655, 0.794, 0.905, 0.976, 1];

/** Flat darkening laid over every hero photo, so a bright shot still reads dark. */
export const PHOTO_SCRIM = `rgba(${BG_RGB},0.32)`;

/** Top scrim alpha, keeps the wordmark legible on bright photos. */
export const TOP_SCRIM_ALPHA = 0.35;

/**
 * `direction` is where the fade ends up opaque. The stop positions stay evenly
 * spaced and the alphas ride the curve, exactly as on the device.
 */
export function easedGradient(direction: string, maxAlpha = 1): string {
  const stops = EASED_STOPS.map((alpha, i) => {
    const position = (i / (EASED_STOPS.length - 1)) * 100;
    return `rgba(${BG_RGB},${(alpha * maxAlpha).toFixed(4)}) ${position.toFixed(2)}%`;
  });
  return `linear-gradient(${direction}, ${stops.join(', ')})`;
}

export const layout = {
  screenPad: 20,
  rowHeight: 56,
  iconChip: 34,
  iconSize: 17,
  iconStroke: 1.5,
  sectionGap: 28,
  /** The fade occupies the lower portion of the hero. */
  fadeFraction: 0.6,
} as const;

/** react-native's StyleSheet.hairlineWidth on a 3x phone, in CSS pixels. */
export const HAIRLINE = '0.5px';

export const weights = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

/**
 * The app type scale, one entry per named style. Sizes are the device values.
 * The twins use them unchanged, which is what makes a side by side comparison
 * meaningful. Page level headings scale up from the same numbers with clamp(),
 * because a 30px headline on a 27 inch display is not the same design.
 */
export const type = {
  wordmark: { size: 17, weight: weights.semibold, tracking: 2.5, uppercase: true },
  microLabel: { size: 11, weight: weights.medium, tracking: 1.8, uppercase: true },
  heroTitle: { size: 30, weight: weights.bold, lineHeight: 36 },
  rowTitle: { size: 15, weight: weights.semibold },
  rowSubtitle: { size: 13, weight: weights.regular },
  rowMeta: { size: 12, weight: weights.regular },
  emptyTitle: { size: 17, weight: weights.semibold },
  emptyBody: { size: 14, weight: weights.regular, lineHeight: 20 },
} as const;

/**
 * The tokens above, as CSS custom properties. The stylesheet reads these, so
 * there is exactly one source of truth and no value is typed twice.
 */
export function cssVariables(): string {
  const lines = [
    `--bg: ${colors.bg}`,
    `--bg-elevated: ${colors.bgElevated}`,
    `--text-primary: ${colors.textPrimary}`,
    `--text-secondary: ${colors.textSecondary}`,
    `--text-tertiary: ${colors.textTertiary}`,
    `--hairline: ${colors.hairline}`,
    `--icon-circle: ${colors.iconCircle}`,
    `--pill: ${colors.pill}`,
    `--accent: ${colors.accent}`,
    `--range-fill: ${colors.rangeFill}`,
    `--photo-scrim: ${PHOTO_SCRIM}`,
    `--hairline-width: ${HAIRLINE}`,
    `--screen-pad: ${layout.screenPad}px`,
    `--row-height: ${layout.rowHeight}px`,
    `--icon-chip: ${layout.iconChip}px`,
    `--section-gap: ${layout.sectionGap}px`,
    `--fade: ${easedGradient('to bottom')}`,
    `--top-scrim: ${easedGradient('to top', TOP_SCRIM_ALPHA)}`,
  ];

  for (const [name, spec] of Object.entries(type)) {
    const key = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    lines.push(`--type-${key}-size: ${spec.size}px`);
    lines.push(`--type-${key}-weight: ${spec.weight}`);
    if ('tracking' in spec) lines.push(`--type-${key}-tracking: ${spec.tracking}px`);
    if ('lineHeight' in spec) lines.push(`--type-${key}-line: ${spec.lineHeight}px`);
  }

  return `:root {\n  ${lines.join(';\n  ')};\n}`;
}
