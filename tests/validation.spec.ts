import { test, expect, as, type APIRequestContext } from './support/fixtures.js';
import { newBody, seededId } from './support/data.js';

const owner = as('north', 'owner');
const customer = `/customers/${seededId('customers', 'north')}`;
const bike = `/bikes/${seededId('bikes', 'north')}`;

async function read(request: APIRequestContext, path: string) {
  const response = await request.get(path, owner);
  expect(response.status(), `GET ${path}`).toBe(200);
  return response.json();
}

test.describe('validation', { tag: '@validation' }, () => {
  test('rejects malformed JSON with 400 and creates no customer', async ({ request }) => {
    const before = await read(request, '/customers');
    const response = await request.post('/customers', {
      headers: { ...owner.headers, 'content-type': 'application/json' },
      data: Buffer.from('{"name":"New Customer","phone":"000-0100",'),
    });
    expect(response.status()).toBe(400);
    expect(await read(request, '/customers')).toEqual(before);
  });

  test('rejects an empty PATCH with 400 and leaves the customer unchanged', async ({ request }) => {
    const before = await read(request, customer);
    const response = await request.patch(customer, { ...owner, data: {} });
    expect(response.status()).toBe(400);
    expect(await read(request, customer)).toEqual(before);
  });

  for (const { name, fields } of [
    { name: 'a negative price', fields: { priceCents: -1 } },
    { name: 'an unknown status', fields: { status: 'unknown' } },
  ]) {
    test(`rejects ${name} with 400 and creates no work order`, async ({ request }) => {
      const before = await read(request, '/work-orders');
      const response = await request.post('/work-orders', { ...owner, data: { ...newBody('work-orders', 'north'), ...fields } });
      expect(response.status()).toBe(400);
      expect(await read(request, '/work-orders')).toEqual(before);
    });
  }

  test('rejects deleting a customer with a bike with 409 and keeps both records', async ({ request }) => {
    const beforeCustomer = await read(request, customer);
    const beforeBike = await read(request, bike);
    expect(beforeBike.customerId).toBe(beforeCustomer.id);

    const response = await request.delete(customer, owner);
    expect(response.status()).toBe(409);
    expect(await read(request, customer)).toEqual(beforeCustomer);
    expect(await read(request, bike)).toEqual(beforeBike);
  });
});
