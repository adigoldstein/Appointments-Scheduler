import { BadRequestException, HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssistantReply, AssistantTurn, Role } from '@app/shared/types';
import type { EnvironmentVariables } from '../config/env.types';
import { israelNow } from '../scheduling/availability/israel-time';
import { AssistantEventLog } from './assistant-event-log.service';
import type { AssistantRunTotals, AssistantToolRun } from './assistant-event.types';
import { AssistantFailure } from './assistant-failure';
import { clientSystemPrompt, providerSystemPrompt, systemUpdatesBlock } from './assistant-prompt';
import {
  AssistantTool,
  ModelMessage,
  ModelResponse,
  ModelToolResultBlock,
  ModelToolUseBlock,
  ToolContext,
  ToolInputError,
} from './assistant.types';
import { ConfirmedOutcomeStore } from './confirmed-outcome.store';
import { LabelMapper } from './label-mapper';
import { ModelClient } from './model-client';
import { ClientAssistantTools } from './tools/client-tools';
import { ProviderAssistantTools } from './tools/provider-tools';
import { validateToolInput } from './validate-tool-input';


/** Who a model call or a tool call is made for. */
interface Actor {
  userId: string;
  role: Role;
}

/**
 * The assistant (docs/plans/assistant.md). The model only chooses tools; every tool calls an
 * existing service as the logged-in user, so the model can never pass a user id and no rule lives
 * in the prompt. Stateless: the browser sends the last few messages each time. Every request,
 * model call and tool call is written to the log (AssistantEventLog), without message text.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  /** At most this many tool calls per user message (the cost and loop guard). */
  private readonly maxToolCalls: number;
  /** Output tokens per model call. Room for reasoning blocks as well as the text (a small budget can end with no text). */
  private readonly maxOutputTokens: number;

  constructor(
    private readonly model: ModelClient,
    private readonly clientTools: ClientAssistantTools,
    private readonly providerTools: ProviderAssistantTools,
    private readonly outcomes: ConfirmedOutcomeStore,
    private readonly events: AssistantEventLog,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.maxToolCalls = config.getOrThrow('ASSISTANT_MAX_TOOL_CALLS', { infer: true });
    this.maxOutputTokens = config.getOrThrow('ASSISTANT_MAX_OUTPUT_TOKENS', { infer: true });
  }

  async reply(userId: string, role: Role, turns: AssistantTurn[]): Promise<AssistantReply> {
    if (role !== Role.CLIENT && role !== Role.PROVIDER) {
      // Admin gets no assistant (docs/plans/assistant.md, decision 5 of ADR-0010).
      throw new BadRequestException('The assistant is not available for this role');
    }

    const started = Date.now();
    const totals: AssistantRunTotals = { toolCalls: 0, inputTokens: 0, outputTokens: 0 };

    try {
      const reply = await this.converse({ userId, role }, turns, totals);
      await this.events.record({ userId, role, kind: 'request', outcome: 'ok', ...totals, durationMs: elapsed(started) });
      return reply;
    } catch (error) {
      const outcome = error instanceof AssistantFailure ? error.reason : error instanceof HttpException ? 'rejected' : 'error';
      await this.events.record({ userId, role, kind: 'request', outcome, ...totals, durationMs: elapsed(started) });
      throw error;
    }
  }

  private async converse(actor: Actor, turns: AssistantTurn[], totals: AssistantRunTotals): Promise<AssistantReply> {
    const { userId, role } = actor;
    const history = prepareHistory(turns);
    // Role-scoped tools: a Client never gets a Provider tool, and the other way round.
    const isProvider = role === Role.PROVIDER;
    const tools = isProvider ? this.providerTools.tools() : this.clientTools.tools();
    const context: ToolContext = { userId, role, labels: new LabelMapper(), proposals: [] };
    const prompt = isProvider ? providerSystemPrompt(israelNow().today) : clientSystemPrompt(israelNow().today);
    const system = prompt + systemUpdatesBlock(this.outcomes.recent(userId));
    if (isProvider) {
      // The provider's clients get their labels first, so a name in a message becomes a label before the model sees it.
      for (const client of await this.providerTools.activeClients(userId)) {
        context.labels.clientLabel(client.id, client.name);
      }
    }
    // The model sees labels only: names in the history (both the user's and the earlier replies') become labels.
    const forModel = (text: string): string => (isProvider ? context.labels.labelNames(text) : text);
    const messages: ModelMessage[] = history.map((turn) => ({ role: turn.role, content: forModel(turn.text) }));

    // Each round is one model call; after the budget is spent, one last call that must answer in text.
    for (let round = 0; round <= this.maxToolCalls + 1; round += 1) {
      const response = await this.callModel(system, messages, tools, totals.toolCalls >= this.maxToolCalls, actor);
      totals.inputTokens += response.inputTokens;
      totals.outputTokens += response.outputTokens;
      const toolUses = response.content.filter((block): block is ModelToolUseBlock => block.type === 'tool_use');

      if (toolUses.length === 0) {
        const reply = response.content
          .map((block) => (block.type === 'text' ? block.text : ''))
          .join('')
          .trim();

        if (reply.length === 0) {
          // The model_call row of this round says why (stop reason and block types).
          throw new AssistantFailure('no_reply', 'Assistant gave no reply');
        }

        this.logger.log(`assistant reply: ${totals.toolCalls} tool calls, ${totals.inputTokens} input and ${totals.outputTokens} output tokens`);
        // This return ends the whole request: the controller sends this value back to the client as the reply.
        // The browser sees names (the Provider's own clients); the model only ever saw labels.
        return {
          reply: context.labels.restoreNames(reply),
          pendingActions: context.proposals.map((proposal) => ({
            ...proposal,
            ...(proposal.client === undefined ? {} : { client: context.labels.restoreNames(proposal.client) }),
          })),
        };
      }

      const results: ModelToolResultBlock[] = [];

      for (const use of toolUses) {
        if (totals.toolCalls >= this.maxToolCalls) {
          results.push(errorResult(use.id, 'Tool call limit reached for this message. Answer with what you have.'));
          continue;
        }

        totals.toolCalls += 1;
        results.push(await this.runTool(tools, use, context));
      }

      messages.push({ role: 'assistant', content: response.content });
      messages.push({ role: 'user', content: results });
    }

    throw new AssistantFailure('loop_exhausted', 'Assistant did not finish');
  }

  private async callModel(
    system: string,
    messages: ModelMessage[],
    tools: AssistantTool[],
    budgetSpent: boolean,
    actor: Actor,
  ): Promise<ModelResponse> {
    const started = Date.now();

    try {
      const response = await this.model.complete({
        system,
        messages,
        tools: tools.map((tool) => tool.definition),
        toolChoice: budgetSpent ? 'none' : 'auto',
        maxTokens: this.maxOutputTokens,
      });

      await this.events.record({
        userId: actor.userId,
        role: actor.role,
        kind: 'model_call',
        outcome: 'ok',
        stopReason: response.stopReason ?? null,
        blockTypes: response.blockTypes,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        durationMs: elapsed(started),
      });
      return response;
    } catch (error) {
      await this.events.record({
        userId: actor.userId,
        role: actor.role,
        kind: 'model_call',
        outcome: 'error',
        httpStatus: statusOf(error),
        errorName: nameOf(error),
        durationMs: elapsed(started),
      });
      // Never log the request (it holds the user's text) or anything that could carry the key.
      this.logger.error(`model call failed: ${nameOf(error)}`);
      throw new AssistantFailure('model_error', 'Assistant is unavailable');
    }
  }

  /** Runs one tool call, logs it (name, outcome and reason only), and always answers with a tool_result the model can read. */
  private async runTool(tools: AssistantTool[], use: ModelToolUseBlock, context: ToolContext): Promise<ModelToolResultBlock> {
    const started = Date.now();
    const run = await this.executeTool(tools, use, context);
    const known = tools.some((candidate) => candidate.definition.name === use.name);

    await this.events.record({
      userId: context.userId,
      role: context.role,
      kind: 'tool_call',
      outcome: run.outcome,
      // Only a tool the server offers has a name in the log: the model's own text is not stored.
      toolName: known ? use.name : null,
      httpStatus: run.httpStatus,
      errorName: run.errorName,
      durationMs: elapsed(started),
    });
    return run.result;
  }

  private async executeTool(tools: AssistantTool[], use: ModelToolUseBlock, context: ToolContext): Promise<AssistantToolRun> {
    const tool = tools.find((candidate) => candidate.definition.name === use.name);

    if (!tool) {
      return { result: errorResult(use.id, `Unknown tool "${use.name}"`), outcome: 'unknown_tool' };
    }

    const problem = validateToolInput(tool.definition.input_schema, use.input);

    if (problem) {
      return { result: errorResult(use.id, `Invalid input: ${problem}`), outcome: 'invalid_input' };
    }

    try {
      const result = await tool.run(use.input as Record<string, unknown>, context);
      return {
        result: { type: 'tool_result', tool_use_id: use.id, content: context.labels.redact(JSON.stringify(result)) },
        outcome: 'ok',
      };
    } catch (error) {
      if (error instanceof ToolInputError) {
        return { result: errorResult(use.id, error.message), outcome: 'refused', errorName: 'ToolInputError' };
      }

      if (error instanceof HttpException) {
        return {
          result: errorResult(use.id, error.message),
          outcome: 'refused',
          httpStatus: error.getStatus(),
          errorName: error.constructor.name,
        };
      }

      this.logger.error(`tool ${use.name} failed: ${nameOf(error)}`);
      return {
        result: errorResult(use.id, 'The tool failed. Tell the user you could not get this information.'),
        outcome: 'tool_error',
        errorName: nameOf(error),
      };
    }
  }
}

function errorResult(toolUseId: string, message: string): ModelToolResultBlock {
  return { type: 'tool_result', tool_use_id: toolUseId, content: message, is_error: true };
}

/** The model needs the conversation to start with the user and end with the user's question. */
function prepareHistory(turns: AssistantTurn[]): AssistantTurn[] {
  const first = turns.findIndex((turn) => turn.role === 'user');
  const history = first === -1 ? [] : turns.slice(first);

  if (history.length === 0 || history[history.length - 1].role !== 'user') {
    throw new BadRequestException('The last message must be from the user');
  }

  return history;
}

function elapsed(started: number): number {
  return Date.now() - started;
}

/** The HTTP status of an SDK error (for example 429 or 529), or null when there is none. */
function statusOf(error: unknown): number | null {
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : null;
}

/** The error's class name only: never its message, which can carry request details. */
function nameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}
