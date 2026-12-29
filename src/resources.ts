import { z } from 'zod';
import type { ResourceName } from './permissions.js';

const text = z.string().min(1).max(200);
const cents = z.number().int().min(0).max(100_000_000);

export interface Resource {
  name: ResourceName;
  table: 'customers' | 'bikes' | 'work_orders';
  /** API field name -> column name. Only these names ever reach SQL text. */
  columns: Record<string, string>;
  /** Fields that only roles with finance access can read or write. */
  financeFields: string[];
  // Strict schemas: unknown keys such as "tenantId" or "id" are rejected with 400.
  create: z.ZodType<Record<string, unknown>>;
  update: z.ZodType<Record<string, unknown>>;
}

const customer = z.strictObject({ name: text, phone: text });
const bike = z.strictObject({ customerId: text, model: text, color: text });
const workOrder = z.strictObject({
  bikeId: text,
  description: text,
  status: z.enum(['open', 'in_progress', 'done']).optional(),
  priceCents: cents,
  internalCostCents: cents.optional(),
});

export const resources: Resource[] = [
  {
    name: 'customers',
    table: 'customers',
    columns: { name: 'name', phone: 'phone' },
    financeFields: [],
    create: customer,
    update: customer.partial(),
  },
  {
    name: 'bikes',
    table: 'bikes',
    columns: { customerId: 'customer_id', model: 'model', color: 'color' },
    financeFields: [],
    create: bike,
    update: bike.partial(),
  },
  {
    name: 'work-orders',
    table: 'work_orders',
    columns: {
      bikeId: 'bike_id',
      description: 'description',
      status: 'status',
      priceCents: 'price_cents',
      internalCostCents: 'internal_cost_cents',
    },
    financeFields: ['internalCostCents'],
    create: workOrder,
    update: workOrder.partial(),
  },
];
