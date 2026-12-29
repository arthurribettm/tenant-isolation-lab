import { test, expect } from '@playwright/test';
import { plantedDefect } from '../src/defects.js';

test('planted defects are refused outside NODE_ENV=test', () => {
  for (const NODE_ENV of ['production', 'development', undefined]) {
    expect(() => plantedDefect({ NODE_ENV, PLANTED_DEFECT: 'rls-bypass' })).toThrow(/only allowed/);
  }
  expect(() => plantedDefect({ NODE_ENV: 'test', PLANTED_DEFECT: 'typo' })).toThrow(/Unknown defect/);
  expect(plantedDefect({ NODE_ENV: 'production' })).toBeUndefined();
});
