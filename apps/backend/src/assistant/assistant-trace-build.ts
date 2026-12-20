import { createHash } from 'node:crypto';
import { Role } from '@app/shared/types';
import { clientSystemPrompt, providerSystemPrompt } from './assistant-prompt';
import type { AssistantTraceInput, TraceMessage, TraceRound } from './assistant-trace.types';
import type { LabelMapper } from './label-mapper';

/** What one chat request collects while it runs, for its trace row. */
export interface RunTrace {
  rounds: TraceRound[];
  /** The request's labels. Null when the request failed before it made any. */
  labels: LabelMapper | null;
  reply: string | null;
}

/** The ids and totals a trace row needs besides the collected rounds. */
export interface TraceHeader {
  requestId: string;
  conversationId: string | null;
  userId: string;
  role: Role;
  outcome: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

/**
 * SHA-256 of the role's system prompt, written with an empty date so the hash changes only when the
 * prompt's wording does (the date and the recent-outcomes block are added later, per request).
 */
export function promptHashFor(role: Role): string {
  const prompt = role === Role.PROVIDER ? providerSystemPrompt('') : clientSystemPrompt('');
  return createHash('sha256').update(prompt).digest('hex');
}

/** Every string inside a value passed through `change`; numbers, booleans and null stay as they are. */
export function mapStrings(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === 'string') {
    return change(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => mapStrings(item, change));
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]));
  }

  return value;
}

/**
 * The trace row of one request. The model saw labels ("לקוח 3"); the row holds the real client names
 * the user saw, and `labels` says what each label stood for, so both views can be rebuilt.
 */
export function buildTrace(header: TraceHeader, turns: TraceMessage[], run: RunTrace): AssistantTraceInput {
  const names = (text: string): string => (run.labels ? run.labels.restoreClientNames(text) : text);

  return {
    ...header,
    promptHash: promptHashFor(header.role),
    messages: turns.map((turn) => ({ role: turn.role, text: turn.text })),
    rounds: mapStrings(run.rounds, names) as TraceRound[],
    reply: run.reply,
    labels: run.labels ? run.labels.snapshot() : {},
  };
}
