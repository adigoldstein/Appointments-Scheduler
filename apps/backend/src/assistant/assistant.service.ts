import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AssistantReply, AssistantTurn, Role } from '@app/shared/types';
import { israelNow } from '../scheduling/availability/israel-time';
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

/** At most this many tool calls per user message (the cost and loop guard). */
export const MAX_TOOL_CALLS = 5;
const MAX_OUTPUT_TOKENS = 1024;

/**
 * The assistant (docs/plans/assistant.md). The model only chooses tools; every tool calls an
 * existing service as the logged-in user, so the model can never pass a user id and no rule lives
 * in the prompt. Stateless: the browser sends the last few messages each time.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly model: ModelClient,
    private readonly clientTools: ClientAssistantTools,
    private readonly providerTools: ProviderAssistantTools,
    private readonly outcomes: ConfirmedOutcomeStore,
  ) {}

  async reply(userId: string, role: Role, turns: AssistantTurn[]): Promise<AssistantReply> {
    if (role !== Role.CLIENT && role !== Role.PROVIDER) {
      // Admin gets no assistant (docs/plans/assistant.md, decision 5 of ADR-0010).
      throw new BadRequestException('The assistant is not available for this role');
    }

    const history = prepareHistory(turns);
    // Role-scoped tools: a Client never gets a Provider tool, and the other way round.
    const isProvider = role === Role.PROVIDER;
    const tools = isProvider ? this.providerTools.tools() : this.clientTools.tools();
    const context: ToolContext = { userId, role, labels: new LabelMapper(), proposals: [] };
    const prompt = isProvider ? providerSystemPrompt(israelNow().today) : clientSystemPrompt(israelNow().today);
    const system = prompt + systemUpdatesBlock(this.outcomes.recent(userId));
    const messages: ModelMessage[] = history.map((turn) => ({ role: turn.role, content: turn.text }));
    let toolCalls = 0;
    let inputTokens = 0;
    let outputTokens = 0;

    // Each round is one model call; after the budget is spent, one last call that must answer in text.
    for (let round = 0; round <= MAX_TOOL_CALLS + 1; round += 1) {
      const response = await this.callModel(system, messages, tools, toolCalls >= MAX_TOOL_CALLS);
      inputTokens += response.inputTokens;
      outputTokens += response.outputTokens;
      const toolUses = response.content.filter((block): block is ModelToolUseBlock => block.type === 'tool_use');

      if (toolUses.length === 0) {
        const reply = response.content
          .map((block) => (block.type === 'text' ? block.text : ''))
          .join('')
          .trim();

        if (reply.length === 0) {
          throw new ServiceUnavailableException('Assistant gave no reply');
        }

        this.logger.log(`assistant reply: ${toolCalls} tool calls, ${inputTokens} input and ${outputTokens} output tokens`);
        // This return ends the whole request: 
        // the controller sends this value back to the client as the reply.
        return { reply, pendingActions: context.proposals };
      }

      const results: ModelToolResultBlock[] = [];

      for (const use of toolUses) {
        if (toolCalls >= MAX_TOOL_CALLS) {
          results.push(errorResult(use.id, 'Tool call limit reached for this message. Answer with what you have.'));
          continue;
        }

        toolCalls += 1;
        results.push(await this.runTool(tools, use, context));
      }

      messages.push({ role: 'assistant', content: response.content });
      messages.push({ role: 'user', content: results });
    }

    throw new ServiceUnavailableException('Assistant did not finish');
  }

  private async callModel(
    system: string,
    messages: ModelMessage[],
    tools: AssistantTool[],
    budgetSpent: boolean,
  ): Promise<ModelResponse> {
    try {
      return await this.model.complete({
        system,
        messages,
        tools: tools.map((tool) => tool.definition),
        toolChoice: budgetSpent ? 'none' : 'auto',
        maxTokens: MAX_OUTPUT_TOKENS,
      });
    } catch (error) {
      // Never log the request (it holds the user's text) or anything that could carry the key.
      this.logger.error(`model call failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      throw new ServiceUnavailableException('Assistant is unavailable');
    }
  }

  /** Validates the input against the tool's schema, runs it, and always answers with a tool_result the model can read. */
  private async runTool(tools: AssistantTool[], use: ModelToolUseBlock, context: ToolContext): Promise<ModelToolResultBlock> {
    const tool = tools.find((candidate) => candidate.definition.name === use.name);

    if (!tool) {
      return errorResult(use.id, `Unknown tool "${use.name}"`);
    }

    const problem = validateToolInput(tool.definition.input_schema, use.input);

    if (problem) {
      return errorResult(use.id, `Invalid input: ${problem}`);
    }

    try {
      const result = await tool.run(use.input as Record<string, unknown>, context);
      return { type: 'tool_result', tool_use_id: use.id, content: context.labels.redact(JSON.stringify(result)) };
    } catch (error) {
      if (error instanceof ToolInputError || error instanceof HttpException) {
        return errorResult(use.id, error.message);
      }

      this.logger.error(`tool ${use.name} failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      return errorResult(use.id, 'The tool failed. Tell the user you could not get this information.');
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
