import { fetch as streamingFetch } from 'expo/fetch';

import {
  PLAN_SCHEMA_VERSION,
  type ArrangeRequest,
  type ArrangedItemBlock,
  type NoteBlock,
  type PlanBlock,
  type SessionBlock,
  type SuggestRequest,
  type SuggestionCardBlock,
  type SummaryBlock,
  type TravelMode,
} from '@/data/planBlocks';
import { currentOwner } from './lock';
import type { ItemType } from '@/data/types';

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
 * v3 has two endpoints rather than one, so the transport below is
 * parameterised by a path and by a block reader. Suggest and arrange are the
 * same wire format, the same header gate and the same failure vocabulary,
 * and they differ only in which blocks are legal in the body. Passing the
 * reader in is what keeps that difference from becoming a second copy of the
 * chunk loop.
 *
 * Everything here treats the stream as hostile. A model writes the lines, so
 * a block is only rendered once every field it will be read through has been
 * checked, and anything unrecognised is dropped rather than guessed at.
 */

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? '';
const API_KEY = process.env.EXPO_PUBLIC_API_KEY ?? '';

/** What the flow reacts to. Ordinary blocks, plus the two ways a run ends. */
export type PlanEvent =
  /** A block that passed validation and is safe to render. */
  | { t: 'block'; block: PlanBlock }
  /**
   * The stream is a schema this build cannot read. Not a failure note: the
   * flow says to update the app, because retrying will not help.
   */
  | { t: 'outdated' }
  /** Everything that went wrong. The flow renders it as a dim note line. */
  | { t: 'failed'; text: string }
  /** The stream ended cleanly. Nothing follows. */
  | { t: 'done' };

export type PlanEventHandler = (event: PlanEvent) => void;

/** One message, used for a dead provider, a dead model and a dead network. */
const FAILED = "Can't plan right now. Try again later.";

const ITEM_TYPES: ItemType[] = ['flight', 'train', 'hotel', 'food', 'activity', 'other'];
const TRAVEL_MODES: TravelMode[] = ['walk', 'transit', 'drive'];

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

function time(value: unknown): value is string {
  return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value);
}

/**
 * One parsed line as a block, or null if it is not one this build can render.
 *
 * A reader returns null for both halves of the same rule: a type from a newer
 * server, and a type we do know that arrived malformed. Neither is worth
 * showing a user, and neither is worth stopping the stream over.
 */
export type BlockReader = (value: unknown) => PlanBlock | null;

/** Sent first by both endpoints, so it is read by both readers. */
function readSession(id: string, value: Json): SessionBlock | null {
  if (!text(value.sessionId) || !str(value.ask)) return null;
  return { t: 'session', id, sessionId: String(value.sessionId), ask: String(value.ask) };
}

function readNote(id: string, value: Json): NoteBlock | null {
  if (!text(value.text)) return null;
  return { t: 'note', id, text: String(value.text) };
}

function readSummary(id: string, value: Json): SummaryBlock | null {
  if (!text(value.text)) return null;
  return {
    t: 'summary',
    id,
    text: String(value.text),
    total: typeof value.total === 'number' ? value.total : 0,
  };
}

function readSuggestionCard(id: string, value: Json): SuggestionCardBlock | null {
  if (!text(value.placeId) || !text(value.name)) return null;
  if (!text(value.description) || !str(value.area)) return null;

  return {
    t: 'suggestionCard',
    id,
    placeId: String(value.placeId),
    name: String(value.name),
    description: String(value.description),
    area: String(value.area),
    // A place with no set hours is legitimate (a park, a viewpoint), so a
    // missing or malformed time is emptied rather than failing the card.
    opensAt: time(value.opensAt) ? value.opensAt : null,
    // Always null until a real provider is wired. The card draws a monochrome
    // field for it either way, so the two cases render the same shape.
    photoRef: text(value.photoRef) ? String(value.photoRef) : null,
  };
}

/** To the row below. Both halves have to be sane or the connector is dropped. */
function readTravel(value: unknown): ArrangedItemBlock['travelToNext'] {
  if (!isObject(value)) return undefined;
  const { minutes, mode } = value;
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) return undefined;
  if (!str(mode) || !TRAVEL_MODES.includes(mode as TravelMode)) return undefined;
  return { minutes: Math.round(minutes), mode: mode as TravelMode };
}

