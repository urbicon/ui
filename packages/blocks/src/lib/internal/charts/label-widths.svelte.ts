import type { Attachment } from 'svelte/attachments';
import { estimateLabelWidth } from './utils.js';

/** A label the way Svelte writes it. Rows from an API can hold a year, or `null`. */
const written = (label: string): string => `${label ?? ''}`;

/**
 * How wide the axis labels of one chart are, in px. Measured in the browser, because a
 * consumer can restyle them (`slotClasses.axisLabel`) and they follow the root font size.
 * Until then, and on the server, it is an estimate.
 */
export class LabelWidths {
  #measured = $state.raw<ReadonlyMap<string, number>>(new Map());

  of(label: string): number {
    const text = written(label);
    return this.#measured.get(text) ?? estimateLabelWidth(text);
  }

  /**
   * For the group of the value labels, which that of the categories follows. A label is
   * copied for its styles. Measures again when something `labels` reads has changed, and
   * when the labels get another size: from a breakpoint, the root font size, a font that
   * has arrived, or by being shown at all.
   */
  measure(labels: () => readonly string[]): Attachment<SVGGElement> {
    return (group) => {
      const texts = new Set(labels().map(written));
      // jsdom has none, and no layout to measure either.
      if (typeof ResizeObserver === 'undefined') return;

      const measure = () => {
        const label = group.querySelector('text');
        if (!label || label.getClientRects().length === 0) return;
        const copies = [...texts].map((text) => {
          const copy = label.cloneNode() as SVGTextElement;
          copy.setAttribute('visibility', 'hidden');
          copy.textContent = text;
          return copy;
        });
        // All at once, so that the browser lays them out once.
        group.append(...copies);
        // Not `getComputedTextLength`, which leaves out the letter spacing in Safari.
        this.#measured = new Map(
          copies.map((copy) => [copy.textContent, copy.getBBox().width] as const)
        );
        for (const copy of copies) copy.remove();
      };

      // Reports once at the start, before the first paint. It also does while the chart gets
      // another width, because the browser rounds the glyphs anew: by up to 1.7px in Firefox.
      const measured = new WeakMap<Element, number>();
      let frame = 0;
      const size = new ResizeObserver((entries) => {
        const changed = entries.filter(({ target, contentRect: { width } }) => {
          return Math.abs(width - (measured.get(target) ?? 0)) > 2;
        });
        if (changed.length === 0) return;
        const again = changed.every(({ target }) => measured.has(target));
        for (const { target, contentRect } of changed) measured.set(target, contentRect.width);
        // A plot that moves rounds its labels anew too. In here Safari would report that as
        // an error, "ResizeObserver loop completed with undelivered notifications".
        cancelAnimationFrame(frame);
        if (again) frame = requestAnimationFrame(measure);
        else measure();
        // Safari does not send `loadingdone`.
        if (document.fonts?.status === 'loading') void document.fonts.ready.then(measure);
      });
      // The longest value, because a `0` can be as wide in another font, and the first
      // category, which is always drawn. A label without a text has no size to report.
      const drawn = (axis: Element | null) =>
        [...(axis?.querySelectorAll('text') ?? [])].filter((text) => text.textContent?.trim());
      const length = (text: Element) => text.textContent?.length ?? 0;
      const [longest] = drawn(group).sort((a, b) => length(b) - length(a));
      const [first] = drawn(group.nextElementSibling);
      for (const label of [longest, first]) if (label) size.observe(label);
      // The font of a script that no observed label uses.
      document.fonts?.addEventListener('loadingdone', measure);
      return () => {
        cancelAnimationFrame(frame);
        size.disconnect();
        document.fonts?.removeEventListener('loadingdone', measure);
      };
    };
  }
}
