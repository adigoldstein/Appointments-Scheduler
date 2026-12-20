import { Role } from '@app/shared/types';
import { buildTrace, mapStrings, promptHashFor, RunTrace } from './assistant-trace-build';
import { LabelMapper } from './label-mapper';

describe('assistant trace', () => {
  const header = {
    requestId: 'request-1',
    conversationId: null,
    userId: 'provider-1',
    role: Role.PROVIDER,
    outcome: 'ok',
    inputTokens: 10,
    outputTokens: 5,
    durationMs: 100,
  };

  function runWithClient(): RunTrace {
    const labels = new LabelMapper();
    labels.clientLabel('client-id-1', 'יוני כהן');
    labels.labelFor('meetingType', 'type-id-1');

    return {
      labels,
      reply: 'קבעתי ללקוח 1',
      rounds: [
        {
          stopReason: 'tool_use',
          blockTypes: ['tool_use'],
          text: 'בודק את לקוח 1',
          toolCalls: [
            {
              name: 'propose_booking',
              input: { client: 'לקוח 1', meetingType: 'סוג פגישה 1' },
              result: '{"client":"לקוח 1"}',
              outcome: 'ok',
              durationMs: 5,
            },
          ],
          inputTokens: 10,
          outputTokens: 5,
          durationMs: 50,
        },
      ],
    };
  }

  it('turns client labels into the real names in the rounds and keeps what each label stood for', () => {
    const trace = buildTrace(header, [{ role: 'user', text: 'קבע ליוני כהן' }], runWithClient());

    expect(trace.rounds[0].text).toBe('בודק את יוני כהן');
    expect(trace.rounds[0].toolCalls[0].input).toEqual({ client: 'יוני כהן', meetingType: 'סוג פגישה 1' });
    expect(trace.rounds[0].toolCalls[0].result).toBe('{"client":"יוני כהן"}');
    expect(trace.messages).toEqual([{ role: 'user', text: 'קבע ליוני כהן' }]);
    expect(trace.labels).toEqual({
      'לקוח 1': { kind: 'client', id: 'client-id-1', name: 'יוני כהן' },
      'סוג פגישה 1': { kind: 'meetingType', id: 'type-id-1' },
    });
  });

  it('writes an empty label map and the rounds as they are when the request failed before it made any labels', () => {
    const trace = buildTrace(header, [{ role: 'user', text: 'שלום' }], { labels: null, reply: null, rounds: [] });

    expect(trace.labels).toEqual({});
    expect(trace.rounds).toEqual([]);
    expect(trace.reply).toBeNull();
  });

  it('hashes each role\'s prompt, and the two roles differ', () => {
    expect(promptHashFor(Role.PROVIDER)).toMatch(/^[0-9a-f]{64}$/);
    expect(promptHashFor(Role.PROVIDER)).toBe(promptHashFor(Role.PROVIDER));
    expect(promptHashFor(Role.PROVIDER)).not.toBe(promptHashFor(Role.CLIENT));
  });

  it('changes only strings, at any depth', () => {
    const changed = mapStrings({ a: 'x', b: [1, 'y', { c: 'z' }], d: null, e: true }, (text) => text.toUpperCase());

    expect(changed).toEqual({ a: 'X', b: [1, 'Y', { c: 'Z' }], d: null, e: true });
  });
});
