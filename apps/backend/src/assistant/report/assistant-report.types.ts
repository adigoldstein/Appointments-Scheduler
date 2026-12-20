import type { AssistantFeedbackRating } from '@app/shared/types';
import type { TraceLabel, TraceMessage, TraceRound } from '../assistant-trace.types';

/** One chat request as the report reads it from `assistant_traces` (real client names inside). */
export interface ReportTrace {
  requestId: string;
  conversationId: string | null;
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
  createdAt: Date;
}

/** A rated request: its trace and the user's feedback on it. */
export interface ReportItem {
  trace: ReportTrace;
  rating: AssistantFeedbackRating;
  reason: string | null;
  comment: string | null;
  ratedAt: Date;
}

/** Another request of the same conversation, in short: where the rated one sits in the chat. */
export interface ReportSibling {
  requestId: string;
  createdAt: Date;
  outcome: string;
  lastUserText: string;
  /** The request's own labels: a name gets a different number in each request, so each is masked by its own. */
  labels: Record<string, TraceLabel>;
  rating: AssistantFeedbackRating | null;
}

export interface ReportOptions {
  /** Which ratings were asked for. */
  rating: AssistantFeedbackRating | 'all';
  /** The time window as the user typed it (for example "30d"), shown in the header. */
  since: string;
  /** Keep real client names. The default replaces them with the labels the model saw. */
  realNames: boolean;
  generatedAt: Date;
}

export interface ReportInput {
  items: ReportItem[];
  /** The other requests of each conversation, by conversation id. */
  siblings: Map<string, ReportSibling[]>;
  options: ReportOptions;
}
