import { fetch as streamingFetch } from 'expo/fetch';

import {
  PLAN_SCHEMA_VERSION,
  type DayHeaderBlock,
  type NoteBlock,
  type PlanBlock,
  type PlanRequest,
  type ProposalBlock,
  type QuestionBlock,
  type SummaryBlock,
} from '@/data/planBlocks';
import { currentOwner } from './lock';
import type { ItemMeta, ItemType } from '@/data/types';

/**
 * The planner's read side, and the second HTTP client in the app.
 *
 * `request()` in api.ts cannot be reused and should not be retrofitted: it
 * ends in `await response.json()`, which buffers the whole body before the
 * caller sees a byte. The entire point of the planner is that blocks appear
 * while the model is still writing them, so this reads the response as it
 * arrives instead.
 *
 * That needs `response.body`, which React Native's built in fetch does not
 * expose. `expo/fetch` does. It is a WinterCG fetch that ships inside the
 * `expo` package itself (its native module is declared in expo's own
 * expo-module.config.json, on both apple and android), so it is already
 * linked into any existing build of this app and adds no dependency and no
 * config plugin. In other words the planner is an over the air update, not a
 * new binary. On web the same import resolves to the platform fetch, which
 * has had streaming bodies for years.
 *
 * Everything here treats the stream as hostile. A model writes the lines, so
 * a block is only rendered once every field it will be read through has been
 * checked, and anything unrecognised is dropped rather than guessed at.
 */

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? '';
const API_KEY = process.env.EXPO_PUBLIC_API_KEY ?? '';

/** What the sheet reacts to. Ordinary blocks, plus the two ways a run ends. */
export type PlanEvent =
  /** A block that passed validation and is safe to render. */
  | { t: 'block'; block: PlanBlock }
  /**
   * The stream is a schema this build cannot read. Not a failure note: the
   * sheet says to update the app, because retrying will not help.
   */
  | { t: 'outdated' }
  /** Everything that went wrong. The sheet renders it as a dim note line. */
  | { t: 'failed'; text: string }
  /** The stream ended cleanly. Nothing follows. */
  | { t: 'done' };

export type PlanEventHandler = (event: PlanEvent) => void;

/** One message, used for a dead provider, a dead model and a dead network. */
const FAILED = "Can't plan right now. Try again later.";

const ITEM_TYPES: ItemType[] = ['flight', 'train', 'hotel', 'food', 'activity', 'other'];

/**
 * Every field ItemMeta may carry, and the whole of it.
 *
 * The API's validator is strict and rejects an unknown key outright, so a
 * proposal carrying one would be accepted by the user and then refused at the
 * write. Dropping the stray key here instead means what the user sees is what
 * can actually be saved. Note there is no `mode` and no `carrier`: the Phase 5
 * spec predates the schema that shipped.
 */
const META_KEYS = ['from', 'to', 'code', 'depTime', 'arrTime', 'address', 'confirmation'] as const;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): value is string {
  return typeof value === 'string';
}

/** Non empty, because an empty title renders as a blank row. */
function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function date(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function time(value: unknown): value is string {
  return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value);
}

/**
 * Meta reduced to the fields that exist, or null.
 *
 * Unknown keys are dropped rather than rejecting the block: a stray field is
 * the model being sloppy, not the proposal being wrong, and the seven real
 * fields are all optional anyway.
 */
function readMeta(value: unknown): ItemMeta | null {
  if (!isObject(value)) return null;

  const meta: ItemMeta = {};
  for (const key of META_KEYS) {
    const field = value[key];
    if (!text(field)) continue;
    if ((key === 'depTime' || key === 'arrTime') && !time(field)) continue;
    meta[key] = field.trim();
  }

  return Object.keys(meta).length > 0 ? meta : null;
}

