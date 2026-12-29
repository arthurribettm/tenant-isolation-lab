import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: 0, // a permission test that only passes on retry is not passing
  reporter: [['list'], ['html', { open: 'never' }]],
});
