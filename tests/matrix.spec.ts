// Role x route table. Every row below becomes three tests, one per role.
// This table is the specification; it is deliberately not imported from src/.
import { z } from 'zod';
import { buildApp } from '../src/app.js';
import { test, expect, as, type Role } from './support/fixtures.js';
import { createRecord, newBody, patchBody, schemaFor, seededId, type ResourcePath } from './support/data.js';

type Method = 'list' | 'get' | 'create' | 'update' | 'delete';

const Y = true;
const N = false;

// resource       method      owner mechanic reception
const matrix: [ResourcePath, Method, boolean, boolean, boolean][] = [
  ['customers',   'list',     Y,    Y,       Y],
  ['customers',   'get',      Y,    Y,       Y],
  ['customers',   'create',   Y,    N,       Y],
  ['customers',   'update',   Y,    N,       Y],
  ['customers',   'delete',   Y,    N,       N],
  ['bikes',       'list',     Y,    Y,       Y],
  ['bikes',       'get',      Y,    Y,       Y],
  ['bikes',       'create',   Y,    N,       Y],
  ['bikes',       'update',   Y,    Y,       Y],
  ['bikes',       'delete',   Y,    N,       N],
  ['work-orders', 'list',     Y,    Y,       Y],
  ['work-orders', 'get',      Y,    Y,       Y],
  ['work-orders', 'create',   Y,    N,       Y],
  ['work-orders', 'update',   Y,    Y,       N],
  ['work-orders', 'delete',   Y,    N,       N],
];

const routeByMethod = {
  list: { verbs: ['GET', 'HEAD'], suffix: '' },
  get: { verbs: ['GET', 'HEAD'], suffix: '/:id' },
  create: { verbs: ['POST'], suffix: '' },
  update: { verbs: ['PATCH'], suffix: '/:id' },
  delete: { verbs: ['DELETE'], suffix: '/:id' },
} as const satisfies Record<Method, { verbs: readonly string[]; suffix: string }>;

const matrixRoutes = matrix.flatMap(([resource, method]) => {
  const { verbs, suffix } = routeByMethod[method];
  return verbs.map((verb) => ({ verb, path: `/${resource}${suffix}` }));
});

const successStatus: Record<Method, number> = { list: 200, get: 200, create: 201, update: 200, delete: 204 };

for (const [resource, method, owner, mechanic, reception] of matrix) {
  const allowedByRole: Record<Role, boolean> = { owner, mechanic, reception };

  for (const role of Object.keys(allowedByRole) as Role[]) {
    const allowed = allowedByRole[role];
    const tags = ['@matrix', ...(method === 'delete' ? ['@delete'] : []), ...(resource === 'work-orders' ? ['@work-orders'] : [])];

    test(`${role} ${allowed ? 'can' : 'cannot'} ${method} ${resource}`, { tag: tags }, async ({ request }) => {
      const user = as('north', role);
      const needsOwnRecord = method === 'update' || method === 'delete';
      const id = needsOwnRecord ? (await createRecord(request, resource, 'north')).id : seededId(resource, 'north');

      const { verbs, suffix } = routeByMethod[method];
      const data = method === 'create'
        ? newBody(resource, 'north')
        : method === 'update' ? patchBody[resource] : undefined;
      const path = `/${resource}${suffix.replace(':id', id)}`;
      for (const verb of verbs) {
        const response = await request.fetch(path, { ...user, method: verb, data });
        expect(response.status(), `${verb} ${path}`).toBe(allowed ? successStatus[method] : 403);

        if (allowed && verb !== 'HEAD' && method !== 'delete') {
          const schema = schemaFor(resource, role);
          (method === 'list' ? z.array(schema).nonempty() : schema).parse(await response.json());
        }
      }
      if (!allowed && method === 'update') {
        // A 403 is not enough: check that nothing changed.
        const after = await (await request.get(`/${resource}/${id}`, as('north', 'owner'))).json();
        expect(after).not.toMatchObject(patchBody[resource]);
      }
      if (!allowed && method === 'delete') {
        expect((await request.get(`/${resource}/${id}`, as('north', 'owner'))).status()).toBe(200);
      }
    });
  }
}

test('every registered route appears in the permission matrix', async () => {
  const registered = new Set<string>();
  const app = await buildApp({ ...process.env, NODE_ENV: 'test' }, ({ method, url }) => {
    for (const verb of Array.isArray(method) ? method : [method]) {
      registered.add(`${verb} ${url}`);
    }
  });
  try {
    await app.ready();
  } finally {
    await app.close();
  }

  const covered = new Set(matrixRoutes.map(({ verb, path }) => `${verb} ${path}`));
  const missing = [...registered].filter((route) => !covered.has(route)).sort();
  const stale = [...covered].filter((route) => !registered.has(route)).sort();

  expect(missing, `Routes missing from the permission matrix: ${missing.join(', ')}`).toEqual([]);
  expect(stale, `Matrix routes that are no longer registered: ${stale.join(', ')}`).toEqual([]);
});

test('every route rejects a missing or unknown token', async ({ request }) => {
  for (const { verb, path } of matrixRoutes) {
    const url = path.replace(':id', 'any');
    const attempts: Record<string, string>[] = [{}, { authorization: 'Bearer not-a-token' }];
    for (const headers of attempts) {
      const response = await request.fetch(url, { method: verb, headers });
      expect(response.status(), `${verb} ${url}`).toBe(401);
    }
  }
});
