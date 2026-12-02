import { ASSISTANT_DAILY_LIMIT, AssistantLimitService } from './assistant-limit.service';

describe('AssistantLimitService', () => {
  const noon = new Date('2026-12-02T10:00:00Z');

  it('allows 20 requests a day and refuses the 21st', () => {
    const limit = new AssistantLimitService();

    for (let call = 1; call <= ASSISTANT_DAILY_LIMIT; call += 1) {
      expect(limit.tryConsume('u1', noon)).toBe(true);
    }

    expect(limit.tryConsume('u1', noon)).toBe(false);
    expect(limit.tryConsume('u2', noon)).toBe(true);
  });

  it('resets at the Israel-time day boundary, not at UTC midnight', () => {
    const limit = new AssistantLimitService();

    for (let call = 1; call <= ASSISTANT_DAILY_LIMIT; call += 1) {
      limit.tryConsume('u1', noon);
    }

    // 21:30 UTC on 2 Dec is 23:30 in Israel (winter): still the same day.
    expect(limit.tryConsume('u1', new Date('2026-12-02T21:30:00Z'))).toBe(false);
    // 22:30 UTC is 00:30 on 3 Dec in Israel: a new day.
    expect(limit.tryConsume('u1', new Date('2026-12-02T22:30:00Z'))).toBe(true);
  });
});
