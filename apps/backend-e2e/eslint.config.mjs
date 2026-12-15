import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    // The e2e suite tests the backend in-process and needs its entities and helpers, so it imports
    // the backend's source directly. No other project may do that.
    rules: {
      '@nx/enforce-module-boundaries': 'off',
    },
  },
];
