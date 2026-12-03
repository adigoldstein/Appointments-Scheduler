import { CHANGE_RULE, clientSystemPrompt } from './assistant-prompt';

describe('clientSystemPrompt change rule', () => {
  const prompt = clientSystemPrompt('2026-12-03');

  it('includes the change rule in the system prompt', () => {
    expect(prompt).toContain(CHANGE_RULE);
  });

  it('tells the assistant that a move is a booking plus a cancel', () => {
    expect(CHANGE_RULE).toContain('propose_booking');
    expect(CHANGE_RULE).toContain('propose_cancel');
  });

  it('forbids claiming that a meeting cannot be changed', () => {
    expect(CHANGE_RULE).toContain('אסור לומר שאין אפשרות לשנות תור');
  });
});
