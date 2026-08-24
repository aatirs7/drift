import { randomUUID } from 'node:crypto';

/** Short, sortable-enough ids. Readable in logs, unlike a bare UUID. */
export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
}
