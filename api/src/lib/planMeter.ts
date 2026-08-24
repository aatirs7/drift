import { db } from '@/db/client';
import { planSessions } from '@/db/schema';

import { newId } from './ids';

/**
 * What one planning session cost, accumulated as it runs.
 *
 * A mutable object rather than a return value because `run` exits from a dozen
 * places, and a meter that only records the happy path measures the wrong
 * thing. The expensive sessions are the ones that fail late.
 */
export type PlanMeter = {
  userId: string;
  tripId: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  toolCalls: number;
  turns: number;
  proposalsForwarded: number;
  proposalsDropped: number;
  startedAt: number;
  outcome: string;
};

export function newMeter(userId: string, tripId: string, model: string): PlanMeter {
  return {
    userId,
    tripId,
    model,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    toolCalls: 0,
    turns: 0,
    proposalsForwarded: 0,
    proposalsDropped: 0,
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
 * this runs the user already has their plan.
 */
export async function writeMeter(meter: PlanMeter): Promise<void> {
  try {
    await db.insert(planSessions).values({
      id: newId('plan'),
      userId: meter.userId,
      tripId: meter.tripId,
      model: meter.model,
      inputTokens: meter.inputTokens,
      outputTokens: meter.outputTokens,
      cacheReadTokens: meter.cacheReadTokens,
      toolCalls: meter.toolCalls,
      turns: meter.turns,
      proposalsForwarded: meter.proposalsForwarded,
      proposalsDropped: meter.proposalsDropped,
      durationMs: Date.now() - meter.startedAt,
      outcome: meter.outcome,
    });
  } catch (error) {
    console.error('[drift-api] plan meter write failed', error);
  }
}
