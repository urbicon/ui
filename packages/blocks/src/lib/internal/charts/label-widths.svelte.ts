import type { Attachment } from 'svelte/attachments';
import { estimateLabelWidth } from './utils.js';

/**
 * How wide the axis labels of one chart are, in px. Measured in the browser, because a
 * consumer can restyle them (`slotClasses.axisLabel`) and they follow the root font size.
 * Until then, and on the server, it is an estimate.
 */
export class LabelWidths {
  #measured = $state.raw<ReadonlyMap<string, number>>(new Map());

  of(label: string): number {
    return this.#measured.get(label) ?? estimateLabelWidth(label);
  }

  /**
   * For a group that holds a label, which is copied for its styles. Measures again when
   * something `labels` reads has changed, when a font has arrived, and when the chart gets
   * another size or is shown: a class can be one for a breakpoint, and nothing has a width
   * while it is not displayed.
   */
  measure(labels: () => readonly string[]): Attachment<SVGGElement> {
    return (group) => {
      const texts = new Set(labels());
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
      // Reports once at the start, before the first paint. A font that is still on its way
      // then is waited for by `ready`, because Safari does not send `loadingdone`.
      const size = new ResizeObserver(() => {
        measure();
        void document.fonts?.ready.then(measure);
      });
      if (group.ownerSVGElement) size.observe(group.ownerSVGElement);
      document.fonts?.addEventListener('loadingdone', measure);
      return () => {
        size.disconnect();
        document.fonts?.removeEventListener('loadingdone', measure);
      };
    };
  }
}
