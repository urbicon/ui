// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom has no layout: the boxes get their sizes here and the observer is run
// by hand. That the hit then shows is asserted in e2e/table-column-width.spec.ts.

const WIDTH = 100;
const FONT = 10;

let revealHit: typeof import('./reveal-hit').revealHit;
let report: (boxes: HTMLElement[]) => void;
let detach: (() => void)[];

beforeEach(async () => {
  detach = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: (entries: { target: Element }[]) => void) {
        report = (boxes) => callback(boxes.map((target) => ({ target })));
      }
      observe() {}
      unobserve() {}
    }
  );
  // The module keeps one observer.
  vi.resetModules();
  ({ revealHit } = await import('./reveal-hit'));
});

afterEach(async () => {
  for (const off of detach) off();
  await Promise.resolve();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** A box with a hit that begins `before` px after the edge the text begins at. */
function cell(before: number, width: number, direction = 'ltr') {
  const box = document.createElement('span');
  box.style.cssText = `direction: ${direction}; font-size: ${FONT}px`;
  const mark = document.createElement('mark');
  box.append(mark);
  document.body.append(box);
  Object.defineProperty(box, 'clientWidth', { value: WIDTH });
  Object.defineProperty(box, 'scrollWidth', { value: 1000 });
  box.getBoundingClientRect = () => new DOMRect(0, 0, WIDTH, FONT);
  mark.getBoundingClientRect = () =>
    new DOMRect(
      (direction === 'rtl' ? WIDTH - before - width : before) - box.scrollLeft,
      0,
      width,
      FONT
    );
  const off = revealHit('kappa', 'kappa')?.(box);
  if (off) detach.push(off);
  return box;
}

const places = (box: HTMLElement) => [box.scrollLeft, box.style.textOverflow];

describe('revealHit', () => {
  it.each([
    ['ltr', 1],
    ['rtl', -1]
  ])('scrolls to a hit behind the ellipsis (%s)', (direction, sign) => {
    const box = cell(300, 40, direction);
    report([box]);
    expect(places(box)).toEqual([sign * 275, 'clip']);
    // The same place when it is asked again from there.
    report([box]);
    expect(places(box)).toEqual([sign * 275, 'clip']);
  });

  it.each(['ltr', 'rtl'])('leaves a hit alone that shows (%s)', (direction) => {
    const box = cell(20, 40, direction);
    report([box]);
    expect(places(box)).toEqual([0, '']);
  });

  it.each([
    ['ltr', 1],
    ['rtl', -1]
  ])('shows the beginning of a hit that is wider than the box (%s)', (direction, sign) => {
    const box = cell(300, 250, direction);
    report([box]);
    expect(places(box)).toEqual([sign * 300, 'clip']);
  });

  it.each([
    ['ltr', 1],
    ['rtl', -1]
  ])('uncovers the end of a hit that all but fills the box (%s)', (direction, sign) => {
    const box = cell(8, 90, direction);
    report([box]);
    expect(places(box)).toEqual([sign * 8, 'clip']);
  });

  it.each(['ltr', 'rtl'])('keeps the ellipsis of a wide hit the text begins with (%s)', (dir) => {
    const box = cell(0, 250, dir);
    report([box]);
    expect(places(box)).toEqual([0, '']);
  });

  it('goes back when the search is over, and not when it goes on', async () => {
    const [over, on] = [cell(300, 40), cell(300, 40)];
    report([over, on]);
    detach[0]();
    detach[1]();
    detach.push(revealHit('kappa', 'kap')?.(on) as () => void);
    await Promise.resolve();
    expect(places(over)).toEqual([0, '']);
    expect(places(on)).toEqual([275, 'clip']);
  });

  it('writes no style once it has begun to scroll', async () => {
    // Each style between two `scrollLeft` is one more layout of the whole table.
    const boxes = Array.from({ length: 3 }, () => cell(300, 40));
    const styles = () => boxes.map((box) => box.style.textOverflow).join();
    const seen: string[] = [];
    const scrollLeft = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
    for (const box of boxes) {
      Object.defineProperty(box, 'scrollLeft', {
        get: () => scrollLeft?.get?.call(box),
        set(value: number) {
          seen.push(styles());
          scrollLeft?.set?.call(box, value);
        }
      });
    }
    report(boxes);
    expect(seen).toEqual(Array(3).fill('clip,clip,clip'));

    seen.length = 0;
    for (const off of detach.splice(0)) off();
    await Promise.resolve();
    expect(seen).toEqual(Array(3).fill(',,'));
  });
});
