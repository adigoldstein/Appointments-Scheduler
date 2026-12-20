import type { PendingActionPreview, Role } from '@app/shared/types';
import type { LabelMapper } from './label-mapper';

/** A tool as the model sees it: an English description and a JSON input schema (Anthropic tool-use format). */
export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: JsonSchema & { type: 'object' };
}

/** The subset of JSON Schema the tools use (and `validateToolInput` checks). */
export interface JsonSchema {
  type: 'object' | 'string' | 'integer' | 'number' | 'boolean';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  enum?: string[];
  pattern?: string;
}

export interface ModelTextBlock {
  type: 'text';
  text: string;
}

export interface ModelToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: unknown;
}

export interface ModelToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

export interface ModelMessage {
  role: 'user' | 'assistant';
  content: string | Array<ModelTextBlock | ModelToolUseBlock | ModelToolResultBlock>;
}

export interface ModelRequest {
  system: string;
  messages: ModelMessage[];
  tools: ToolDefinition[];
  /** `none` once the tool-call budget is spent: the model must answer in text. */
  toolChoice: 'auto' | 'none';
  maxTokens: number;
}

export interface ModelResponse {
  content: Array<ModelTextBlock | ModelToolUseBlock>;
  inputTokens: number;
  outputTokens: number;
  /** Why the model stopped (for example `end_turn`, `max_tokens`). Logged when a reply has no text; never the content. */
  stopReason?: string | null;
  /** The types of every block the model sent, including the ones the client drops (for example `thinking`). */
  blockTypes?: string[];
}

/** What a tool needs to run: the logged-in user (from the token, never from the model), this request's labels and its proposals. */
export interface ToolContext {
  userId: string;
  role: Role;
  labels: LabelMapper;
  /** The proposals this request created (returned to the browser as confirmation cards). */
  proposals: PendingActionPreview[];
  /** This request's id and the chat's id, set by the service. A proposal carries them, so its confirm row joins the request. */
  requestId?: string;
  conversationId?: string | null;
}

export interface AssistantTool {
  definition: ToolDefinition;
  /** Runs with an input that already passed the schema. The result is serialised as JSON for the model. */
  run(input: Record<string, unknown>, context: ToolContext): Promise<unknown>;
}

/** A tool failure the model may read (a bad input, a rule refusal). */
export class ToolInputError extends Error {}
