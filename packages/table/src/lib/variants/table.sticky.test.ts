import { describe, expect, it } from 'vitest';
import { resolveStickyMode } from '../core/sticky-context.svelte';
import { tableContainerVariants, tableHeaderVariants } from './table.variants';
import { groupHeaderVariants } from './table-features.variants';

describe('resolveStickyMode', () => {
  it('disables all layers by default', () => {
    expect(resolveStickyMode(false)).toEqual({ toolbar: false, header: false });
    expect(resolveStickyMode(undefined)).toEqual({ toolbar: false, header: false });
  });

  it('enables all layers for true / "both"', () => {
    expect(resolveStickyMode(true)).toEqual({ toolbar: true, header: true });
    expect(resolveStickyMode('both')).toEqual({ toolbar: true, header: true });
  });

  it('enables only the toolbar for "toolbar"', () => {
    expect(resolveStickyMode('toolbar')).toEqual({ toolbar: true, header: false });
  });

  it('enables the header layer — thead and group header — for "header"', () => {
    expect(resolveStickyMode('header')).toEqual({ toolbar: false, header: true });
  });

  it('contained (fit="viewport") forces header pinning and drops the toolbar', () => {
    expect(resolveStickyMode(false, true)).toEqual({
      toolbar: false,
      header: true
    });
  });

  it('contained supersedes the sticky prop entirely', () => {
    // even "toolbar"/"both" collapse to the box-relative header pin
    expect(resolveStickyMode('toolbar', true)).toEqual({
      toolbar: false,
      header: true
    });
    expect(resolveStickyMode('both', true)).toEqual({
      toolbar: false,
      header: true
    });
  });
});

