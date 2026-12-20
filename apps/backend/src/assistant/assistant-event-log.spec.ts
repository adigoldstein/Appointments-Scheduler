import { Repository } from 'typeorm';
import { AssistantEventLog } from './assistant-event-log.service';
import { AssistantEventEntity } from './entities/assistant-event.entity';

describe('AssistantEventLog', () => {
  const insert = jest.fn();
  const repository = { insert } as unknown as Repository<AssistantEventEntity>;
  let log: AssistantEventLog;

  beforeEach(() => {
    jest.resetAllMocks();
    log = new AssistantEventLog(repository);
  });

  it('writes one row with the fields it was given, and nulls for the rest', async () => {
    insert.mockResolvedValue(undefined);

    await log.record({
      userId: 'user-1',
      role: 'PROVIDER',
      kind: 'model_call',
      outcome: 'ok',
      stopReason: 'max_tokens',
      blockTypes: ['thinking', 'text'],
      inputTokens: 10,
      outputTokens: 2048,
      durationMs: 1200,
    });

    expect(insert).toHaveBeenCalledWith({
      userId: 'user-1',
      role: 'PROVIDER',
      kind: 'model_call',
      outcome: 'ok',
      toolName: null,
      httpStatus: null,
      errorName: null,
      stopReason: 'max_tokens',
      blockTypes: 'thinking,text',
      toolCalls: null,
      inputTokens: 10,
      outputTokens: 2048,
      durationMs: 1200,
      requestId: null,
      conversationId: null,
      actionId: null,
    });
  });

  it('writes the request, conversation and action ids when it is given them', async () => {
    insert.mockResolvedValue(undefined);

    await log.record({
      userId: 'user-1',
      role: 'CLIENT',
      kind: 'confirm',
      outcome: 'booked',
      requestId: 'request-1',
      conversationId: 'conversation-1',
      actionId: 'action-1',
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'request-1', conversationId: 'conversation-1', actionId: 'action-1' }),
    );
  });

  it('never fails the caller: a write that fails is swallowed', async () => {
    insert.mockRejectedValue(new Error('connection lost, with some detail'));

    await expect(
      log.record({ userId: 'user-1', role: 'CLIENT', kind: 'request', outcome: 'ok' }),
    ).resolves.toBeUndefined();
  });
});
