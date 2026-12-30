import { describe, expect, it } from 'vitest';
import { dialogVariants } from './dialog.variants';

describe('dialogVariants', () => {
  it('provides all required slot functions', () => {
    const styles = dialogVariants();
    expect(typeof styles.dialog).toBe('function');
    expect(typeof styles.backdrop).toBe('function');
    expect(typeof styles.panel).toBe('function');
    expect(typeof styles.content).toBe('function');
    expect(typeof styles.header).toBe('function');
    expect(typeof styles.title).toBe('function');
    expect(typeof styles.body).toBe('function');
    expect(typeof styles.footer).toBe('function');
  });

  it('uses design tokens for shadow and z-index', () => {
    const styles = dialogVariants();
    expect(styles.dialog()).toContain('z-[var(--z-modal)]');
    expect(styles.backdrop()).toContain('z-[var(--z-overlay)]');
    expect(styles.panel()).toContain('shadow-[var(--blocks-shadow-lg)]');
    expect(styles.panel()).toContain('z-[var(--z-modal)]');
  });

  it('uses semantic tokens for panel', () => {
    const panel = dialogVariants({ size: 'md' }).panel();
    expect(panel).toContain('bg-surface-overlay');
    expect(panel).toContain('border-border-hairline');
  });

  it('resets the panel outline on plain :focus, not on :focus-visible (#195)', () => {
    // The panel is `tabindex="-1"` and takes focus programmatically when the
    // dialog opens (focusFirstControl). Safari paints its default outline for
    // exactly that case, where Chrome/Firefox gate on :focus-visible and skip
    // it — so the reset has to be the un-gated `focus:` form. `focus-visible:`
    // here would leave the Safari ring untouched and read as a fix.
    const panel = dialogVariants().panel();
    expect(panel).toContain('focus:outline-none');
    expect(panel).not.toContain('focus-visible:outline-none');
  });

  it('applies size-specific max-width classes', () => {
    expect(dialogVariants({ size: 'sm' }).panel()).toContain('max-w-sm');
    expect(dialogVariants({ size: 'md' }).panel()).toContain('max-w-md');
    expect(dialogVariants({ size: 'lg' }).panel()).toContain('max-w-lg');
    expect(dialogVariants({ size: 'xl' }).panel()).toContain('max-w-2xl');
  });

  it('full size uses viewport-relative dimensions', () => {
    const panel = dialogVariants({ size: 'full' }).panel();
    expect(panel).toContain('max-w-[95vw]');
    expect(panel).toContain('max-h-[95vh]');
  });

  it('applies placement classes', () => {
    const top = dialogVariants({ placement: 'top' });
    expect(top.dialog()).toContain('items-start');
    // Mobile-first base + sm-breakpoint upgrade — assert both so a regression
    // in either branch surfaces. A bare `toContain('pt-16')` would silently
    // pass on just `sm:pt-16`.
    expect(top.dialog()).toContain('pt-12');
    expect(top.dialog()).toContain('sm:pt-16');

    const center = dialogVariants({ placement: 'center' });
    expect(center.dialog()).toContain('items-center');

    // From `sm` up, and at the top on a phone too, the panel is as high as the
    // padding leaves room for: no second number that could disagree with it.
    const heights = (styles: typeof top) =>
      styles
        .panel()
        .split(' ')
        .filter((cls) => cls.includes('max-h'));
    expect(heights(center)).toEqual(['max-h-[85dvh]', 'sm:max-h-full']);
    expect(heights(top)).toEqual(['sm:max-h-full', 'max-h-full']);

    // A sheet rounds its top corners only; a panel off the bottom edge rounds all four.
    const radii = (styles: typeof top, own?: string) =>
      styles
        .panel({ class: own })
        .split(' ')
        .filter((cls) => cls.includes('rounded'));
    expect(radii(center)).toEqual(['rounded-t-contain', 'sm:rounded-contain']);
    expect(radii(top)).toEqual(['rounded-contain']);
    expect(radii(top, 'rounded-none')).toEqual(['rounded-none']);
    for (const placement of ['center', 'top'] as const) {
      const fullscreen = dialogVariants({ placement, size: 'fullscreen' });
      expect(radii(fullscreen).filter((cls) => !cls.endsWith('rounded-none'))).toEqual([]);
      expect(radii(fullscreen)).toContain('sm:rounded-none');
    }
  });

  it('no intent adds a colored accent top-border (intent is signaled via icon + heading color in consumers)', () => {
    const intents = ['neutral', 'primary', 'secondary', 'success', 'warning', 'danger'] as const;
    for (const intent of intents) {
      const panel = dialogVariants({ intent }).panel();
      expect(panel).not.toContain('border-t-[3px]');
    }
  });

  it('defaults to sm size, center placement, and neutral intent', () => {
    const defaultPanel = dialogVariants({}).panel();
    const explicitPanel = dialogVariants({
      size: 'sm',
      placement: 'center',
      intent: 'neutral'
    }).panel();
    expect(defaultPanel).toBe(explicitPanel);
  });

  it('never outputs dark: overrides', () => {
    const sizes = ['sm', 'md', 'lg', 'xl', 'full'] as const;
    for (const size of sizes) {
      const styles = dialogVariants({ size });
      expect(styles.dialog()).not.toMatch(/\bdark:/);
      expect(styles.panel()).not.toMatch(/\bdark:/);
      expect(styles.backdrop()).not.toMatch(/\bdark:/);
    }
  });

  it('lets the title wrap and keeps icon and close control on its first line', () => {
    const styles = dialogVariants();
    expect(styles.title()).not.toContain('truncate');
    expect(styles.header()).toContain('items-start');
    expect(styles.titleGroup()).toContain('items-start');
  });

  // A wrapping title has no `overflow: hidden` to shrink it. Two different
  // slots answer that: the title's `min-w-0` + `break-words` break the word
  // inside the title's own box, while the close button's place on the panel is
  // the titleGroup's `min-w-0` — dropping that one sends it off the panel.
  it('breaks a word too long for the header instead of widening it', () => {
    const styles = dialogVariants();
    expect(styles.title()).toContain('min-w-0');
    expect(styles.title()).toContain('break-words');
    expect(styles.titleGroup()).toContain('min-w-0');
  });

  it('content slot has overflow handling', () => {
    const content = dialogVariants().content();
    expect(content).toContain('overflow-y-auto');
    expect(content).toContain('overscroll-contain');
  });

  it('structured slots are defined', () => {
    const styles = dialogVariants();
    expect(styles.header()).toContain('border-b');
    expect(styles.title()).toContain('font-semibold');
    expect(styles.body()).toContain('overflow-y-auto');
    expect(styles.footer()).toContain('border-t');
  });
});