describe('tableContainerVariants — sticky toolbar', () => {
  it('pins the toolbar to var(--blocks-table-sticky-top)', () => {
    const stuck = tableContainerVariants({ stickyToolbar: true }).toolbar();
    expect(stuck).toMatch(/\bsticky\b/);
    expect(stuck).toMatch(/top-\[var\(--blocks-table-sticky-top/);
    expect(stuck).toMatch(/z-30\b/);
  });

  it('reserves data-[stuck=true]:shadow-... for the IntersectionObserver feedback', () => {
    const stuck = tableContainerVariants({ stickyToolbar: true }).toolbar();
    expect(stuck).toMatch(/data-\[stuck=true\]:shadow-/);
  });
});

/**
 * The slots `contained: true` writes to, read off the live config. A rename or
 * a restructure of the variant throws here rather than silently yielding an
 * empty list that would make the prefix guard below vacuously green.
 */
function containedSlots(): (keyof ReturnType<typeof tableContainerVariants>)[] {
  const map = tableContainerVariants.config.variants?.contained?.true;
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    throw new Error('tableContainerVariants.config.variants.contained.true is not a slot map');
  }
  return Object.keys(map) as (keyof ReturnType<typeof tableContainerVariants>)[];
}

describe('tableContainerVariants — contained (fit="viewport")', () => {
  // `fit="viewport"` is the consumer asserting that this table owns the page
  // height, not a measurement the library makes — so every class below applies
  // at every width. Until #269 they were `md:`-prefixed, which withheld the
  // horizontal containment the prop exists for from the narrow viewports that
  // need it most. The assertions match on a class boundary rather than a bare
  // substring, because /shrink-0/ matches `md:shrink-0` too and would have
  // stayed green through the defect; the prefix guard further down is the
  // second half of that.
  it('caps the container to the viewport minus the measured top offset', () => {
    const container = tableContainerVariants({ contained: true }).container();
    expect(container).toMatch(/(?:^|\s)max-h-\[max\(calc\(100dvh-var\(--blocks-table-avail-top/);
  });

  // The least height counts from what the box needs around its rows. Unmeasured
  // it has to lose to the first half, or a shell that scrolls nowhere gets a box
  // that runs out of it.
  it('never caps the rows below a share of the viewport, once their surroundings are measured', () => {
    const container = tableContainerVariants({ contained: true }).container();
    expect(container).toContain('calc(var(--blocks-table-chrome-h,-100dvh)+max(10rem,40dvh))');
  });

  it('makes the scrollArea the flex scroll child (flex-auto + min-h-0 + overflow)', () => {
    const scrollArea = tableContainerVariants({ contained: true }).scrollArea();
    expect(scrollArea).toMatch(/(?:^|\s)flex-auto\b/);
    expect(scrollArea).toMatch(/(?:^|\s)min-h-0\b/);
    expect(scrollArea).toMatch(/(?:^|\s)overflow-auto\b/);
    // must NOT use basis-0 `flex-1`, which collapses the box for short tables
    // in an auto-height (max-height-capped) flex container
    expect(scrollArea).not.toMatch(/\bflex-1\b/);
  });

  it('keeps the toolbar fixed outside the scroll area (shrink-0)', () => {
    const toolbar = tableContainerVariants({ contained: true }).toolbar();
    expect(toolbar).toMatch(/(?:^|\s)shrink-0\b/);
  });

  // The live-update banner and the pager wrapper are the other two flex
  // siblings that must not shrink. They read this slot instead of writing
  // `shrink-0` into `Table.svelte` so the three wrappers cannot drift apart —
  // the scan argument that used to stand here is gone with the `@source '..'`
  // in `style/index.css`, which reaches markup and variants alike.
  it('hands the banner + pager wrappers the same shrink-0 through a slot', () => {
    const chrome = tableContainerVariants({ contained: true }).containedChrome();
    expect(chrome).toMatch(/(?:^|\s)shrink-0\b/);
    expect(tableContainerVariants({ contained: false }).containedChrome()).toBe('');
  });

  // The guard on the decision above: whatever `contained` adds must be
  // unconditional. A variant prefix (`md:`, `@3xl:`, `dark:`) reintroduces a
  // width/mode term into a path whose whole point is that it has none.
  //
  // The slot list is read out of the config, not written down beside it: a
  // hand-kept copy waves through a width term on any slot it does not name.
  // Measured with `contained.true.table = ['md:table-fixed']`, which the
  // four-name literal this replaced passed with every assertion green.
  it('adds only unconditional classes — no variant prefix on any contained slot', () => {
    const on = tableContainerVariants({ contained: true });
    const off = tableContainerVariants({ contained: false });
    const slots = containedSlots();

    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      const before = new Set(off[slot]().split(' '));
      const added = on[slot]()
        .split(' ')
        .filter((cls) => cls && !before.has(cls));

      expect(added.length).toBeGreaterThan(0);
      // `squeezed` is a state the box is measured in, not a width or a mode.
      const prefixed = added.filter((cls) => cls.includes(':'));
      expect(prefixed.filter((cls) => !cls.includes('squeezed'))).toEqual([]);
    }
  });

  it('uses dvh (not vh) so the mobile URL bar does not clip the box', () => {
    const container = tableContainerVariants({ contained: true }).container();
    expect(container).toMatch(/100dvh/);
    expect(container).not.toMatch(/100vh\b/);
  });

  it('adds nothing when contained=false — the default (non-contained) mode is unchanged', () => {
    const container = tableContainerVariants({ contained: false }).container();
    const scrollArea = tableContainerVariants({ contained: false }).scrollArea();
    expect(container).not.toMatch(/max-h-\[/);
    expect(scrollArea).not.toMatch(/flex-auto/);
    expect(scrollArea).not.toMatch(/overflow-auto/);
  });
});

describe('tableContainerVariants — the pinned summary foot', () => {
  it('pins the foot to the bottom edge of the box, on an opaque ground', () => {
    const pinned = tableContainerVariants({ pinnedSummary: true }).foot();
    expect(pinned).toMatch(/(?:^|\s)sticky\b/);
    expect(pinned).toMatch(/(?:^|\s)bottom-0\b/);
    // Above the rows that scroll under it, which is what the number is for. It
    // is the pinned thead's number too, and the two DO meet: in a scrollport
    // shorter than head plus foot they overlap, and with one z-index DOM order
    // decides — the foot, being second, paints over the head. A box that small
    // shows neither layer's content anyway, so one order is as good as another.
    expect(pinned).toMatch(/(?:^|\s)z-20\b/);
    expect(pinned).toMatch(/(?:^|\s)bg-surface-elevated\b/);
  });

  it('emits nothing where the table has no bottom edge of its own', () => {
    // The page-relative model, which is also the default: the foot rides in the
    // flow behind the last row and looks exactly as it did inside the `<tbody>`.
    expect(tableContainerVariants({ pinnedSummary: false }).foot()).toBe('');
    expect(tableContainerVariants({}).foot()).toBe('');
  });

  it('is its own axis — `contained` neither implies it nor is implied by it', () => {
    // Two boxes pin the foot and only one of them is `contained`; and
    // `contained` also carries the container cap and the flex scroll layout,
    // which the virtualized box must not have. So the two cannot be one axis.
    expect(tableContainerVariants({ contained: true }).foot()).toBe('');
    expect(tableContainerVariants({ pinnedSummary: true }).container()).not.toMatch(/max-h-\[/);
  });
});

/**
 * The Tailwind properties a doubled utility would make ambiguous.
 *
 * Two classes of one bucket reach the output together only from ONE config
 * value. Across axes the fold resolves them and the later axis wins outright —
 * measured on a probe config: `max-h-[calc(100dvh-var(--x,0px))]` on one axis
 * against `max-h-96` on another emits `max-h-96` alone, while a single value
 * holding `'max-h-12 max-h-24'` emits both. So what this scan reaches is a
 * hand-written config value that names one property twice, where nothing
 * decides the winner but stylesheet order.
 *
 * What it therefore does NOT reach: a new axis quietly REPLACING an existing
 * class. The contained cap losing to a later axis' `max-h` emits no doubling,
 * so nothing here fires — and the `contained` assertions above pass a lone
 * `{ contained: true }`, where a new axis sits at its `false` default and the
 * cap survives (measured on the same probe). Catching that wants an assertion
 * that a class SURVIVES a combination, which this file does not have.
 */
const PROPERTY_OF: [property: string, matches: RegExp][] = [
  ['position', /^(?:static|fixed|absolute|relative|sticky)$/],
  ['overflow', /^overflow(?:-[xy])?-/],
  ['top', /^-?top-/],
  ['bottom', /^-?bottom-/],
  ['max-height', /^max-h-/],
  ['z-index', /^-?z-/]
];

/** The properties a class string names more than once. */
function doubledProperties(classes: string): string[] {
  const seen = new Map<string, string[]>();
  for (const cls of classes.split(/\s+/).filter(Boolean)) {
    const property = PROPERTY_OF.find(([, matches]) => matches.test(cls))?.[0];
    if (!property) continue;
    seen.set(property, [...(seen.get(property) ?? []), cls]);
  }
  return [...seen].filter(([, hits]) => hits.length > 1).map(([property]) => property);
}

/**
 * Every combination of every axis the exported function accepts, read OUT of
 * the config rather than written down beside it — a hand-kept list of axis
 * names goes stale the moment an axis is added, and nothing reports it.
 */
function everyVariantCombination(): Record<string, string>[] {
  const variants = tableContainerVariants.config.variants ?? {};
  let combinations: Record<string, string>[] = [{}];
  for (const [axis, values] of Object.entries(variants)) {
    const steps = Object.keys(values as Record<string, unknown>);
    expect(steps.length, `axis ${axis} declares no values`).toBeGreaterThan(0);
    combinations = combinations.flatMap((combination) =>
      steps.map((step) => ({ ...combination, [axis]: step }))
    );
  }
  return combinations;
}

/**
 * The slot functions for one combination, from the engine the table itself
 * calls — the oracle both enumerations below ask, rather than a re-implementation
 * of the fold.
 *
 * Cast: the exported signature refuses `{ stickyToolbar: true, contained: true }`
 * at the type level, and an enumeration has to reach that pair too — what is
 * under test is what the CONFIG can emit, not which calls a consumer can write.
 */
function slotsFor(combination: Record<string, string>): Record<string, () => string> {
  return (
    tableContainerVariants as unknown as (
      props: Record<string, string>
    ) => Record<string, () => string>
  )(combination);
}

describe('tableContainerVariants — one utility per property per slot', () => {
  it('holds over every combination of every axis', () => {
    const slots = Object.keys(tableContainerVariants.config.slots ?? {});
    const combinations = everyVariantCombination();
    expect(slots.length).toBeGreaterThan(0);
    expect(combinations.length).toBeGreaterThan(0);

    const clashes: string[] = [];
    for (const combination of combinations) {
      const styles = slotsFor(combination);
      for (const slot of slots) {
        for (const property of doubledProperties(styles[slot]())) {
          clashes.push(`${slot}: two ${property} at ${JSON.stringify(combination)}`);
        }
      }
    }

    expect(clashes).toEqual([]);
  });

  // POSITIVE CONTROL on the oracle above: a guard whose classifier matches
  // nothing reports no clash for any config, and reads exactly like a green one.
  it('the classifier finds a doubled property when there is one', () => {
    expect(doubledProperties('sticky static')).toEqual(['position']);
    expect(doubledProperties('sticky top-0 top-4')).toEqual(['top']);
    expect(doubledProperties('overflow-auto overflow-x-hidden')).toEqual(['overflow']);
    expect(doubledProperties('z-20 z-30')).toEqual(['z-index']);
    expect(doubledProperties('sticky bottom-0 z-20 bg-surface-elevated')).toEqual([]);
  });
});

/**
 * The classes that carry a behaviour rather than a look, and the axis that has
 * to be on for each. Three things in this config stop working rather than
 * looking different when they go missing: the contained height cap, the box that
 * scrolls as a whole, and the summary foot's pin. A class earns a place here when it
 * becomes load-bearing, not in advance.
 */
const LOAD_BEARING: { axis: string; slot: string; classes: string[] }[] = [
  {
    axis: 'contained',
    slot: 'container',
    classes: [
      'max-h-[max(calc(100dvh-var(--blocks-table-avail-top,0px)),calc(var(--blocks-table-chrome-h,-100dvh)+max(10rem,40dvh)))]',
      'data-[squeezed]:overflow-y-auto'
    ]
  },
  {
    axis: 'contained',
    slot: 'scrollArea',
    classes: ['[[data-squeezed]>&]:max-h-[10rem]', '[[data-squeezed]>&]:shrink-0']
  },
  { axis: 'pinnedSummary', slot: 'foot', classes: ['sticky', 'bottom-0'] }
];

describe('tableContainerVariants — the load-bearing classes survive every combination', () => {
  /**
   * The other direction over the same enumeration, and the one a doubling scan
   * is blind to.
   *
   * A class of a property bucket is lost in two ways. It can be JOINED by a
   * second one from the same config value, where nothing but stylesheet order
   * decides — that is what the enumeration above walks. Or it can be REPLACED:
   * across axes `tv()` folds the bucket and the later axis wins outright, so a
   * new axis emitting `max-h-96` on `container` deletes the contained cap and
   * emits no doubling at all. Measured on a probe config; the note above
   * `PROPERTY_OF` carries the readings.
   *
   * The state cannot be made unrepresentable: a new axis may legitimately carry
   * a `max-h-*`, and the fold may legitimately resolve it. What can be
   * prevented is its going unnoticed — which is why this is a gate, and why the
   * gate asks the tv() engine itself (`slotsFor`, the same function the table
   * calls) instead of re-deriving what the fold would do.
   */
  it('every combination in which the axis is on still emits the class', () => {
    const combinations = everyVariantCombination();
    const lost: string[] = [];

    for (const { axis, slot, classes } of LOAD_BEARING) {
      const on = combinations.filter((combination) => combination[axis] === 'true');
      // A renamed or deleted axis leaves this filter empty, and a loop over
      // nothing passes — so the count is asserted before it is walked.
      expect(on.length, `axis '${axis}' is never on: renamed, or gone`).toBeGreaterThan(0);

      for (const combination of on) {
        const emitted = new Set(slotsFor(combination)[slot]().split(/\s+/).filter(Boolean));
        for (const cls of classes) {
          if (!emitted.has(cls)) lost.push(`${slot}: no ${cls} at ${JSON.stringify(combination)}`);
        }
      }
    }

    expect(lost).toEqual([]);
  });
});

describe('tableHeaderVariants — sticky thead', () => {
  it('pins the thead below toolbar (sticky-top + toolbar-h)', () => {
    const page = tableHeaderVariants({ sticky: true });
    const stuck = page.header();
    expect(stuck).toMatch(/\bsticky\b/);
    expect(stuck).toMatch(/calc\(var\(--blocks-table-sticky-top.+var\(--blocks-table-toolbar-h/);
    // Same underline mechanism as the box pin: a shadow on the row, no
    // collapsed border left to stay behind.
    expect(stuck.split(' ')).toContain('border-b-0');
    expect(stuck.split(' ')).not.toContain('border-b');
    expect(page.row()).toMatch(/shadow-\[0_1px_0_0_var\(--color-border-hairline\)\]/);
    expect(stuck).toMatch(/z-20\b/);
  });

  it('pins the thead to the top of its own scroll box for sticky="box", with no page offsets', () => {
    const box = tableHeaderVariants({ sticky: 'box' });
    const header = box.header();
    expect(header).toMatch(/\bsticky\b/);
    expect(header).toMatch(/\btop-0\b/);
    expect(header).not.toMatch(/--blocks-table-sticky-top|--blocks-table-toolbar-h/);
    // The underline moves to a shadow on the row, and the collapsed border it
    // replaces is folded away — one `border-b` utility, and it is the zero.
    const utilities = header.split(' ');
    expect(utilities).toContain('border-b-0');
    expect(utilities).not.toContain('border-b');
    expect(box.row()).toMatch(/shadow-\[0_1px_0_0_var\(--color-border-hairline\)\]/);
  });

  it('does NOT add sticky classes when sticky=false', () => {
    const free = tableHeaderVariants({ sticky: false }).header();
    expect(free).not.toMatch(/\bsticky\b/);
  });
});

describe('groupHeaderVariants — sticky group header (L3)', () => {
  it('pins the group header below toolbar + thead', () => {
    const stuck = groupHeaderVariants({ sticky: true }).row();
    expect(stuck).toMatch(/\bsticky\b/);
    expect(stuck).toMatch(
      /calc\(var\(--blocks-table-sticky-top.+var\(--blocks-table-toolbar-h.+var\(--blocks-table-thead-h/
    );
    expect(stuck).toMatch(/z-10\b/);
  });

  it('falls back to non-sticky behavior when sticky=false', () => {
    const free = groupHeaderVariants({ sticky: false }).row();
    expect(free).not.toMatch(/\bsticky\b/);
  });
});
