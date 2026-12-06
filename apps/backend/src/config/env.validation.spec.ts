import {
  ASSISTANT_DAILY_LIMIT_RANGE,
  DEFAULT_ASSISTANT_DAILY_LIMIT,
  DEFAULT_ASSISTANT_MAX_OUTPUT_TOKENS,
  DEFAULT_ASSISTANT_MAX_TOOL_CALLS,
  DEFAULT_ASSISTANT_MODEL_RETRIES,
  DEFAULT_ASSISTANT_MODEL_TIMEOUT_MS,
} from './assistant-limits.constants';
import { validateEnvironment } from './env.validation';

/** The variables the backend needs to boot, with no assistant settings (so the defaults apply). */
const REQUIRED = {
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_USERNAME: 'postgres',
  DB_PASSWORD: 'secret',
  DB_DATABASE: 'appointments',
  JWT_ACCESS_SECRET: 'access',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_SECRET: 'refresh',
  JWT_REFRESH_EXPIRES_IN: '7d',
  ANTHROPIC_API_KEY: 'key',
};

describe('validateEnvironment: assistant limits', () => {
  it('uses the production defaults when the assistant settings are not set', () => {
    const env = validateEnvironment({ ...REQUIRED });

    expect(env.ASSISTANT_DAILY_LIMIT).toBe(DEFAULT_ASSISTANT_DAILY_LIMIT);
    expect(env.ASSISTANT_MAX_TOOL_CALLS).toBe(DEFAULT_ASSISTANT_MAX_TOOL_CALLS);
    expect(env.ASSISTANT_MAX_OUTPUT_TOKENS).toBe(DEFAULT_ASSISTANT_MAX_OUTPUT_TOKENS);
    expect(env.ASSISTANT_MODEL_TIMEOUT_MS).toBe(DEFAULT_ASSISTANT_MODEL_TIMEOUT_MS);
    expect(env.ASSISTANT_MODEL_RETRIES).toBe(DEFAULT_ASSISTANT_MODEL_RETRIES);
  });

  it('reads the numbers from the environment as numbers (they arrive as strings)', () => {
    const env = validateEnvironment({
      ...REQUIRED,
      ASSISTANT_DAILY_LIMIT: '200',
      ASSISTANT_MODEL_RETRIES: '0',
    });

    expect(env.ASSISTANT_DAILY_LIMIT).toBe(200);
    expect(env.ASSISTANT_MODEL_RETRIES).toBe(0);
  });

  it('refuses a value outside its range at boot, not at the first request', () => {
    expect(() => validateEnvironment({ ...REQUIRED, ASSISTANT_DAILY_LIMIT: '0' })).toThrow(
      `ASSISTANT_DAILY_LIMIT must be a whole number from ${ASSISTANT_DAILY_LIMIT_RANGE.min} to ${ASSISTANT_DAILY_LIMIT_RANGE.max}`,
    );
    expect(() => validateEnvironment({ ...REQUIRED, ASSISTANT_DAILY_LIMIT: '1001' })).toThrow('ASSISTANT_DAILY_LIMIT');
    expect(() => validateEnvironment({ ...REQUIRED, ASSISTANT_MAX_TOOL_CALLS: '21' })).toThrow('ASSISTANT_MAX_TOOL_CALLS');
    expect(() => validateEnvironment({ ...REQUIRED, ASSISTANT_MAX_OUTPUT_TOKENS: '2.5' })).toThrow('ASSISTANT_MAX_OUTPUT_TOKENS');
    expect(() => validateEnvironment({ ...REQUIRED, ASSISTANT_MODEL_TIMEOUT_MS: 'soon' })).toThrow('ASSISTANT_MODEL_TIMEOUT_MS');
    expect(() => validateEnvironment({ ...REQUIRED, ASSISTANT_MODEL_RETRIES: '4' })).toThrow('ASSISTANT_MODEL_RETRIES');
  });
});
