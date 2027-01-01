// Planted defects: deliberate bugs used to prove that the test suite can fail.
// They only work when NODE_ENV=test. Anywhere else the app refuses to start.

export const DEFECTS = ['rls-bypass', 'finance-leak', 'reception-delete', 'empty-patch-status'] as const;
export type Defect = (typeof DEFECTS)[number];

export function plantedDefect(env: NodeJS.ProcessEnv = process.env): Defect | undefined {
  const name = env.PLANTED_DEFECT;
  if (!name) return undefined;
  if (env.NODE_ENV !== 'test') {
    throw new Error('PLANTED_DEFECT is only allowed when NODE_ENV=test');
  }
  const defect = DEFECTS.find((d) => d === name);
  if (!defect) throw new Error(`Unknown defect "${name}". Known: ${DEFECTS.join(', ')}`);
  return defect;
}
