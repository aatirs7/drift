import { site } from '../config';

/**
 * Apple's official black badge, served from public/app-store-badge.svg. The
 * asset is Apple's and is used unmodified, at its own aspect ratio, which is
 * what their marketing guidelines require.
 *
 * A plain img rather than next/image: it is a 10KB SVG, so there is nothing
 * for the optimiser to do, and an explicit width and height means no layout
 * shift either way.
 *
 * Until there is a listing, the badge renders dimmed and inert with a line
 * saying so, rather than linking to a page that does not exist.
 */
export function AppStoreBadge() {
  const badge = (
    <img
      src="/app-store-badge.svg"
      alt="Download on the App Store"
      width={144}
      height={48}
      decoding="async"
    />
  );

  if (!site.appStoreUrl) {
    return (
      <>
        <span className="badge inert" aria-hidden="true">
          {badge}
        </span>
        <p className="badge-note">Coming to the App Store</p>
      </>
    );
  }

  return (
    <a className="badge" href={site.appStoreUrl}>
      {badge}
    </a>
  );
}
