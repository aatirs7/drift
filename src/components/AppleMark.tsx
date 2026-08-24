import Svg, { Path } from 'react-native-svg';

import { colors } from '@/theme/colors';

/**
 * The Apple glyph for the Sign in with Apple button.
 *
 * A filled shape rather than a stroked one, which is the only place in the UI
 * that departs from the outlined icon set. Apple's guidelines specify the mark
 * and it is not ours to restyle.
 */
export function AppleMark({ size = 16, color = colors.bg }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityRole="image">
      <Path
        fill={color}
        d="M17.05 12.54c-.03-2.9 2.37-4.3 2.48-4.36-1.35-1.97-3.45-2.24-4.19-2.27-1.79-.18-3.49 1.05-4.39 1.05-.91 0-2.3-1.03-3.78-1-1.95.03-3.74 1.13-4.74 2.87-2.02 3.5-.52 8.68 1.45 11.52.96 1.39 2.1 2.95 3.61 2.9 1.45-.06 2-.94 3.75-.94 1.75 0 2.24.94 3.78.91 1.56-.03 2.54-1.42 3.5-2.81 1.1-1.61 1.55-3.17 1.58-3.25-.04-.02-3.03-1.17-3.06-4.62z"
      />
      <Path
        fill={color}
        d="M14.5 4.5c.8-.97 1.34-2.32 1.19-3.66-1.15.05-2.54.77-3.37 1.73-.74.86-1.39 2.24-1.22 3.55 1.29.1 2.6-.65 3.4-1.62z"
      />
    </Svg>
  );
}
