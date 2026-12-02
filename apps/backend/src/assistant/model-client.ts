import type { ModelRequest, ModelResponse } from './assistant.types';

/** The only place the assistant talks to a language model. Tests replace it with a fake. */
export abstract class ModelClient {
  abstract complete(request: ModelRequest): Promise<ModelResponse>;
}
