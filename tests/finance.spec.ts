// internalCostCents is the shop's own cost. Only the owner may read or write it.
import { z } from 'zod';
import { test, expect, as } from './support/fixtures.js';
import { createRecord, newBody, schemaFor, seededId } from './support/data.js';

const path = `/work-orders/${seededId('work-orders', 'north')}`;

test.describe('financial field', { tag: '@finance' }, () => {
  test('owner reads the internal cost', async ({ request }) => {
    const response = await request.get(path, as('north', 'owner'));
    const body = schemaFor('work-orders', 'owner').parse(await response.json());
    expect(body).toHaveProperty('internalCostCents', 3500);
  });

  for (const role of ['mechanic', 'reception'] as const) {
    test(`${role} never receives the internal cost`, async ({ request }) => {
      const one = await (await request.get(path, as('north', role))).json();
      const all = z.array(z.looseObject({})).nonempty().parse(await (await request.get('/work-orders', as('north', role))).json());
      for (const body of [one, ...all]) expect(body).not.toHaveProperty('internalCostCents');
    });
  }

  test('reception does not get the cost back when creating', async ({ request }) => {
    const response = await request.post('/work-orders', { ...as('north', 'reception'), data: newBody('work-orders', 'north') });
    expect(response.status()).toBe(201);
    expect(await response.json()).not.toHaveProperty('internalCostCents');
  });

  test('reception cannot set the cost when creating', async ({ request }) => {
    const data = { ...newBody('work-orders', 'north'), internalCostCents: 1 };
    expect((await request.post('/work-orders', { ...as('north', 'reception'), data })).status()).toBe(403);
  });

  test('mechanic cannot change the cost', async ({ request }) => {
    const { id } = await createRecord(request, 'work-orders', 'north');
    const response = await request.patch(`/work-orders/${id}`, {
      ...as('north', 'mechanic'),
      data: { status: 'done', internalCostCents: 1 },
    });
    expect(response.status()).toBe(403);
    const after = await (await request.get(`/work-orders/${id}`, as('north', 'owner'))).json();
    expect(after).toMatchObject({ status: 'open', internalCostCents: 0 });
  });
});
