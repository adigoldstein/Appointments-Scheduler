import { Injectable } from '@nestjs/common';
import type { PendingActionKind } from '@app/shared/types';

/** An outcome is told to the model for this long after it happened (then it is dropped). */
export const OUTCOME_TTL_MS = 60 * 60 * 1000;

/** At most this many outcomes are kept per user (the newest). */
const MAX_OUTCOMES_PER_USER = 10;

/** What really happened to a proposal: the server's own result of the click, never the browser's claim. */
export type ConfirmedOutcomeResult = 'booked' | 'cancelled' | 'discarded' | 'failed';

export interface ConfirmedOutcome {
  result: ConfirmedOutcomeResult;
  kind: PendingActionKind;
  date: string;
  start: string;
  meetingType: string;
  at: Date;
}

/**
 * The true results of the user's confirm / discard clicks, kept so the next model call can be told
 * about them (a click is a server action; the model never sees it otherwise). IN MEMORY, per user,
 * lost on a restart, with an expiry, like the pending actions and the daily limit.
 */
@Injectable()
export class ConfirmedOutcomeStore {
  private readonly outcomes = new Map<string, ConfirmedOutcome[]>();

  record(userId: string, outcome: Omit<ConfirmedOutcome, 'at'>, now: Date = new Date()): void {
    const kept = this.recent(userId, now);
    kept.push({ ...outcome, at: now });
    this.outcomes.set(userId, kept.slice(-MAX_OUTCOMES_PER_USER));
  }

  /** The user's outcomes from the last hour, oldest first. */
  recent(userId: string, now: Date = new Date()): ConfirmedOutcome[] {
    const kept = (this.outcomes.get(userId) ?? []).filter((outcome) => now.getTime() - outcome.at.getTime() < OUTCOME_TTL_MS);

    if (kept.length === 0) {
      this.outcomes.delete(userId);
    } else {
      this.outcomes.set(userId, kept);
    }

    return kept;
  }
}
