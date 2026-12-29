// Role x route table. Every row below becomes three tests, one per role.
// This table is the specification; it is deliberately not imported from src/.
import { z } from 'zod';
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

      const send = {
        list: () => request.get(`/${resource}`, user),
        get: () => request.get(`/${resource}/${id}`, user),
        create: () => request.post(`/${resource}`, { ...user, data: newBody(resource, 'north') }),
        update: () => request.patch(`/${resource}/${id}`, { ...user, data: patchBody[resource] }),
        delete: () => request.delete(`/${resource}/${id}`, user),
      }[method];
      const response = await send();

      expect(response.status()).toBe(allowed ? successStatus[method] : 403);

      if (allowed && method !== 'delete') {
        const schema = schemaFor(resource, role);
        (method === 'list' ? z.array(schema).nonempty() : schema).parse(await response.json());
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

const routes: [string, 'get' | 'post' | 'patch' | 'delete'][] = (['customers', 'bikes', 'work-orders'] as const).flatMap(
  (r) => [
    [`/${r}`, 'get'],
    [`/${r}/any`, 'get'],
    [`/${r}`, 'post'],
    [`/${r}/any`, 'patch'],
    [`/${r}/any`, 'delete'],
  ],
);

test('every route rejects a missing or unknown token', async ({ request }) => {
  for (const [path, method] of routes) {
    const attempts: Record<string, string>[] = [{}, { authorization: 'Bearer not-a-token' }];
    for (const headers of attempts) {
      const response = await request[method](path, { headers });
      expect(response.status(), `${method} ${path}`).toBe(401);
    }
  }
});
