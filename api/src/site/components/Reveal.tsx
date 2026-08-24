'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * The scroll entrance. The only client component on the site.
 *
 * It observes once and then disconnects: nothing here runs on scroll, and
 * nothing re-hides once shown. The hidden state lives in CSS behind a `js`
 * class, so with scripting off the content is simply there.
 *
 * Reduced motion is handled in CSS rather than here, so the preference is
 * respected even if it changes after the page loads.
 */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  /** Stagger, in ms. Rows in a list step by 60 to 80. */
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (!('IntersectionObserver' in window)) {
      node.classList.add('shown');
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('shown');
          observer.disconnect();
        }
      },
      // Fire a little before the block reaches the fold, so the motion is
      // finishing rather than starting as it arrives.
      { rootMargin: '0px 0px -12% 0px', threshold: 0.01 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className ? `reveal ${className}` : 'reveal'}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
