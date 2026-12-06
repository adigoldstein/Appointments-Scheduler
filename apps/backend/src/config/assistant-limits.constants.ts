/**
 * The assistant's limits and their production defaults. Each one can be set by an environment
 * variable (see env.validation.ts); when the variable is missing, the default applies. The e2e
 * tests pin these defaults, so a development `.env` cannot change what the tests expect.
 */

/** Requests per user per Israel day. Every POST to the assistant counts, including ones that fail. */
export const DEFAULT_ASSISTANT_DAILY_LIMIT = 20;
export const ASSISTANT_DAILY_LIMIT_RANGE = { min: 1, max: 1000 } as const;

/** Tool calls per user message. */
export const DEFAULT_ASSISTANT_MAX_TOOL_CALLS = 5;
export const ASSISTANT_MAX_TOOL_CALLS_RANGE = { min: 1, max: 20 } as const;

/** Output tokens per model call. Reasoning blocks use the same budget. */
export const DEFAULT_ASSISTANT_MAX_OUTPUT_TOKENS = 2048;
export const ASSISTANT_MAX_OUTPUT_TOKENS_RANGE = { min: 256, max: 8192 } as const;

/** How long one model call may take, in milliseconds. */
export const DEFAULT_ASSISTANT_MODEL_TIMEOUT_MS = 30_000;
export const ASSISTANT_MODEL_TIMEOUT_MS_RANGE = { min: 5_000, max: 120_000 } as const;

/** Extra attempts the SDK makes after a failed model call (0 means none). */
export const DEFAULT_ASSISTANT_MODEL_RETRIES = 1;
export const ASSISTANT_MODEL_RETRIES_RANGE = { min: 0, max: 3 } as const;
