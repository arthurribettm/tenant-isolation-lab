import { z } from 'zod';
import { expect, as, type APIRequestContext, type Tenant, type Role } from './fixtures.js';

// The expected response shapes are written here, independently from the server code.
// They are strict: an extra field (for example a leaked cost) fails the test.
const customer = z.strictObject({ id: z.string(), name: z.string(), phone: z.string() });
const bike = z.strictObject({ id: z.string(), customerId: z.string(), model: z.string(), color: z.string() });
const workOrder = z.strictObject({
  id: z.string(),
  bikeId: z.string(),
  description: z.string(),
  status: z.enum(['open', 'in_progress', 'done']),
  priceCents: z.number().int(),
});
const workOrderWithCost = workOrder.extend({ internalCostCents: z.number().int() });

export type ResourcePath = 'customers' | 'bikes' | 'work-orders';

export function schemaFor(resource: ResourcePath, role: Role) {
  if (resource === 'customers') return customer;
  if (resource === 'bikes') return bike;
  return role === 'owner' ? workOrderWithCost : workOrder;
}

export const seededId = (resource: ResourcePath, tenant: Tenant) =>
  ({ customers: `cus_${tenant}_1`, bikes: `bike_${tenant}_1`, 'work-orders': `wo_${tenant}_1` })[resource];

export function newBody(resource: ResourcePath, tenant: Tenant): Record<string, unknown> {
  if (resource === 'customers') return { name: 'New Customer', phone: '000-0100' };
  if (resource === 'bikes') return { customerId: seededId('customers', tenant), model: 'Road 1', color: 'red' };
  return { bikeId: seededId('bikes', tenant), description: 'Tune gears', priceCents: 4000 };
}

export const patchBody: Record<ResourcePath, Record<string, unknown>> = {
  customers: { phone: '000-0200' },
  bikes: { color: 'blue' },
  'work-orders': { status: 'in_progress' },
};

/** Creates a fresh record as the owner, so update and delete tests never share data. */
export async function createRecord(request: APIRequestContext, resource: ResourcePath, tenant: Tenant) {
  const response = await request.post(`/${resource}`, { ...as(tenant, 'owner'), data: newBody(resource, tenant) });
  expect(response.status()).toBe(201);
  return z.looseObject({ id: z.string() }).parse(await response.json());
}
