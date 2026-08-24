/**
 * Everything about the site that changes when the domain is bought.
 *
 * The App Store name search has not happened yet, so the site runs on the
 * Vercel domain this project already deploys to. Swapping to the real domain
 * is an edit to `origin` and `contactEmail` and nothing else: every URL, the
 * mailto, the canonical tag and the OG image URL are built from here.
 */
export const site = {
  name: 'Drift',
  origin: 'https://drift-api-cyan.vercel.app',
  /** Swap for hello@ the real domain once it exists. */
  contactEmail: 'elysiumventuresgroup@gmail.com',
  /** Named in the privacy policy and the terms as the data controller. */
  company: 'Elysium Ventures LLC',
  /** Governing law on /terms. Set this to where the company is actually registered. */
  jurisdiction: 'Delaware, United States',
  /** Filled in once the app has an App Store listing. Null renders the badge as inert. */
  appStoreUrl: null as string | null,
  tagline: 'Every trip, beautifully kept.',
  description: 'Flights, hotels and days, kept in one quiet place.',
  /** Last substantive edit to the legal pages. Shown on /privacy and /terms. */
  legalUpdated: 'August 2026',
} as const;

/**
 * Sections of the page that describe features the app does not ship yet.
 *
 * The rule is that the site never markets what does not exist, so these stay
 * false until the feature is live in the App Store build. The components are
 * built and ready, so turning one on is a one line change here.
 */
export const features = {
  /** The ticket showcase. Needs the transit card shipped in the app. */
  transitCard: false,
  /** The paste a confirmation column. Needs AI extraction shipped end to end. */
  pasteExtraction: false,
} as const;

export function url(path: string): string {
  return `${site.origin}${path}`;
}
