// Checks at the database level, below the API: the policies are only real if the
// role that runs the queries cannot skip them.
import { test, expect } from '@playwright/test';
import { createDatabase, withTenant } from '../src/db.js';
import { plantedDefect } from '../src/defects.js';

const defect = plantedDefect({ ...process.env, NODE_ENV: 'test' });

test.describe('row level security', { tag: '@rls' }, () => {
  test('queries run as a role that cannot bypass RLS', async () => {
    const db = await createDatabase();
    const { rows } = await withTenant(db, 'north', defect, (tx) =>
      tx.query('select current_user as name, rolsuper, rolbypassrls from pg_roles where rolname = current_user'),
    );
    expect(rows).toEqual([{ name: 'app_user', rolsuper: false, rolbypassrls: false }]);
    await db.close();
  });

  test('a query without a tenant filter only sees its own rows', async () => {
    const db = await createDatabase();
    const { rows } = await withTenant(db, 'north', defect, (tx) => tx.query('select distinct tenant_id from customers'));
    expect(rows).toEqual([{ tenant_id: 'north' }]);
    await db.close();
  });

  test('no tenant set means no rows', async () => {
    const db = await createDatabase();
    const { rows } = await withTenant(db, '', defect, (tx) => tx.query('select id from customers'));
    expect(rows).toEqual([]);
    await db.close();
  });

  test('the database itself rejects writing a row for another tenant', async () => {
    const db = await createDatabase();
    await expect(
      withTenant(db, 'north', defect, (tx) =>
        tx.query(`insert into customers (tenant_id, name, phone) values ('south', 'x', 'y')`),
      ),
    ).rejects.toThrow(/row-level security/);
    await db.close();
  });
});
