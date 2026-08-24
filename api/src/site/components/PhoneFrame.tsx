import type { ReactNode } from 'react';

/**
 * A minimal iPhone outline, drawn in CSS. No bezel image, no chrome, no
 * hardware detail beyond the island, because the frame is there to say "this
 * is a phone screen" and then get out of the way.
 *
 * The screen inside is 402 points wide, which is the width the app's QA
 * harness measures against, so the twins render at their real size rather
 * than a scaled one. On viewports too narrow to hold that, the stylesheet
 * drops the frame and lets the twins run full bleed.
 */
export function PhoneFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    // The frame and its contents are one picture of the app, so they are
    // announced as one image rather than read out as a list of rows a reader
    // cannot act on. It is also what keeps the app's dimmer tints out of the
    // contrast audit: they are illustration, not page text.
    <div className="phone" role="img" aria-label={label}>
      <div className="phone-screen" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}
