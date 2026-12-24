import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  workers: 1,
  outputDir: process.env.BUGBENCH_CURRICULUM === '1' ? 'test-results/curriculum'
    : process.env.BUGBENCH_PERSONAL_TESTS === '1' ? 'test-results/personal-tests'
    : process.env.BUGBENCH_EXPLORER === '1' ? 'test-results/explorer'
    : process.env.BUGBENCH_LEARNING_STAGE
    ? `test-results/learning-${process.env.BUGBENCH_LEARNING_STAGE}`
    : process.env.BUGBENCH_BROWSER_LIVE === '1' ? 'test-results/debugging' : 'test-results/navigation',
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5193',
    browserName: 'chromium',
    channel: process.env.BUGBENCH_BROWSER_CHANNEL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'laptop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'compact', use: { viewport: { width: 1024, height: 768 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [
    {
      command: '../.venv/bin/python tests/serve-django.py',
      url: 'http://127.0.0.1:8093/api/challenges/',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 40_000 },
    },
    {
      command: 'npm run dev -- --port 5193 --strictPort',
      url: 'http://127.0.0.1:5193/',
      env: { BUGBENCH_API_TARGET: 'http://127.0.0.1:8093' },
    },
  ],
})
