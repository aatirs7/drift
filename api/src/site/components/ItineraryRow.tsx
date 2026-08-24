import { Icon } from '../icons';
import type { Row } from '../data';

/**
 * The web twin of the app's ListRow.
 *
 * Same 56px minimum height, same 34px icon chip, same 12px gap, same hairline,
 * same three type styles. Hold it next to a device screenshot and the baselines
 * should land on each other.
 *
 * It is not interactive here. The app row is pressable, a marketing page has
 * nothing to open.
 */
export function ItineraryRow({ row, last = false }: { row: Row; last?: boolean }) {
  return (
    <div className={last ? 'row last' : 'row'}>
      <div className="row-chip">
        <Icon name={row.icon} />
      </div>

      <div className="row-text">
        <p className="row-title">{row.title}</p>
        <p className="row-subtitle">{row.subtitle}</p>
      </div>

      <p className="row-meta">{row.time}</p>
    </div>
  );
}
