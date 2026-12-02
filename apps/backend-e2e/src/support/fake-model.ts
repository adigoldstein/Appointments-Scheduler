import type { ModelRequest, ModelResponse, ModelToolResultBlock } from '../../../backend/src/assistant/assistant.types';
import { ModelClient } from '../../../backend/src/assistant/model-client';

/** A scripted stand-in for the model: no network. `script` sees every request and answers it. */
export class FakeModelClient extends ModelClient {
  requests: ModelRequest[] = [];
  script: (request: ModelRequest, call: number) => ModelResponse = () => text('שלום');

  async complete(modelRequest: ModelRequest): Promise<ModelResponse> {
    this.requests.push(JSON.parse(JSON.stringify(modelRequest)) as ModelRequest);
    return this.script(modelRequest, this.requests.length);
  }

  /** Every tool_result the model was shown (the last request carries the whole exchange). */
  toolResults(): ModelToolResultBlock[] {
    return (this.requests[this.requests.length - 1]?.messages ?? [])
      .flatMap((m) => (Array.isArray(m.content) ? m.content : []))
      .filter((block): block is ModelToolResultBlock => block.type === 'tool_result');
  }
}

export const text = (value: string): ModelResponse => ({
  content: [{ type: 'text', text: value }],
  inputTokens: 10,
  outputTokens: 5,
});

export const toolUse = (name: string, input: unknown, id = `toolu_${name}`): ModelResponse => ({
  content: [{ type: 'tool_use', id, name, input }],
  inputTokens: 10,
  outputTokens: 5,
});