/** Up to three, each needing both halves to be worth cycling to. */
function readAlternatives(value: unknown): { title: string; placeId: string }[] | undefined {
  if (!Array.isArray(value)) return undefined;

  const out = value
    .filter(isObject)
    .filter((candidate) => text(candidate.title) && text(candidate.placeId))
    .slice(0, 3)
    .map((candidate) => ({ title: String(candidate.title), placeId: String(candidate.placeId) }));

  return out.length > 0 ? out : undefined;
}

/**
 * One parsed line as a block, or null if it is not one this build can render.
 *
 * Null covers both halves of the same rule: a type from a newer server, and a
 * type we do know that arrived malformed. Neither is worth showing a user, and
 * neither is worth stopping the stream over.
 */
function readBlock(value: unknown): PlanBlock | null {
  if (!isObject(value) || !text(value.id)) return null;

  const id = String(value.id);

  switch (value.t) {
    case 'question': {
      if (!text(value.text) || !Array.isArray(value.chips)) return null;
      const chips = value.chips.filter(text);
      if (chips.length === 0) return null;
      const block: QuestionBlock = { t: 'question', id, text: String(value.text), chips };
      if (value.multi === true) block.multi = true;
      return block;
    }

    case 'note': {
      if (!text(value.text)) return null;
      const block: NoteBlock = { t: 'note', id, text: String(value.text) };
      return block;
    }

    case 'dayHeader': {
      if (!date(value.date) || !text(value.title)) return null;
      const block: DayHeaderBlock = {
        t: 'dayHeader',
        id,
        date: value.date,
        title: String(value.title),
      };
      return block;
    }

    case 'proposal': {
      if (!date(value.date) || !text(value.title)) return null;
      if (!str(value.itemType) || !ITEM_TYPES.includes(value.itemType as ItemType)) return null;

      const block: ProposalBlock = {
        t: 'proposal',
        id,
        date: value.date,
        itemType: value.itemType as ItemType,
        meta: readMeta(value.meta),
        title: String(value.title),
        subtitle: str(value.subtitle) ? value.subtitle : '',
        // An untimed proposal is legitimate (a whole afternoon walk), so a
        // missing or malformed time is emptied rather than failing the block.
        time: time(value.time) ? value.time : null,
        placeId: text(value.placeId) ? String(value.placeId) : null,
      };

      const alternatives = readAlternatives(value.alternatives);
      if (alternatives) block.alternatives = alternatives;
      return block;
    }

    case 'summary': {
      if (!text(value.text)) return null;
      const block: SummaryBlock = {
        t: 'summary',
        id,
        text: String(value.text),
        accepted: typeof value.accepted === 'number' ? value.accepted : 0,
        total: typeof value.total === 'number' ? value.total : 0,
      };
      return block;
    }

    default:
      return null;
  }
}

/**
 * The version gate.
 *
 * Only a major difference is refused. The version is a single integer today,
 * so any difference is a major one, but reading it through one function keeps
 * the rule in one place for when it is not.
 */
function readable(version: unknown): boolean {
  return typeof version === 'number' && Math.floor(version) === PLAN_SCHEMA_VERSION;
}

type LineResult = 'continue' | 'stop';

/**
 * Feeds one NDJSON line into the handler.
 *
 * Kept separate from the transport so the same parser runs over a live
 * response and over a recorded fixture, which is the only way the failure
 * paths can be exercised deterministically.
 */
function consumeLine(line: string, state: { header: boolean }, emit: PlanEventHandler): LineResult {
  const trimmed = line.trim();
  if (!trimmed) return 'continue';

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    console.warn('planStream: dropped a line that is not JSON');
    return 'continue';
  }

  if (isObject(parsed) && parsed.t === 'header') {
    state.header = true;
    if (!readable(parsed.version)) {
      emit({ t: 'outdated' });
      return 'stop';
    }
    return 'continue';
  }

  // A stream with no header at all is a server we cannot vouch for, so it is
  // treated the same as one announcing a version we cannot read.
  if (!state.header) {
    emit({ t: 'outdated' });
    return 'stop';
  }

  const block = readBlock(parsed);
  if (!block) {
    console.warn('planStream: dropped an unrecognised block', trimmed.slice(0, 200));
    return 'continue';
  }

  emit({ t: 'block', block });
  return 'continue';
}

