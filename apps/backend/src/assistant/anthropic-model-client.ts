import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { ENV_KEYS } from '../config/env.constants';
import type { EnvironmentVariables } from '../config/env.types';
import type { ModelRequest, ModelResponse } from './assistant.types';

type ModelBlock = ModelResponse['content'][number];
import { ModelClient } from './model-client';

export const ASSISTANT_MODEL = 'claude-haiku-5-5';

/** The Anthropic Messages API, with tool use. The key comes only from the validated environment and is never logged. */
@Injectable()
export class AnthropicModelClient extends ModelClient {
  private readonly client: Anthropic;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    super();
    this.client = new Anthropic({
      apiKey: config.getOrThrow<string>(ENV_KEYS.ANTHROPIC_API_KEY),
      timeout: config.getOrThrow('ASSISTANT_MODEL_TIMEOUT_MS', { infer: true }),
      maxRetries: config.getOrThrow('ASSISTANT_MODEL_RETRIES', { infer: true }),
    });
  }

  async complete(request: ModelRequest): Promise<ModelResponse> {
    const response = await this.client.messages.create({
      model: ASSISTANT_MODEL,
      max_tokens: request.maxTokens,
      system: request.system,
      messages: request.messages,
      tools: request.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: { ...tool.input_schema },
      })),
      tool_choice: { type: request.toolChoice },
    });

    return {
      content: response.content.flatMap((block): ModelBlock[] => {
        if (block.type === 'text') {
          return [{ type: 'text' as const, text: block.text }];
        }

        if (block.type === 'tool_use') {
          return [{ type: 'tool_use' as const, id: block.id, name: block.name, input: block.input }];
        }

        return [];
      }),
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      stopReason: response.stop_reason,
      blockTypes: response.content.map((block) => block.type),
    };
  }
}
