import type { JsonSchema } from './assistant.types';

/**
 * Checks a model's tool input against the tool's own JSON schema (the subset in `JsonSchema`):
 * object with known properties only, required ones present, types, enums and patterns.
 * Returns an English message for the model, or null when the input is fine.
 */
export function validateToolInput(schema: JsonSchema, input: unknown, path = 'input'): string | null {
  switch (schema.type) {
    case 'object': {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        return `${path} must be an object`;
      }

      const record = input as Record<string, unknown>;
      const properties = schema.properties ?? {};

      for (const key of Object.keys(record)) {
        if (!(key in properties) && schema.additionalProperties !== true) {
          return `${path}.${key} is not allowed`;
        }
      }

      for (const key of schema.required ?? []) {
        if (record[key] === undefined) {
          return `${path}.${key} is required`;
        }
      }

      for (const [key, child] of Object.entries(properties)) {
        if (record[key] !== undefined) {
          const problem = validateToolInput(child, record[key], `${path}.${key}`);

          if (problem) {
            return problem;
          }
        }
      }

      return null;
    }
    case 'string': {
      if (typeof input !== 'string') {
        return `${path} must be a string`;
      }

      if (schema.enum && !schema.enum.includes(input)) {
        return `${path} must be one of: ${schema.enum.join(', ')}`;
      }

      if (schema.pattern && !new RegExp(schema.pattern).test(input)) {
        return `${path} does not match the required format`;
      }

      return null;
    }
    case 'integer':
      return Number.isInteger(input) ? null : `${path} must be an integer`;
    case 'number':
      return typeof input === 'number' && Number.isFinite(input) ? null : `${path} must be a number`;
    case 'boolean':
      return typeof input === 'boolean' ? null : `${path} must be a boolean`;
  }
}
