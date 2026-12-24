import { describe, expect, it } from 'vitest';
import { inHoverPath } from './hover-path';

const rect = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom
});

// A 100 × 30 trigger, and a panel 8 px away on each side of it.
const trigger = rect(100, 100, 200, 130);
const SIDES = {
  above: { panel: rect(130, 60, 170, 92), on: [150, 75], gap: [150, 96], beyond: [150, 50] },
  below: { panel: rect(130, 138, 170, 170), on: [150, 150], gap: [150, 134], beyond: [150, 180] },
  left: { panel: rect(20, 105, 92, 125), on: [50, 115], gap: [96, 115], beyond: [10, 115] },
  right: { panel: rect(208, 105, 280, 125), on: [250, 115], gap: [204, 115], beyond: [290, 115] }
} as const;

describe('inHoverPath', () => {
  it.each(Object.entries(SIDES))('covers the panel and the gap (%s)', (_, side) => {
    const at = ([x, y]: readonly [number, number]) => inHoverPath(x, y, side.panel, trigger);
    expect(at(side.on)).toBe(true);
    expect(at(side.gap)).toBe(true);
    expect(at(side.beyond)).toBe(false);
    // The trigger has events of its own. A pointer over its box that has left it
    // is over something that covers it.
    expect(at([150, 115])).toBe(false);
  });

  it('contains nothing without a layout', () => {
    const none = rect(0, 0, 0, 0);
    expect(inHoverPath(0, 0, none, none)).toBe(false);
  });

  it('spans the wider of the two in the gap, not beside the panel', () => {
    const { panel } = SIDES.above;
    expect(inHoverPath(102, 96, panel, trigger)).toBe(true);
    expect(inHoverPath(102, 75, panel, trigger)).toBe(false);
    expect(inHoverPath(90, 96, panel, trigger)).toBe(false);
  });
});
