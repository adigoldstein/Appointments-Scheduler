export default {
  displayName: 'backend-e2e',
  preset: '../../jest.preset.js',
  // Fails loudly unless the test database is in use and its schema is current.
  globalSetup: '<rootDir>/src/support/global-setup.ts',
  setupFiles: ['<rootDir>/src/support/test-env.ts'],
  testEnvironment: 'node',
  // One test file at a time: they share one database.
  maxWorkers: 1,
  transform: {
    '^.+\\.[tj]s$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.spec.json',
      },
    ],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/backend-e2e',
};
