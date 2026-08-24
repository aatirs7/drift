import Image from 'next/image';

import { features, site } from '@/site/config';
import { KYOTO_DAY, KYOTO_DAY_LABEL } from '@/site/data';
import { AppStoreBadge } from '@/site/components/AppStoreBadge';
import { CalendarStrip } from '@/site/components/CalendarStrip';
import { DaySection } from '@/site/components/DaySection';
import { PhoneFrame } from '@/site/components/PhoneFrame';
import { Reveal } from '@/site/components/Reveal';
import { SiteFooter } from '@/site/components/SiteFooter';
import { TransitCardWeb } from '@/site/components/TransitCardWeb';

import hero from '@/site/media/hero-mountain-dusk.jpg';
import glyph from '@/site/media/glyph.png';

/**
 * The one page.
 *
 * Everything is static. The only thing that reaches the browser as JS is the
 * scroll entrance, and that is one small observer that disconnects after it
 * fires. See src/site/components/Reveal.tsx.
 */
export default function Home() {
  return (
    <>
      <header className="hero">
        <div className="hero-photo">
          <Image
            src={hero}
            alt=""
            fill
            priority
            sizes="100vw"
            placeholder="blur"
            quality={82}
          />
        </div>
        {/* The three layers the app puts over every hero, in the same order. */}
        <div className="hero-scrim" aria-hidden="true" />
        <div className="hero-top-scrim" aria-hidden="true" />
        <div className="hero-fade" aria-hidden="true" />

        <div className="page hero-bar">
          <span className="wordmark">{site.name}</span>
          <a className="skip" href="#download">
            Get the app
          </a>
        </div>

        <div className="page hero-body">
          <p className="micro eyebrow">For people going places</p>
          <h1 className="headline">{site.tagline}</h1>
          <p className="subline">Flights, hotels, days. One place.</p>
          <AppStoreBadge />
        </div>
      </header>

      <main>
        <section className="show" aria-labelledby="days">
          <div className="page show-grid">
            <div className="show-copy">
              <p className="micro eyebrow">Your days</p>
              <h2 id="days">Your whole day at a glance</h2>
              <p>
                Every booking lands on the day it belongs to, in the order it happens. Open the app
                in a taxi and the next thing is the first thing you see.
              </p>
            </div>

            <div className="show-art">
              <PhoneFrame label="The Drift app showing Tuesday, September 15 in Kyoto: breakfast at Kurasu at 08:00, the train to Arashiyama at 09:15, Tenryu-ji Temple at 10:30, lunch at Arashiyama Yoshimura at 12:45, above the week of the trip with the 15th selected.">
                <DaySection label={KYOTO_DAY_LABEL} rows={KYOTO_DAY} />
                <CalendarStrip />
              </PhoneFrame>
            </div>
          </div>
        </section>

        {/*
          The ticket showcase. Off until the app ships a transit card, because
          the site does not market what does not exist. See features in
          src/site/config.ts.
        */}
        {features.transitCard ? (
          <section className="show" aria-labelledby="tickets">
            <div className="page show-grid reversed">
              <div className="show-copy">
                <p className="micro eyebrow">Every booking</p>
                <h2 id="tickets">Tickets that look like tickets</h2>
                <p>
                  Paste a confirmation, get a card. Codes, times and the seat you are actually in,
                  without opening an email again.
                </p>
              </div>

              <div className="show-art">
                <Reveal>
                  <TransitCardWeb />
                </Reveal>
              </div>
            </div>
          </section>
        ) : null}

        <section className="details" aria-label="Details">
          <div className="page details-grid">
            {features.pasteExtraction ? (
              <Reveal className="detail">
                <p className="micro eyebrow">Paste a confirmation</p>
                <p>Forward a booking, Drift files it.</p>
              </Reveal>
            ) : (
              <Reveal className="detail">
                <p className="micro eyebrow">Documents</p>
                <p>Confirmations one tap away.</p>
              </Reveal>
            )}

            <Reveal className="detail" delay={70}>
              <p className="micro eyebrow">The forecast</p>
              <p>Ten days out, before you pack.</p>
            </Reveal>

            <Reveal className="detail" delay={140}>
              <p className="micro eyebrow">The countdown</p>
              <p>Day 3 of 12, without doing the maths.</p>
            </Reveal>
          </div>
        </section>

        <section className="page download" id="download" aria-labelledby="download-title">
          <span className="glyph-circle">
            <Image src={glyph} alt="" width={24} height={24} />
          </span>
          <h2 id="download-title">Where to first?</h2>
          <AppStoreBadge />
        </section>

        <div className="page">
          <SiteFooter />
        </div>
      </main>
    </>
  );
}
