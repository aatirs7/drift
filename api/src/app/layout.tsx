import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';

import { site, url } from '@/site/config';
import { colors, cssVariables } from '@/site/tokens';

import './site.css';

/**
 * Inter, the app's typeface, self hosted from the same files the app bundles.
 * Self hosted rather than fetched at build time so the build does not depend
 * on a font CDN being reachable, and so the metrics cannot quietly change
 * underneath the twins.
 */
const inter = localFont({
  src: [
    { path: '../site/fonts/Inter_400Regular.ttf', weight: '400', style: 'normal' },
    { path: '../site/fonts/Inter_500Medium.ttf', weight: '500', style: 'normal' },
    { path: '../site/fonts/Inter_600SemiBold.ttf', weight: '600', style: 'normal' },
    { path: '../site/fonts/Inter_700Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-inter',
  display: 'swap',
  preload: true,
});

export const metadata: Metadata = {
  metadataBase: new URL(site.origin),
  title: `${site.name} - ${site.tagline}`,
  description: site.description,
  applicationName: site.name,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: site.name,
    title: `${site.name}. ${site.tagline}`,
    description: site.description,
    url: url('/'),
  },
  twitter: {
    card: 'summary_large_image',
    title: `${site.name}. ${site.tagline}`,
    description: site.description,
  },
};

export const viewport: Viewport = {
  themeColor: colors.bg,
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <head>
        {/* The design tokens, straight from src/site/tokens.ts. */}
        <style dangerouslySetInnerHTML={{ __html: cssVariables() }} />
        {/*
          Marks the document as scripted, which is what the entrance animation
          hides behind. Without it every block renders visible, which is the
          correct no-JS result. Inline because it has to run before first
          paint, or blocks would flash in.
        */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
