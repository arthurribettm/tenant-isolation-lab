import { readFile, readdir } from 'node:fs/promises';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import type { Defect } from './defects.js';

const root = new URL('../', import.meta.url);

/** In-memory Postgres with all migrations (in file name order) and the seed applied. */
export async function createDatabase(): Promise<PGlite> {
  const db = new PGlite();
  const migrations = (await readdir(new URL('migrations/', root))).filter((f) => f.endsWith('.sql')).sort();
  for (const file of migrations) {
    await db.exec(await readFile(new URL(`migrations/${file}`, root), 'utf8'));
  }
  await db.exec(await readFile(new URL('seeds/seed.sql', root), 'utf8'));
  return db;
}

/**
 * The only way the app reads or writes business data.
 * Both settings are local to the transaction and disappear when it ends.
 */
export function withTenant<T>(
  db: PGlite,
  tenantId: string,
  defect: Defect | undefined,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('app.tenant_id', $1, true)`, [tenantId]);
    // Planted defect: forgetting to drop privileges leaves the superuser, which skips RLS.
    if (defect !== 'rls-bypass') await tx.exec('set local role app_user');
    return work(tx);
  }) as Promise<T>;
}
