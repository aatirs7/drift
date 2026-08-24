import { ItineraryRow } from './ItineraryRow';
import { Reveal } from './Reveal';
import type { Row } from '../data';

/**
 * A micro-label header over a day's rows, the way Trip Detail stacks them.
 *
 * The rows enter on a 70ms stagger, once, and only when the browser is running
 * JS with motion allowed. See Reveal.
 */
export function DaySection({ label, rows }: { label: string; rows: Row[] }) {
  return (
    <section aria-label={`Itinerary for ${label}`}>
      <p className="micro day-head">{label}</p>

      {rows.map((row, i) => (
        <Reveal key={row.title} delay={i * 70}>
          <ItineraryRow row={row} last={i === rows.length - 1} />
        </Reveal>
      ))}
    </section>
  );
}
