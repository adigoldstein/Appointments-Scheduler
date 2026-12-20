import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { PendingActionPreview } from '@app/shared/types';
import {
  PendingAction,
  PendingActionData,
  PendingActionGoneReason,
  PendingActionLookup,
} from './pending-action.types';

/** A proposal waits this long for the click on "אישור" (decision 3: a few minutes). */
export const PENDING_ACTION_TTL_MS = 5 * 60 * 1000;

/** Injection token for the expiry, so a test can use a short one (no sleeping). */
export const PENDING_ACTION_TTL = 'PENDING_ACTION_TTL_MS';

/** Expired entries are kept this long (to answer 410 instead of 404), then dropped. */
const KEEP_AFTER_EXPIRY_MS = 10 * 60 * 1000;

/**
 * Pending actions (docs/plans/assistant.md, decision 3). A write tool only stores one of these;
 * the write runs when the owner confirms, once. IN MEMORY: per process, lost on a restart (the
 * user just asks again), like the daily limit. With more than one instance (or to survive
 * restarts) it would move to the database.
 */
@Injectable()
export class PendingActionStore {
  private readonly actions = new Map<string, PendingAction>();

  constructor(@Optional() @Inject(PENDING_ACTION_TTL) private readonly ttlMs: number = PENDING_ACTION_TTL_MS) {}

  /** Stores a proposal for `userId` and returns it with its fresh id (the id is in the preview too). */
  create(
    userId: string,
    data: PendingActionData,
    preview: Omit<PendingActionPreview, 'actionId'>,
    now: Date = new Date(),
    origin: { requestId: string | null; conversationId: string | null } = { requestId: null, conversationId: null },
  ): PendingAction {
    this.dropStale(now);
    const id = randomUUID();
    const action: PendingAction = {
      id,
      userId,
      data,
      preview: { actionId: id, ...preview },
      requestId: origin.requestId,
      conversationId: origin.conversationId,
      createdAt: now,
      expiresAt: new Date(now.getTime() + this.ttlMs),
      status: 'pending',
    };
    this.actions.set(id, action);
    return action;
  }

  /** Looks up an action of `userId`. Does not change anything. */
  lookup(id: string, userId: string, now: Date = new Date()): PendingActionLookup {
    const action = this.actions.get(id);

    if (!action || action.userId !== userId) {
      return { state: 'missing' };
    }

    const reason = this.goneReason(action, now);
    return reason ? { state: 'gone', reason } : { state: 'ready', action };
  }

  /**
   * Takes the action for a confirm: it becomes `processing` at once (synchronously), so a second
   * confirm that arrives while the write runs is refused like a used action. Call `markUsed` when
   * the write succeeded, `release` when the real rules refused it.
   */
  claim(id: string, userId: string, now: Date = new Date()): PendingActionLookup {
    const found = this.lookup(id, userId, now);

    if (found.state === 'ready') {
      found.action.status = 'processing';
    }

    return found;
  }

  markUsed(action: PendingAction): void {
    action.status = 'used';
  }

  /** The write was refused: the action stays usable (until it expires). */
  release(action: PendingAction): void {
    action.status = 'pending';
  }

  /** The owner dropped it. Same lookup rules as `claim`. */
  discard(id: string, userId: string, now: Date = new Date()): PendingActionLookup {
    const found = this.lookup(id, userId, now);

    if (found.state === 'ready') {
      found.action.status = 'discarded';
    }

    return found;
  }

  private goneReason(action: PendingAction, now: Date): PendingActionGoneReason | null {
    if (action.status === 'used' || action.status === 'processing') {
      return 'used';
    }

    if (action.status === 'discarded') {
      return 'discarded';
    }

    return now.getTime() >= action.expiresAt.getTime() ? 'expired' : null;
  }

  private dropStale(now: Date): void {
    for (const [id, action] of this.actions) {
      if (now.getTime() - action.expiresAt.getTime() > KEEP_AFTER_EXPIRY_MS) {
        this.actions.delete(id);
      }
    }
  }
}
