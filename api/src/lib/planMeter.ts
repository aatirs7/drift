import { db } from '@/db/client';
import { planCalls } from '@/db/schema';

import { newId } from './ids';

/**
 * What one call to the model cost, accumulated as it runs.
 *
 * A mutable object rather than a return value because `run` exits from a dozen
 * places, and a meter that only records the happy path measures the wrong
 * thing. The expensive calls are the ones that fail late.
 *
 * One row per call, not per session. A v3 session can be several calls (a
 * hand, a re-ask, an arrange) and the interesting question is what each phase
 * costs, so the phase and the session id both ride on the row.
 */
export type PlanMeter = {
  userId: string;
  tripId: string;
  /** Null only for the retired v2 route, which has no session to belong to. */
  sessionId: string | null;
  phase: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  toolCalls: number;
  turns: number;
  cardsForwarded: number;
  cardsDropped: number;
  startedAt: number;
  outcome: string;
};

export function newMeter(input: {
  userId: string;
  tripId: string;
  sessionId: string | null;
  phase: string;
  model: string;
}): PlanMeter {
  return {
    ...input,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    toolCalls: 0,
    turns: 0,
    cardsForwarded: 0,
    cardsDropped: 0,
    startedAt: Date.now(),
    outcome: 'unknown',
  };
}

/** Adds one model turn's usage. Tolerates a usage shape without cache fields. */
export function recordTurn(meter: PlanMeter, usage: unknown, toolCalls: number): void {
  const u = usage as
    | { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number }
    | undefined;

  meter.turns += 1;
  meter.toolCalls += toolCalls;
  meter.inputTokens += u?.input_tokens ?? 0;
  meter.outputTokens += u?.output_tokens ?? 0;
  meter.cacheReadTokens += u?.cache_read_input_tokens ?? 0;
}

/**
 * Writes the meter. Never throws.
 *
 * Measurement must not be able to break the thing it measures, and by the time
 * this runs the user already has their cards.
 */
export async function writeMeter(meter: PlanMeter): Promise<void> {
  try {
    await db.insert(planCalls).values({
      id: newId('plan'),
      userId: meter.userId,
      tripId: meter.tripId,
      sessionId: meter.sessionId,
      phase: meter.phase,
      model: meter.model,
      inputTokens: meter.inputTokens,
      outputTokens: meter.outputTokens,
      cacheReadTokens: meter.cacheReadTokens,
      toolCalls: meter.toolCalls,
      turns: meter.turns,
      cardsForwarded: meter.cardsForwarded,
      cardsDropped: meter.cardsDropped,
      durationMs: Date.now() - meter.startedAt,
      outcome: meter.outcome,
    });
  } catch (error) {
    console.error('[drift-api] plan meter write failed', error);
  }
}
