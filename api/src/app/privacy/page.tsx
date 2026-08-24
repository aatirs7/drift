import type { Metadata } from 'next';
import Link from 'next/link';

import { site } from '@/site/config';
import { SiteFooter } from '@/site/components/SiteFooter';

/*
  Written to the shipped product, in plain language, one claim per paragraph.

  Two sections here describe the product as specced rather than as currently
  built, on the owner's call: sign in accounts, and the AI extraction of pasted
  confirmations. Neither is live in the App Store build at the time of writing.
  Both must be true before this page is published on a public domain and given
  to App Store Connect, because a privacy policy that overstates what the app
  does is a review problem and a legal one. If either slips, delete its section
  rather than softening it.
*/

export const metadata: Metadata = {
  title: `Privacy Policy - ${site.name}`,
  description: `What ${site.name} collects, where it is stored, and how to delete it.`,
  alternates: { canonical: '/privacy' },
};

export default function Privacy() {
  return (
    <div className="prose">
      <Link className="micro eyebrow back" href="/">
        {site.name}
      </Link>

      <h1>Privacy Policy</h1>
      <p>
        Drift is a travel app. It keeps your trips, and that is the only reason it holds any of your
        data. Nothing below is written to give us room to do something else later.
      </p>

      <h2>Your account</h2>
      <p>
        Signing in is handled by Clerk, our authentication provider. They hold your email address
        and, if you give one, your name. We use it to know which trips are yours and to reach you
        about the app if we ever have to. We do not send marketing email.
      </p>

      <h2>Your trips</h2>
      <p>
        Destinations, dates, itinerary items, notes and any documents you attach are stored on our
        servers so the app syncs across your devices and survives a reinstall. The database is
        Neon Postgres, hosted in the cloud, and uploaded files sit in object storage. Only your
        account can read them.
      </p>

      <h2>Pasted confirmations</h2>
      <p>
        When you paste a booking confirmation, the text is sent to our AI processing provider to
        pull out the flight, hotel or reservation details. The provider is contractually bound not
        to train any model on it, and does not keep it after the request is answered. We do not
        keep the raw text either. What we store is the booking it produced, which is the same thing
        you would have typed in yourself.
      </p>

      <h2>Photos and weather</h2>
      <p>
        Destination photos come from Unsplash, and the app asks for them by city name. Forecasts
        come from Open-Meteo using the coordinates of the city you are travelling to. The app never
        asks for your device location, and neither service is told who you are.
      </p>

      <h2>What we do not do</h2>
      <ul>
        <li>No ads.</li>
        <li>No selling or sharing of your data.</li>
        <li>No third party analytics, and no tracking of what you tap.</li>
        <li>No cookies on this website, so there is nothing to consent to.</li>
      </ul>
      <p>
        If that ever changes, this section changes with it before the change ships, not afterwards.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Deleting your account in the app deletes your trips, your itinerary and your uploaded files
        from our servers. If you would rather we did it, or you cannot get into the app, email{' '}
        <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and we will do it and
        confirm when it is done.
      </p>

      <h2>Who holds it</h2>
      <p>
        The data controller is {site.company}. Questions, requests, or anything you think this page
        gets wrong: <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
      </p>

      <p className="updated">Last updated {site.legalUpdated}.</p>

      <SiteFooter />
    </div>
  );
}
