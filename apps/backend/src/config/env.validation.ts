import type { StringValue } from 'ms';
import { ENV_KEYS } from './env.constants';
import type { EnvironmentVariables } from './env.types';
import {
  ASSISTANT_DAILY_LIMIT_RANGE,
  ASSISTANT_MAX_OUTPUT_TOKENS_RANGE,
  ASSISTANT_MAX_TOOL_CALLS_RANGE,
  ASSISTANT_MODEL_RETRIES_RANGE,
  ASSISTANT_MODEL_TIMEOUT_MS_RANGE,
  DEFAULT_ASSISTANT_DAILY_LIMIT,
  DEFAULT_ASSISTANT_MAX_OUTPUT_TOKENS,
  DEFAULT_ASSISTANT_MAX_TOOL_CALLS,
  DEFAULT_ASSISTANT_MODEL_RETRIES,
  DEFAULT_ASSISTANT_MODEL_TIMEOUT_MS,
} from './assistant-limits.constants';

function requiredString(
  config: Record<string, unknown>,
  key: keyof EnvironmentVariables,
): string {
  const value = config[key];

  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${key}`);
  }

  return value;
}

function numberFromEnv(
  config: Record<string, unknown>,
  key: keyof EnvironmentVariables,
  defaultValue?: number,
): number {
  const value = config[key];

  if (value === undefined || value === null || value === '') {
    if (defaultValue !== undefined) {
      return defaultValue;
    }

    throw new Error(`Missing required environment variable: ${key}`);
  }

  const numberValue = Number(value);

  if (!Number.isInteger(numberValue) || numberValue <= 0) {
    throw new Error(`Environment variable ${key} must be a positive integer`);
  }

  return numberValue;
}

function requiredDuration(
  config: Record<string, unknown>,
  key: keyof EnvironmentVariables,
): StringValue {
  const value = requiredString(config, key);

  if (!/^\d+(ms|s|m|h|d|w|y)$/.test(value)) {
    throw new Error(
      `Environment variable ${key} must use a duration like 15m, 7d, or 3600s`,
    );
  }

  return value as StringValue;
}

/** A whole number in [min, max] (0 is allowed when min is 0); the default when the variable is not set. */
function integerInRange(
  config: Record<string, unknown>,
  key: keyof EnvironmentVariables,
  defaultValue: number,
  range: { min: number; max: number },
): number {
  const value = config[key];

  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }

  const numberValue = Number(value);

  if (!Number.isInteger(numberValue) || numberValue < range.min || numberValue > range.max) {
    throw new Error(
      `Environment variable ${key} must be a whole number from ${range.min} to ${range.max}`,
    );
  }

  return numberValue;
}

export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  return {
    PORT:
      config[ENV_KEYS.PORT] === undefined
        ? undefined
        : numberFromEnv(config, ENV_KEYS.PORT),
    DB_HOST: requiredString(config, ENV_KEYS.DB_HOST),
    DB_PORT: numberFromEnv(config, ENV_KEYS.DB_PORT),
    DB_USERNAME: requiredString(config, ENV_KEYS.DB_USERNAME),
    DB_PASSWORD: requiredString(config, ENV_KEYS.DB_PASSWORD),
    DB_DATABASE: requiredString(config, ENV_KEYS.DB_DATABASE),
    JWT_ACCESS_SECRET: requiredString(config, ENV_KEYS.JWT_ACCESS_SECRET),
    JWT_ACCESS_EXPIRES_IN: requiredDuration(
      config,
      ENV_KEYS.JWT_ACCESS_EXPIRES_IN,
    ),
    JWT_REFRESH_SECRET: requiredString(config, ENV_KEYS.JWT_REFRESH_SECRET),
    JWT_REFRESH_EXPIRES_IN: requiredDuration(
      config,
      ENV_KEYS.JWT_REFRESH_EXPIRES_IN,
    ),
    BCRYPT_SALT_ROUNDS: numberFromEnv(config, ENV_KEYS.BCRYPT_SALT_ROUNDS, 12),
    ANTHROPIC_API_KEY: requiredString(config, ENV_KEYS.ANTHROPIC_API_KEY),
    ASSISTANT_DAILY_LIMIT: integerInRange(
      config,
      ENV_KEYS.ASSISTANT_DAILY_LIMIT,
      DEFAULT_ASSISTANT_DAILY_LIMIT,
      ASSISTANT_DAILY_LIMIT_RANGE,
    ),
    ASSISTANT_MAX_TOOL_CALLS: integerInRange(
      config,
      ENV_KEYS.ASSISTANT_MAX_TOOL_CALLS,
      DEFAULT_ASSISTANT_MAX_TOOL_CALLS,
      ASSISTANT_MAX_TOOL_CALLS_RANGE,
    ),
    ASSISTANT_MAX_OUTPUT_TOKENS: integerInRange(
      config,
      ENV_KEYS.ASSISTANT_MAX_OUTPUT_TOKENS,
      DEFAULT_ASSISTANT_MAX_OUTPUT_TOKENS,
      ASSISTANT_MAX_OUTPUT_TOKENS_RANGE,
    ),
    ASSISTANT_MODEL_TIMEOUT_MS: integerInRange(
      config,
      ENV_KEYS.ASSISTANT_MODEL_TIMEOUT_MS,
      DEFAULT_ASSISTANT_MODEL_TIMEOUT_MS,
      ASSISTANT_MODEL_TIMEOUT_MS_RANGE,
    ),
    ASSISTANT_MODEL_RETRIES: integerInRange(
      config,
      ENV_KEYS.ASSISTANT_MODEL_RETRIES,
      DEFAULT_ASSISTANT_MODEL_RETRIES,
      ASSISTANT_MODEL_RETRIES_RANGE,
    ),
  };
}
