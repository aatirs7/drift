import type { Metadata } from 'next';
import Link from 'next/link';

import { site } from '@/site/config';
import { SiteFooter } from '@/site/components/SiteFooter';

export const metadata: Metadata = {
  title: `Support - ${site.name}`,
  description: `How to get help with ${site.name}.`,
  alternates: { canonical: '/support' },
};

/** Hairline rows, not an accordion. Three answers fit on the screen. */
const FAQS = [
  {
    question: 'How do I get a booking into a trip?',
    answer:
      'Open the trip, tap the plus in the header, and fill in what you know. Title and day are the only things that matter, everything else is optional.',
  },
  {
    question: 'How do I delete my data?',
    answer:
      'Delete the trip to remove it and everything attached to it. To remove everything at once, email us and we will delete the account and confirm when it is gone.',
  },
  {
    question: 'Can I ask for a feature?',
    answer:
      'Yes, and it is read by the person who builds the app. Tell us what you were trying to do when the app got in the way, not just the feature you have in mind.',
  },
];

export default function Support() {
  return (
    <div className="prose">
      <Link className="micro eyebrow back" href="/">
        {site.name}
      </Link>

      <h1>Need help?</h1>
      <p>
        Email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>. It reaches a person,
        usually within a day or two.
      </p>

      <div className="faq">
        {FAQS.map((faq) => (
          <div className="faq-row" key={faq.question}>
            <h2>{faq.question}</h2>
            <p>{faq.answer}</p>
          </div>
        ))}
      </div>

      <SiteFooter />
    </div>
  );
}
