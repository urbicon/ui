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
   * For a group that holds a label, which is copied for its styles. Measures again when
   * something `labels` reads has changed, and when the labels get another size: from a
   * breakpoint, the root font size, a font that has arrived, or by being shown at all.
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

      // Reports once at the start, before the first paint, and not when only the chart gets
      // wider. An element without a size reports nothing, so it is a label with a text.
      const size = new ResizeObserver(() => {
        measure();
        // Safari does not send `loadingdone`.
        if (document.fonts?.status === 'loading') void document.fonts.ready.then(measure);
      });
      const label = [...group.querySelectorAll('text')].find((text) => text.textContent?.trim());
      const observed = label ?? group.ownerSVGElement;
      if (observed) size.observe(observed);
      // The font of a script that only the category labels use leaves `label` as it is.
      document.fonts?.addEventListener('loadingdone', measure);
      return () => {
        size.disconnect();
        document.fonts?.removeEventListener('loadingdone', measure);
      };
    };
  }
}
