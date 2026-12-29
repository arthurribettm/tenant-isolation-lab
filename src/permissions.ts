import type { Defect } from './defects.js';

export type Role = 'owner' | 'mechanic' | 'reception';
export type Action = 'read' | 'create' | 'update' | 'delete';
export type ResourceName = 'customers' | 'bikes' | 'work-orders';

const everyone: Role[] = ['owner', 'mechanic', 'reception'];

const rules: Record<ResourceName, Record<Action, Role[]>> = {
  customers: { read: everyone, create: ['owner', 'reception'], update: ['owner', 'reception'], delete: ['owner'] },
  bikes: { read: everyone, create: ['owner', 'reception'], update: everyone, delete: ['owner'] },
  'work-orders': { read: everyone, create: ['owner', 'reception'], update: ['owner', 'mechanic'], delete: ['owner'] },
};

export function can(role: Role, resource: ResourceName, action: Action, defect: Defect | undefined): boolean {
  // Planted defect: reception can delete, as if a role was added to the wrong list.
  if (defect === 'reception-delete' && role === 'reception' && action === 'delete') return true;
  return rules[resource][action].includes(role);
}

export function canSeeFinance(role: Role): boolean {
  return role === 'owner';
}
