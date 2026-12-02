import { Injectable } from '@nestjs/common';
import { israelNow } from '../scheduling/availability/israel-time';

/** Requests per user per Israel day (decision 2). Every call to `POST /assistant/messages` counts. */
export const ASSISTANT_DAILY_LIMIT = 20;

/**
 * The per-user daily limit. IN MEMORY: one counter per user in this process, reset when the Israel
 * date changes, and lost on a restart. That is enough for a single-process POC; with more than one
 * instance (or to survive restarts) the counter would move to the database.
 */
@Injectable()
export class AssistantLimitService {
  private readonly counts = new Map<string, { day: string; count: number }>();

  /** Counts one request. Returns false when the user is already at the daily limit (nothing is counted then). */
  tryConsume(userId: string, now: Date = new Date()): boolean {
    const { today } = israelNow(now);
    this.dropOtherDays(today);
    const entry = this.counts.get(userId);

    if (!entry || entry.day !== today) {
      this.counts.set(userId, { day: today, count: 1 });
      return true;
    }

    if (entry.count >= ASSISTANT_DAILY_LIMIT) {
      return false;
    }

    entry.count += 1;
    return true;
  }

  /** Keeps the map from growing: entries of earlier days are of no use. */
  private dropOtherDays(today: string): void {
    for (const [userId, entry] of this.counts) {
      if (entry.day !== today) {
        this.counts.delete(userId);
      }
    }
  }
}