function readArrangedItem(id: string, value: Json): ArrangedItemBlock | null {
  if (!text(value.name) || !time(value.time)) return null;
  if (!str(value.itemType) || !ITEM_TYPES.includes(value.itemType as ItemType)) return null;

  const block: ArrangedItemBlock = {
    t: 'arrangedItem',
    id,
    placeId: text(value.placeId) ? String(value.placeId) : null,
    name: String(value.name),
    time: String(value.time),
    itemType: value.itemType as ItemType,
    subtitle: str(value.subtitle) ? value.subtitle : '',
  };

  // An echo of an item the day already had. Carried only when there is no
  // placeId, because a row cannot be both a suggestion and an anchor.
  if (block.placeId === null && text(value.existingItemId)) {
    block.existingItemId = String(value.existingItemId);
  }
  if (text(value.note)) block.note = String(value.note);
  if (text(value.photoRef)) block.photoRef = String(value.photoRef);
  if (text(value.address)) block.address = String(value.address);

  const travel = readTravel(value.travelToNext);
  if (travel) block.travelToNext = travel;

  return block;
}

/** Which blocks the suggest phase may send. A card in arrange is dropped. */
export const readSuggestBlock: BlockReader = (value) => {
  if (!isObject(value) || !text(value.id)) return null;
  const id = String(value.id);

  switch (value.t) {
    case 'session':
      return readSession(id, value);
    case 'note':
      return readNote(id, value);
    case 'suggestionCard':
      return readSuggestionCard(id, value);
    case 'summary':
      return readSummary(id, value);
    default:
      return null;
  }
};

/** Which blocks the arrange phase may send. */
export const readArrangeBlock: BlockReader = (value) => {
  if (!isObject(value) || !text(value.id)) return null;
  const id = String(value.id);

  switch (value.t) {
    case 'session':
      return readSession(id, value);
    case 'note':
      return readNote(id, value);
    case 'arrangedItem':
      return readArrangedItem(id, value);
    case 'summary':
      return readSummary(id, value);
    default:
      return null;
  }
};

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
function consumeLine(
  line: string,
  state: { header: boolean },
  read: BlockReader,
  emit: PlanEventHandler
): LineResult {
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

  const block = read(parsed);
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
  read: BlockReader,
  emit: PlanEventHandler,
  options: { delayMs?: number; signal?: AbortSignal } = {}
): Promise<void> {
  const { delayMs = 220, signal } = options;
  const state = { header: false };

  for (const line of ndjson.split('\n')) {
    if (signal?.aborted) return;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (signal?.aborted) return;
    if (consumeLine(line, state, read, emit) === 'stop') return;
  }

  emit({ t: 'done' });
}

export function isPlanStreamConfigured(): boolean {
  return BASE_URL.length > 0 && API_KEY.length > 0;
}

/**
 * Streams one planner phase, rendering blocks as they arrive.
 *
 * Never rejects. Every failure the user could hit, an unreachable server, a
 * dead places provider, an exhausted quota, a model that produced nothing
 * usable, arrives as a `failed` event, because the spec says failures are
 * note blocks and never alerts. Aborting the signal, which is what leaving a
 * stage mid stream does, ends the read and emits nothing further.
 *
 * Note what aborting no longer means. In v2 closing the sheet threw the run
 * away, because the run was the state. In v3 the session on the server is the
 * state, so an aborted read stops the rendering and leaves the session alone.
 */
async function streamPhase(
  path: string,
  body: unknown,
  read: BlockReader,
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
    response = await streamingFetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        // The planner reads and writes the same trips as everything else, so
        // it has to name the same account.
        'X-Drift-Owner': currentOwner(),
        'Content-Type': 'application/json',
        Accept: 'application/x-ndjson',
      },
      body: JSON.stringify(body),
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
        if (consumeLine(line, state, read, countingEmit) === 'stop') {
          await reader.cancel();
          return;
        }
      }
    }

    // A stream that ends without a trailing newline leaves its last block in
    // the buffer, so it is flushed rather than dropped.
    buffer += decoder.decode();
    if (buffer.trim() && consumeLine(buffer, state, read, countingEmit) === 'stop') return;
  } catch {
    if (signal?.aborted) return;
    emit({ t: 'failed', text: FAILED });
    return;
  }

  // A stream that connected, said nothing renderable and hung up is a failure
  // the user has to be told about, not an empty deck they should stare at.
  if (blocks === 0) {
    emit({ t: 'failed', text: FAILED });
    return;
  }

  emit({ t: 'done' });
}

/** Deals a hand of suggestion cards for one day. */
export function streamSuggest(
  input: SuggestRequest,
  emit: PlanEventHandler,
  options: { signal?: AbortSignal } = {}
): Promise<void> {
  return streamPhase('/api/plan/suggest', input, readSuggestBlock, emit, options);
}

/** Sequences the session's picks around the day's existing items. */
export function streamArrange(
  input: ArrangeRequest,
  emit: PlanEventHandler,
  options: { signal?: AbortSignal } = {}
): Promise<void> {
  return streamPhase('/api/plan/arrange', input, readArrangeBlock, emit, options);
}
