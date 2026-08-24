// The entire UI is monochrome. The hero photo is the only source of color.
// Nothing outside this file should contain a color literal.
export const colors = {
  bg: '#0A0A0B',            // app background, also the gradient target
  bgElevated: '#121214',    // sheets, modals
  textPrimary: 'rgba(255,255,255,0.96)',
  textSecondary: 'rgba(255,255,255,0.55)',   // subtitles, metadata
  textTertiary: 'rgba(255,255,255,0.38)',    // section labels, dates
  hairline: 'rgba(255,255,255,0.08)',        // row dividers
  iconCircle: 'rgba(255,255,255,0.06)',      // icon chip background
  pill: 'rgba(255,255,255,0.10)',            // header pill (over photo, add blur)
  accent: 'rgba(255,255,255,0.96)',          // there is no color accent. White is the accent.
  scrim: 'rgba(0,0,0,0.55)',                 // dims the screen behind a modal sheet
  sheet: 'rgba(18,18,20,0.86)',              // translucent sheet fill, sits over a blur
  rangeFill: 'rgba(255,255,255,0.08)',       // calendar fill between a range start and end
} as const;

// The gradient target expressed as components, so alpha stops can be built from it.
export const BG_RGB = '10,10,11';
