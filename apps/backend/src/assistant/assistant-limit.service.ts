import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.types';
import { israelNow } from '../scheduling/availability/israel-time';

/**
 * The per-user daily limit. IN MEMORY: one counter per user in this process, reset when the Israel
 * date changes, and lost on a restart. That is enough for a single-process POC; with more than one
 * instance (or to survive restarts) the counter would move to the database.
 *
 * The number of requests per day is ASSISTANT_DAILY_LIMIT (default in assistant-limits.constants.ts).
 * Every call to `POST /assistant/messages` counts.
 */
@Injectable()
export class AssistantLimitService {
  private readonly counts = new Map<string, { day: string; count: number }>();
  private readonly dailyLimit: number;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.dailyLimit = config.getOrThrow('ASSISTANT_DAILY_LIMIT', { infer: true });
  }

  /** Counts one request. Returns false when the user is already at the daily limit (nothing is counted then). */
  tryConsume(userId: string, now: Date = new Date()): boolean {
    const { today } = israelNow(now);
    this.dropOtherDays(today);
    const entry = this.counts.get(userId);

    if (!entry || entry.day !== today) {
      this.counts.set(userId, { day: today, count: 1 });
      return true;
    }

    if (entry.count >= this.dailyLimit) {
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
