import { defineConfig, devices } from '@playwright/test';
process.env.DENTAL_E2E_DATABASE ||= `data/e2e-${Date.now()}.sqlite`;
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    ...devices['Desktop Chrome'],
    permissions: ['microphone'],
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    },
  },
  webServer: {
    command: `"${process.execPath}" node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173`,
    url: 'http://127.0.0.1:4173/login',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
    env: {
      NODE_ENV: 'development',
      DATABASE_PATH: process.env.DENTAL_E2E_DATABASE,
      AUDIO_STORAGE_PATH: 'data/e2e-recordings',
    },
  },
  reporter: 'list',
});
