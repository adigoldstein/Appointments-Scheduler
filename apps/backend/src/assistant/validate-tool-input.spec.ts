import type { JsonSchema } from './assistant.types';
import { validateToolInput } from './validate-tool-input';

const schema: JsonSchema = {
  type: 'object',
  properties: {
    from: { type: 'string', pattern: /^\d{4}-\d{2}-\d{2}$/.source },
    scope: { type: 'string', enum: ['upcoming', 'past'] },
  },
  required: ['from'],
  additionalProperties: false,
};

describe('validateToolInput', () => {
  it('accepts a matching input', () => {
    expect(validateToolInput(schema, { from: '2026-12-02', scope: 'past' })).toBeNull();
  });

  it.each([
    ['a missing required field', {}],
    ['an unknown field (such as a user id)', { from: '2026-12-02', userId: 'x' }],
    ['a wrong type', { from: 5 }],
    ['a bad pattern', { from: '02/12/2026' }],
    ['a value outside the enum', { from: '2026-12-02', scope: 'all' }],
    ['a non-object', 'text'],
    ['an array', []],
  ])('refuses %s', (_name, input) => {
    expect(validateToolInput(schema, input)).not.toBeNull();
  });
});
