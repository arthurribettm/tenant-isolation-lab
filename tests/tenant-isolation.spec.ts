// Cross-tenant access. All requests use an owner, the most powerful role, so that a
// refusal can only come from tenant isolation and not from a role check.
import { z } from 'zod';
import { test, expect, as } from './support/fixtures.js';
import { newBody, patchBody, schemaFor, seededId, type ResourcePath } from './support/data.js';

const resources: ResourcePath[] = ['customers', 'bikes', 'work-orders'];
const north = as('north', 'owner');
const south = as('south', 'owner');

test.describe('tenant isolation', { tag: '@tenant' }, () => {
  for (const resource of resources) {
    const theirs = `/${resource}/${seededId(resource, 'south')}`;

    test(`list ${resource} returns no rows of the other tenant`, async ({ request }) => {
      const response = await request.get(`/${resource}`, north);
      expect(response.status()).toBe(200);
      const ids = z.array(schemaFor(resource, 'owner')).parse(await response.json()).map((row) => row.id);
      expect(ids).toContain(seededId(resource, 'north'));
      expect(ids).not.toContain(seededId(resource, 'south'));
    });

    test(`get ${resource} of the other tenant by id is 404`, async ({ request }) => {
      expect((await request.get(theirs, north)).status()).toBe(404);
    });

    test(`update ${resource} of the other tenant is 404 and changes nothing`, async ({ request }) => {
      const before = await (await request.get(theirs, south)).json();
      const response = await request.patch(theirs, { ...north, data: patchBody[resource] });
      expect(response.status()).toBe(404);
      expect(await (await request.get(theirs, south)).json()).toEqual(before);
    });

    test(`delete ${resource} of the other tenant is 404 and keeps the row`, async ({ request }) => {
      // A record with no children, so only isolation can stop the delete.
      const created = await request.post(`/${resource}`, { ...south, data: newBody(resource, 'south') });
      const { id } = z.looseObject({ id: z.string() }).parse(await created.json());
      expect((await request.delete(`/${resource}/${id}`, north)).status()).toBe(404);
      expect((await request.get(`/${resource}/${id}`, south)).status()).toBe(200);
    });

    test(`create ${resource} cannot choose the tenant in the body`, async ({ request }) => {
      const data = { ...newBody(resource, 'north'), tenantId: 'south' };
      expect((await request.post(`/${resource}`, { ...north, data })).status()).toBe(400);
    });
  }

  test('a bike cannot point to a customer of the other tenant', async ({ request }) => {
    const data = { ...newBody('bikes', 'north'), customerId: seededId('customers', 'south') };
    expect((await request.post('/bikes', { ...north, data })).status()).toBe(409);
  });

  test('a work order cannot be moved to a bike of the other tenant', async ({ request }) => {
    const data = { bikeId: seededId('bikes', 'south') };
    const response = await request.patch(`/work-orders/${seededId('work-orders', 'north')}`, { ...north, data });
    expect(response.status()).toBe(409);
  });
});
