// Cross-tenant access. All requests use an owner, the most powerful role, so that a
// refusal can only come from tenant isolation and not from a role check.
import { z } from 'zod';
import { test, expect, as } from './support/fixtures.js';
import { createRecord, newBody, patchBody, schemaFor, seededId, type ResourcePath } from './support/data.js';

const resources: ResourcePath[] = ['customers', 'bikes', 'work-orders'];
for (const [tenant, otherTenant] of [['north', 'south'], ['south', 'north']] as const) {
  const owner = as(tenant, 'owner');
  const otherOwner = as(otherTenant, 'owner');

  test.describe(`tenant isolation: ${tenant} -> ${otherTenant}`, { tag: '@tenant' }, () => {
    for (const resource of resources) {
      const theirs = `/${resource}/${seededId(resource, otherTenant)}`;

      test(`list ${resource} returns no rows of the other tenant`, async ({ request }) => {
        const response = await request.get(`/${resource}`, owner);
        expect(response.status()).toBe(200);
        const ids = z.array(schemaFor(resource, 'owner')).parse(await response.json()).map((row) => row.id);
        expect(ids).toContain(seededId(resource, tenant));
        expect(ids).not.toContain(seededId(resource, otherTenant));
      });

      test(`get ${resource} of the other tenant by id is 404`, async ({ request }) => {
        expect((await request.get(theirs, owner)).status()).toBe(404);
      });

      test(`update ${resource} of the other tenant is 404 and changes nothing`, async ({ request }) => {
        const before = await request.get(theirs, otherOwner);
        expect(before.status()).toBe(200);
        const response = await request.patch(theirs, { ...owner, data: patchBody[resource] });
        expect(response.status()).toBe(404);
        const after = await request.get(theirs, otherOwner);
        expect(after.status()).toBe(200);
        expect(await after.json()).toEqual(await before.json());
      });

      test(`delete ${resource} of the other tenant is 404 and keeps the row`, async ({ request }) => {
        // A record with no children, so only isolation can stop the delete.
        const { id } = await createRecord(request, resource, otherTenant);
        expect((await request.delete(`/${resource}/${id}`, owner)).status()).toBe(404);
        expect((await request.get(`/${resource}/${id}`, otherOwner)).status()).toBe(200);
      });

      test(`create ${resource} cannot choose the tenant in the body`, async ({ request }) => {
        const data = { ...newBody(resource, tenant), tenantId: otherTenant };
        expect((await request.post(`/${resource}`, { ...owner, data })).status()).toBe(400);
      });
    }

    test('a bike cannot point to a customer of the other tenant', async ({ request }) => {
      const data = { ...newBody('bikes', tenant), customerId: seededId('customers', otherTenant) };
      expect((await request.post('/bikes', { ...owner, data })).status()).toBe(409);
    });

    test('a work order cannot be moved to a bike of the other tenant', async ({ request }) => {
      const data = { bikeId: seededId('bikes', otherTenant) };
      const response = await request.patch(`/work-orders/${seededId('work-orders', tenant)}`, { ...owner, data });
      expect(response.status()).toBe(409);
    });
  });
}
