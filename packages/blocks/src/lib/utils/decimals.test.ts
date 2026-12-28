import { describe, expect, it } from 'vitest';
import { decimalsOf } from './decimals';

describe('decimalsOf', () => {
  it.each([
    [0, 0],
    [5, 0],
    [-5, 0],
    [0.25, 2],
    [-0.25, 2],
    [1e-7, 7],
    [1.5e-7, 8],
    [1e21, 0],
    [1.5e21, 0],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0]
  ])('%s has %i', (number, places) => {
    expect(decimalsOf(number)).toBe(places);
  });
});
