/**
 * The ways to start describing a trip, as pieces that combine.
 *
 * These began as three buttons that each wrote a finished sentence into the
 * field, which meant tapping a second one threw the first one away. Nobody
 * wants exactly one thing from a day. They want food and the big sights, or
 * a slow morning with kids, and the combination is the interesting part.
 *
 * So each chip carries a clause rather than a sentence, and any subset joins
 * into something a person would actually say. The clauses are written to read
 * correctly in any order and at any length, which is why none of them starts
 * with a capital or ends with a full stop, and why none of them is a complete
 * sentence on its own.
 *
 * Selecting is not the only way in. Whatever is composed here lands in an
 * ordinary text field that can be rewritten entirely, because the whole point
 * of asking is to get the traveller's own words, and a menu is a poor
 * substitute for them. It is a way to start, not a form.
 *
 * Shared by creation stage three and the planner's intent screen. Both ask the
 * same question, one about a trip and one about a day, so one list.
 */

export type TasteChip = {
  /** What the pill says. Short enough to sit beside three others. */
  label: string;
  /** How it reads inside a sentence, lowercase and unpunctuated. */
  clause: string;
};

export const TASTE_CHIPS: TasteChip[] = [
  { label: 'Food first', clause: 'food first' },
  { label: 'Big sights', clause: 'the big sights' },
  { label: 'Slow and local', clause: 'slow and local' },
  { label: 'First time here', clause: 'first time here' },
  { label: 'Been before', clause: 'been before, so skip the obvious' },
  { label: 'Outdoors', clause: 'time outdoors' },
  { label: 'Art and history', clause: 'art and history' },
  { label: 'Night out', clause: 'a proper night out' },
  { label: 'Coffee', clause: 'good coffee' },
  { label: 'With kids', clause: 'with kids' },
  { label: 'On a budget', clause: 'on a budget' },
  { label: 'No rushing', clause: 'no rushing' },
];

/**
 * The selected clauses as one sentence.
 *
 * Joined with commas and a final "and", which is what makes three selections
 * read as a sentence rather than as a list of tags. Order follows the chip
 * list rather than the order they were tapped, so the same selection always
 * produces the same words and toggling one off and on again does not reshuffle
 * everything around it.
 */
export function composeTaste(selected: Set<string>): string {
  const clauses = TASTE_CHIPS.filter((chip) => selected.has(chip.label)).map(
    (chip) => chip.clause
  );

  if (clauses.length === 0) return '';

  const last = clauses[clauses.length - 1] ?? '';
  const sentence =
    clauses.length === 1 ? last : `${clauses.slice(0, -1).join(', ')} and ${last}`;

  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}
