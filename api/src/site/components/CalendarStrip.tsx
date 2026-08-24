import { WEEK } from '../data';

/**
 * The web twin of the app's CalendarStrip, frozen on one week.
 *
 * The app pages horizontally across the weeks a trip spans. There is nothing
 * to page to on a static page, so this renders the week the showcase day falls
 * in: Sep 13 to 19, with the trip running 13 to 24, and the 15th selected.
 *
 * Cell metrics are the app's: a 56px row, a 28px selection circle, 8px between
 * the weekday label and the number.
 */
export function CalendarStrip() {
  const first = WEEK.findIndex((day) => day.inRange);
  const last = WEEK.length - 1 - [...WEEK].reverse().findIndex((day) => day.inRange);
  const cell = 100 / WEEK.length;

  return (
    <div className="cal">
      <div className="cal-week">
        {first >= 0 ? (
          <div
            className="cal-range"
            style={{
              left: `${first * cell}%`,
              width: `${(last - first + 1) * cell}%`,
            }}
            aria-hidden="true"
          />
        ) : null}

        {WEEK.map((day) => {
          const state = ['cal-day'];
          if (!day.inRange) state.push('out');
          if ('selected' in day && day.selected) state.push('selected');

          return (
            <div key={day.day} className={state.join(' ')}>
              <span className="micro">{day.weekday}</span>
              <span className="cal-circle">{day.day}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
