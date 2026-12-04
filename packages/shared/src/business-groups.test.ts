import { describe, expect, it } from 'vitest';
import { groupedIndustries, INDUSTRIES } from './business';

describe('industry groups', () => {
  it('holds every industry exactly once', () => {
    expect(groupedIndustries.map((i) => i.value).sort()).toEqual([...INDUSTRIES].sort());
  });
});
