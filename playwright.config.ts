import { defineConfig } from '@playwright/test';

const externalBase = process.env.QA_BASE;
const baseURL = externalBase || 'http://127.0.0.1:8790';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 70_000,
  expect: { timeout: 12_000 },
  reporter: [['list']],
  use: {
    baseURL,
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: externalBase
    ? undefined
    : [
        {
          command: 'node scripts/mock-ai.mjs 8791',
          url: 'http://127.0.0.1:8791/',
          reuseExistingServer: true,
          timeout: 30_000,
        },
        {
          command: 'node server/index.mjs',
          url: `${baseURL}/api/health`,
          reuseExistingServer: true,
          timeout: 30_000,
          env: {
            PORT: '8790',
            HOST: '127.0.0.1',
            ALLOW_CUSTOM_AI_HOSTS: '1',
          },
        },
      ],
});
