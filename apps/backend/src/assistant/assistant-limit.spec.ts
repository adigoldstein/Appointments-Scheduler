import type { ConfigService } from '@nestjs/config';
import { DEFAULT_ASSISTANT_DAILY_LIMIT } from '../config/assistant-limits.constants';
import type { EnvironmentVariables } from '../config/env.types';
import { AssistantLimitService } from './assistant-limit.service';

/** A limit service whose daily limit comes from the (fake) environment. */
function limitWith(dailyLimit: number): AssistantLimitService {
  const config = { getOrThrow: () => dailyLimit } as unknown as ConfigService<EnvironmentVariables, true>;
  return new AssistantLimitService(config);
}

describe('AssistantLimitService', () => {
  const noon = new Date('2026-12-02T10:00:00Z');

  it('allows the configured number of requests a day and refuses the next one', () => {
    const limit = limitWith(DEFAULT_ASSISTANT_DAILY_LIMIT);

    for (let call = 1; call <= DEFAULT_ASSISTANT_DAILY_LIMIT; call += 1) {
      expect(limit.tryConsume('u1', noon)).toBe(true);
    }

    expect(limit.tryConsume('u1', noon)).toBe(false);
    expect(limit.tryConsume('u2', noon)).toBe(true);
  });

  it('uses the limit from the environment, not a fixed number', () => {
    const limit = limitWith(3);

    expect([1, 2, 3].map(() => limit.tryConsume('u1', noon))).toEqual([true, true, true]);
    expect(limit.tryConsume('u1', noon)).toBe(false);
  });

  it('resets at the Israel-time day boundary, not at UTC midnight', () => {
    const limit = limitWith(DEFAULT_ASSISTANT_DAILY_LIMIT);

    for (let call = 1; call <= DEFAULT_ASSISTANT_DAILY_LIMIT; call += 1) {
      limit.tryConsume('u1', noon);
    }

    // 21:30 UTC on 2 Dec is 23:30 in Israel (winter): still the same day.
    expect(limit.tryConsume('u1', new Date('2026-12-02T21:30:00Z'))).toBe(false);
    // 22:30 UTC is 00:30 on 3 Dec in Israel: a new day.
    expect(limit.tryConsume('u1', new Date('2026-12-02T22:30:00Z'))).toBe(true);
  });
});
