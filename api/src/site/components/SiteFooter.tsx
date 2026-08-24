import Link from 'next/link';

import { site } from '../config';

/** One dim line, on every page. */
export function SiteFooter() {
  return (
    <footer className="footer">
      <Link href="/privacy">Privacy</Link>
      <span className="sep" aria-hidden="true">
        &middot;
      </span>
      <Link href="/support">Support</Link>
      <span className="sep" aria-hidden="true">
        &middot;
      </span>
      <Link href="/terms">Terms</Link>
      <span className="sep" aria-hidden="true">
        &middot;
      </span>
      <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
      <span className="sep" aria-hidden="true">
        &middot;
      </span>
      <span className="wordmark">{site.name}</span>
    </footer>
  );
}