/**
 * Replays recorded NDJSON through the same parser the network path uses.
 *
 * `delayMs` is what makes a fixture look like a stream rather than a paste,
 * which matters because progressive rendering is most of what there is to
 * look at here.
 */
export async function replayPlan(
  ndjson: string,
  emit: PlanEventHandler,
  options: { delayMs?: number; signal?: AbortSignal } = {}
): Promise<void> {
  const { delayMs = 260, signal } = options;
  const state = { header: false };

  for (const line of ndjson.split('\n')) {
    if (signal?.aborted) return;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (signal?.aborted) return;
    if (consumeLine(line, state, emit) === 'stop') return;
  }

  emit({ t: 'done' });
}

export function isPlanStreamConfigured(): boolean {
  return BASE_URL.length > 0 && API_KEY.length > 0;
}

/**
 * Streams a plan from the API, rendering blocks as they arrive.
 *
 * Never rejects. Every failure the user could hit, an unreachable server, a
 * dead places provider, an exhausted quota, a model that produced nothing
 * usable, arrives as a `failed` event, because the spec says failures are
 * note blocks and never alerts. Aborting the signal, which is what closing
 * the sheet mid stream does, ends the read and emits nothing further, so
 * nothing partial is ever written.
 */
export async function streamPlan(
  input: PlanRequest,
  emit: PlanEventHandler,
  options: { signal?: AbortSignal } = {}
): Promise<void> {
  const { signal } = options;

  if (!isPlanStreamConfigured()) {
    emit({ t: 'failed', text: FAILED });
    return;
  }

  let response: Awaited<ReturnType<typeof streamingFetch>>;
  try {
    response = await streamingFetch(`${BASE_URL}/api/plan`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        // The planner reads and writes the same trips as everything else, so
        // it has to name the same account.
        'X-Drift-Owner': currentOwner(),
        'Content-Type': 'application/json',
        Accept: 'application/x-ndjson',
      },
      body: JSON.stringify(input),
      signal,
    });
  } catch {
    if (!signal?.aborted) emit({ t: 'failed', text: FAILED });
    return;
  }

  if (!response.ok || !response.body) {
    // 429 is the daily session limit, which is worth saying plainly: the user
    // can act on it, where a generic failure would just invite a retry.
    emit({
      t: 'failed',
      text:
        response.status === 429
          ? "That's all the planning for today. Try again tomorrow."
          : FAILED,
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const state = { header: false };
  let buffer = '';
  let blocks = 0;

  const countingEmit: PlanEventHandler = (event) => {
    if (event.t === 'block') blocks += 1;
    emit(event);
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      // Chunks split wherever the network felt like it, so a line can arrive
      // in halves. Everything up to the last newline is complete; the rest is
      // held over for the next chunk. `stream: true` does the same for a
      // multibyte character straddling the boundary.
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (consumeLine(line, state, countingEmit) === 'stop') {
          await reader.cancel();
          return;
        }
      }
    }

    // A stream that ends without a trailing newline leaves its last block in
    // the buffer, so it is flushed rather than dropped.
    buffer += decoder.decode();
    if (buffer.trim() && consumeLine(buffer, state, countingEmit) === 'stop') return;
  } catch {
    if (signal?.aborted) return;
    emit({ t: 'failed', text: FAILED });
    return;
  }

  // A stream that connected, said nothing renderable and hung up is a failure
  // the user has to be told about, not an empty plan they should stare at.
  if (blocks === 0) {
    emit({ t: 'failed', text: FAILED });
    return;
  }

  emit({ t: 'done' });
}
