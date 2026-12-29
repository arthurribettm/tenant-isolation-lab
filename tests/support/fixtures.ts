import { test as base, expect, type APIRequestContext } from '@playwright/test';
import { buildApp } from '../../src/app.js';

export type Tenant = 'north' | 'south';
export type Role = 'owner' | 'mechanic' | 'reception';

/** Request options that authenticate as one of the fictional demo users. */
export const as = (tenant: Tenant, role: Role) => ({
  headers: { authorization: `Bearer demo-${tenant}-${role}` },
});

// Each Playwright worker starts its own app and in-memory database on a free port.
export const test = base.extend<object, { appUrl: string }>({
  appUrl: [
    async ({}, use) => {
      const app = await buildApp({ ...process.env, NODE_ENV: 'test' });
      const url = await app.listen({ host: '127.0.0.1', port: 0 });
      await use(url);
      await app.close();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ appUrl }, use) => use(appUrl),
});

export { expect, type APIRequestContext };
