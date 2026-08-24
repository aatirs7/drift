import { TICKET } from '../data';
import { Icon } from '../icons';

/**
 * The flight card.
 *
 * Built from the app's tokens: elevated fill, hairline border, the two airport
 * codes carrying the whole card, times under them, and a utility row along the
 * bottom for the things you actually look up at a gate.
 *
 * Held back by features.transitCard in src/site/config.ts. The app does not
 * ship a transit card yet, and the site does not market what does not exist.
 * The +1 arrival rule the app spec calls for is not modelled here: the page
 * shows one card, and picking an overnight example would only demonstrate a
 * rule nobody can watch working on a static page.
 *
 * Announced as a single image, for the same reason PhoneFrame is.
 */
export function TransitCardWeb() {
  const label = `The Drift app's flight card: ${TICKET.airline} ${TICKET.code}, ${TICKET.from} at ${TICKET.fromTime} to ${TICKET.to} at ${TICKET.toTime}.`;

  return (
    <article className="ticket" role="img" aria-label={label}>
      <div aria-hidden="true">
        <div className="ticket-head">
          <div className="row-chip">
            <Icon name="plane" />
          </div>
          <p className="micro">{TICKET.airline}</p>
          <p className="micro">{TICKET.code}</p>
        </div>

        <div className="ticket-route">
          <div>
            <p className="ticket-code">{TICKET.from}</p>
            <p className="ticket-time">{TICKET.fromTime}</p>
            <p className="ticket-city">{TICKET.fromCity}</p>
          </div>

          <div className="ticket-link" />

          <div className="ticket-end">
            <p className="ticket-code">{TICKET.to}</p>
            <p className="ticket-time">{TICKET.toTime}</p>
            <p className="ticket-city">{TICKET.toCity}</p>
          </div>
        </div>

        <div className="ticket-util">
          {TICKET.util.map((cell) => (
            <div key={cell.label}>
              <p className="micro">{cell.label}</p>
              <p>{cell.value}</p>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}
