module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.test.js'],
  setupFiles: ['<rootDir>/test/env.js'],
  collectCoverageFrom: ['src/**/*.js'],
  testTimeout: 30000,
  maxWorkers: 1,
};
