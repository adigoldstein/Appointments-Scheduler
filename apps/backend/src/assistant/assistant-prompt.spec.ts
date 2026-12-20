import {
  APPOINTMENT_LABEL_RULE,
  CHANGE_RULE,
  FORMAT_RULE,
  MEETING_TYPE_LABEL_RULE,
  clientSystemPrompt,
  providerSystemPrompt,
} from './assistant-prompt';

describe('system prompts formatting rule', () => {
  it('gives both the Client and the Provider the same formatting rule', () => {
    expect(clientSystemPrompt('2026-12-03')).toContain(FORMAT_RULE);
    expect(providerSystemPrompt('2026-12-03')).toContain(FORMAT_RULE);
  });

  it('forbids showing appointment labels in replies, for the Client and the Provider', () => {
    expect(clientSystemPrompt('2026-12-03')).toContain(APPOINTMENT_LABEL_RULE);
    expect(providerSystemPrompt('2026-12-03')).toContain(APPOINTMENT_LABEL_RULE);
  });
});

describe('system prompts meeting type label rule', () => {
  it('forbids showing meeting type labels in replies, for the Client and the Provider', () => {
    expect(clientSystemPrompt('2026-12-03')).toContain(MEETING_TYPE_LABEL_RULE);
    expect(providerSystemPrompt('2026-12-03')).toContain(MEETING_TYPE_LABEL_RULE);
  });
});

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
