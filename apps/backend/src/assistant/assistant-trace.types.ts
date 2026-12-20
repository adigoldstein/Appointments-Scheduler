import type { LabelKind } from './label-mapper';

/**
 * What one chat request left in `assistant_traces`, so a bad reply can be studied afterwards.
 * Text holds the real names the user saw (the labels the model saw are in `labels`, so both views can be rebuilt).
 */

/** One tool call inside a round: what the model asked for, and what the server answered. */
export interface TraceToolCall {
  name: string;
  input: Record<string, unknown>;
  result: unknown;
  outcome: string;
  durationMs: number;
}

/** One model call: what it said, and the tool calls it asked for. */
export interface TraceRound {
  stopReason: string | null;
  blockTypes: string[];
  text: string;
  toolCalls: TraceToolCall[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

/** What a label stood for in this request. `name` is set for clients only. */
export interface TraceLabel {
  kind: LabelKind;
  id: string;
  name?: string;
}

/** The turns the browser sent, as the user saw them (real names). */
export interface TraceMessage {
  role: 'user' | 'assistant';
  text: string;
}

/** One trace row, as AssistantTraceLog writes it. */
export interface AssistantTraceInput {
  requestId: string;
  conversationId: string | null;
  userId: string;
  role: string;
  outcome: string;
  promptHash: string;
  messages: TraceMessage[];
  rounds: TraceRound[];
  reply: string | null;
  labels: Record<string, TraceLabel>;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}
