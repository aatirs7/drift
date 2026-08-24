import type { Metadata } from 'next';
import Link from 'next/link';

import { site } from '@/site/config';
import { SiteFooter } from '@/site/components/SiteFooter';

export const metadata: Metadata = {
  title: `Terms of Use - ${site.name}`,
  description: `The terms that apply to using ${site.name}.`,
  alternates: { canonical: '/terms' },
};

export default function Terms() {
  return (
    <div className="prose">
      <Link className="micro eyebrow back" href="/">
        {site.name}
      </Link>

      <h1>Terms of Use</h1>
      <p>
        Drift is made by {site.company}. Using the app means you accept what is on this page. It is
        short on purpose.
      </p>

      <h2>Using the app</h2>
      <p>
        You need to be old enough to hold an account under the law where you live. Keep your sign
        in details to yourself. Do not use Drift to break the law, and do not try to break into
        other people's trips or into our servers.
      </p>

      <h2>Your content</h2>
      <p>
        Your trips, notes and uploaded documents stay yours. You give us permission to store and
        display them so the app can do its job, and nothing beyond that. We do not read them, sell
        them, or use them to train anything.
      </p>

      <h2>What the app is not</h2>
      <p>
        Drift keeps a record of travel you have already booked. It does not book anything, is not
        your airline or your hotel, and is not a substitute for the confirmations they sent you.
        Times and forecasts shown in the app come from what you entered and from third party data,
        so check anything you would be sorry to get wrong.
      </p>

      <h2>Availability</h2>
      <p>
        The app is provided as it is, without a guarantee that it will be available or error free.
        We can change or stop features, and we will not do it quietly if it costs you data. To the
        extent the law allows, {site.company} is not liable for indirect or consequential loss
        arising from using Drift, including a missed flight.
      </p>

      <h2>Ending it</h2>
      <p>
        You can delete your account in the app at any time, which deletes your data. We can close an
        account that is being used to attack the service or to harm someone else.
      </p>

      <h2>The rest</h2>
      <p>
        These terms are governed by the laws of {site.jurisdiction}. If a clause
        turns out to be unenforceable, the others still stand. Questions:{' '}
        <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
      </p>

      <p className="updated">Last updated {site.legalUpdated}.</p>

      <SiteFooter />
    </div>
  );
}
