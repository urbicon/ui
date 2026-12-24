// @vitest-environment jsdom
import { type ComponentProps, flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { manualAnimations } from '../../internal/__fixtures__/manual-animations';
import { GuideController, type GuideStorageAdapter } from '../../utils/guide.svelte';
import GuidePanelModalHarness from './__fixtures__/GuidePanelModalHarness.svelte';
import GuidePanelPopoverHarness from './__fixtures__/GuidePanelPopoverHarness.svelte';

// Escape layering in GuidePanel. A manual-mode Popover dismisses through a `document`
// listener that honours `defaultPrevented`; Svelte runs an element's `onkeydown` at the mount
// root, before `document`. The panel's own dismissal therefore has to come after `document`,
// or it claims the key before the popover inside it can.

const noopStorage: GuideStorageAdapter = { load: () => [], save: () => {} };

let dispose: (() => void) | undefined;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  warn.mockRestore();
});

type HarnessProps = Omit<ComponentProps<typeof GuidePanelPopoverHarness>, 'controller'>;

function render(props: HarnessProps = {}) {
  const controller = new GuideController({ storage: noopStorage, dev: false });
  const instance = mount(GuidePanelPopoverHarness, {
    target: document.body,
    props: { controller, ...props }
  });
  dispose = () => unmount(instance);
  flushSync();
  controller.openPanel('a');
  flushSync();
  return controller;
}

const byTestId = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
const popoverOpen = () => byTestId('pop-inner') !== null;

function pressEscape(init: KeyboardEventInit = {}) {
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init })
  );
  flushSync();
}

function pressEscapeOn(id: string) {
  byTestId(id).focus();
  pressEscape();
}

describe('GuidePanel (Escape layering)', () => {
  it.each(['pop-trigger', 'pop-inner'])(
    'closes an inner manual-mode popover first and stays open (focus on %s)',
    (focused) => {
      const controller = render();
      expect(popoverOpen()).toBe(true);

      pressEscapeOn(focused);

      expect(popoverOpen()).toBe(false);
      expect(controller.panelOpen).toBe(true);
    }
  );

  it.each([
    ['no consumer handler', undefined],
    ['a consumer onkeydown that prevents Escape', (e: KeyboardEvent) => e.preventDefault()]
  ])('stays open when an element inside claims Escape first, with %s', (_, onkeydown) => {
    const controller = render({ popoverOpen: false, panelProps: { onkeydown } });

    pressEscapeOn('claimer');

    expect(controller.panelOpen).toBe(true);
  });

  it('closes on a second Escape once the popover is gone', () => {
    const controller = render();

    pressEscapeOn('pop-inner');
    pressEscapeOn('pop-trigger');

    expect(controller.panelOpen).toBe(false);
  });
});

describe('GuidePanel (with a Dialog or Drawer open)', () => {
  type Harness = {
    setOpen: (part: 'first' | 'second' | 'inArticle', open: boolean) => void;
    getOpen: (part: 'first' | 'second' | 'inArticle') => boolean;
    setMounted: (part: 'surface' | 'panel', mounted: boolean) => void;
  };

  const panel = () => document.querySelector('aside') as HTMLElement;
  const marker = () => document.querySelector('[data-guide-marker]') as HTMLElement;
  /** The test id of the dialog the panel is in, or `null` for its place on the page. */
  const host = () => {
    const dialog = panel().closest('dialog');
    if (dialog) return dialog.dataset.testid;
    expect([...byTestId('home').children].slice(0, 2).map((el) => el.localName)).toEqual([
      'i',
      'aside'
    ]);
    return null;
  };

  async function settle() {
    flushSync();
    await tick();
    flushSync();
    await tick();
    flushSync();
  }

  function renderPage(
    props: Omit<ComponentProps<typeof GuidePanelModalHarness>, 'controller'> = {}
  ) {
    const controller = new GuideController({ storage: noopStorage, dev: false });
    const instance = mount(GuidePanelModalHarness, {
      target: document.body,
      props: { controller, ...props }
    });
    dispose = () => unmount(instance);
    flushSync();
    const harness = instance as unknown as Harness;
    return {
      ...harness,
      controller,
      async open(part: 'first' | 'second' | 'inArticle') {
        harness.setOpen(part, true);
        await settle();
      },
      async close(part: 'first' | 'second' | 'inArticle') {
        harness.setOpen(part, false);
        await settle();
      },
      async help() {
        marker().focus();
        marker().click();
        await settle();
      }
    };
  }

  it.each(['Dialog', 'Drawer'] as const)(
    'opens in the %s its marker is in, and is back at its place when that has closed',
    async (surface) => {
      const page = renderPage({ surface });
      await page.open('first');
      expect(host()).toBeNull();

      await page.help();
      expect(host()).toBe('first');

      await page.close('first');
      expect(host()).toBeNull();
      expect(page.controller.panelOpen).toBe(true);
    }
  );

  it('follows into the topmost one, whichever way they open and close', async () => {
    const page = renderPage();
    page.controller.openPanel('a');
    await page.open('first');
    expect(host()).toBe('first');
    await page.open('second');
    expect(host()).toBe('second');

    await page.close('second');
    expect(host()).toBe('first');
    await page.open('second');
    await page.close('first');
    expect(host()).toBe('second');
    await page.close('second');
    expect(host()).toBeNull();
  });

  it('stays on top of a dialog that is closing until that has closed', async () => {
    const animations = manualAnimations();
    const page = renderPage({ transitionDuration: 100 });
    await page.open('first');
    await animations.finish();
    await page.help();

    page.setOpen('first', false);
    await settle();
    expect(host()).toBe('first');
    await animations.finish();
    await settle();
    expect(host()).toBeNull();
    animations.restore();
  });

  it('goes back to its place when it closes, and waits there', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    page.controller.closePanel();
    await settle();
    expect(host()).toBeNull();
    await page.open('second');
    expect(host()).toBeNull();
  });

  it('is in front of the dialog when opened there, and behind one that opens over it', async () => {
    const page = renderPage();
    const layer = () => panel().dataset.inDialog;
    page.controller.openPanel('a');
    await settle();
    expect(layer()).toBeUndefined();

    await page.open('first');
    expect(layer()).toBe('back');
    // The same article, in a panel that is open: nothing but the request is new.
    await page.help();
    expect(layer()).toBe('front');
    byTestId('field').focus();
    flushSync();
    expect(layer()).toBe('back');
    byTestId('in-article').focus();
    flushSync();
    expect(layer()).toBe('front');

    // A press that moves no focus.
    const press = (el: Element) => {
      el.addEventListener('pointerdown', (event) => event.stopPropagation(), { once: true });
      el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      flushSync();
      return layer();
    };
    expect(press(byTestId('field'))).toBe('back');
    expect(press(byTestId('in-article'))).toBe('front');
  });

  it('has a role in a dialog that does not stand for a part of the page', async () => {
    const page = renderPage();
    page.controller.openPanel();
    await settle();
    expect(panel().getAttribute('role')).toBeNull();
    await page.open('first');
    expect(panel().getAttribute('role')).toBe('region');
    expect(panel().querySelector('header, footer, main, nav, aside')).toBeNull();
  });

  it('keeps its Escape from the dialog, which takes the next one', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    pressEscapeOn('in-article');
    await settle();
    expect(page.controller.panelOpen).toBe(false);
    expect(page.getOpen('first')).toBe(true);
    expect(document.activeElement).toBe(marker());

    pressEscapeOn('field');
    expect(page.getOpen('first')).toBe(false);
  });

  it('takes the Escape after a click on the marker, which leaves focus in the form', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    expect(document.activeElement).toBe(marker());
    pressEscape();
    await settle();
    expect(page.controller.panelOpen).toBe(false);
    expect(page.getOpen('first')).toBe(true);
    expect(document.activeElement).toBe(marker());

    pressEscape();
    expect(page.getOpen('first')).toBe(false);
  });

  it('opens from an effect without running that effect again', () => {
    const { controller } = renderPage();
    let runs = 0;
    const stop = $effect.root(() => {
      $effect(() => {
        runs++;
        controller.openPanel('a');
      });
    });
    flushSync();
    stop();
    expect(runs).toBe(1);
  });

  // A back gesture, or an Escape that a consumer stopped at the dialog.
  it('takes a native close request while it is in front', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    const request = () => {
      const cancel = new Event('cancel', { cancelable: true });
      byTestId('first').dispatchEvent(cancel);
      return cancel.defaultPrevented;
    };
    expect(request()).toBe(true);
    expect(page.controller.panelOpen).toBe(false);
    expect(page.getOpen('first')).toBe(true);
    await settle();
    expect(request()).toBe(false);
  });

  it('leaves an Escape alone that an input method uses', async () => {
    const page = renderPage();
    page.controller.openPanel('a');
    await settle();
    byTestId('in-article').focus();
    pressEscape({ isComposing: true });
    expect(page.controller.panelOpen).toBe(true);
    pressEscape();
    expect(page.controller.panelOpen).toBe(false);
  });

  it('leaves an Escape to the dialog when focus is there, or `closeOnEscape` is off', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    pressEscapeOn('field');
    expect(page.getOpen('first')).toBe(false);
    expect(page.controller.panelOpen).toBe(true);
    dispose?.();

    const other = renderPage({ panelProps: { closeOnEscape: false } });
    await other.open('first');
    await other.help();
    pressEscapeOn('in-article');
    expect(other.getOpen('first')).toBe(false);
    expect(other.controller.panelOpen).toBe(true);
  });

  it('gives focus back to the opener of the dialog when its own went with the dialog', async () => {
    const page = renderPage();
    byTestId('page-button').focus();
    await page.open('first');
    await page.help();
    byTestId('in-article').focus();
    await page.close('first');
    expect(document.activeElement).toBe(byTestId('in-article'));

    pressEscapeOn('in-article');
    expect(page.controller.panelOpen).toBe(false);
    expect(document.activeElement).toBe(byTestId('page-button'));
  });

  it('gives a dialog opened from it a way back past itself', async () => {
    const page = renderPage();
    byTestId('page-button').focus();
    page.controller.openPanel('a');
    await settle();
    byTestId('in-article').focus();
    await page.open('second');
    // Closed meanwhile, so what opened the dialog is gone.
    page.controller.closePanel();
    page.controller.setArticle(null);
    await settle();
    await page.close('second');
    expect(document.activeElement).toBe(byTestId('page-button'));
  });

  it('survives a dialog that is destroyed while open, with its focus', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    byTestId('in-article').focus();
    page.setMounted('surface', false);
    await settle();
    expect(host()).toBeNull();
    expect(document.activeElement).toBe(byTestId('in-article'));
  });

  it('leaves nothing behind when it is destroyed in a dialog', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    expect(host()).toBe('first');
    page.setMounted('panel', false);
    await settle();
    expect(panel()).toBeNull();
    // Nor does it come back with the next dialog.
    await page.open('second');
    expect(panel()).toBeNull();
    await page.close('second');
    page.setMounted('panel', true);
    await settle();
    expect(host()).toBe('first');

    dispose?.();
    dispose = undefined;
    expect(document.body.innerHTML).toBe('');
  });

  it('stays where it is when the dialog is opened from inside it', async () => {
    const page = renderPage();
    page.controller.openPanel('a');
    await page.open('inArticle');
    expect(host()).toBeNull();
    await page.close('inArticle');

    await page.open('first');
    await page.open('inArticle');
    expect(host()).toBe('first');
    // One over that must not take the panel along, and the dialog in it.
    await page.open('second');
    expect(host()).toBe('first');
    await page.close('second');
    await page.close('inArticle');
    expect(host()).toBe('first');
  });

  it('leaves an Escape to the dialog opened from inside it', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    byTestId('in-article').focus();
    await page.open('inArticle');
    byTestId('in-article-dialog').querySelector<HTMLElement>('button')?.focus();
    pressEscape();
    await settle();
    expect(page.getOpen('inArticle')).toBe(false);
    expect(page.controller.panelOpen).toBe(true);
    expect(page.getOpen('first')).toBe(true);

    // Also with focus on the page body, where a button goes that disables itself.
    byTestId('in-article').focus();
    await page.open('inArticle');
    (document.activeElement as HTMLElement).blur();
    pressEscape();
    await settle();
    expect(page.getOpen('inArticle')).toBe(false);
    expect(page.controller.panelOpen).toBe(true);
  });

  it('goes home with the dialog opened from inside it when the one around it is destroyed', async () => {
    const page = renderPage();
    await page.open('first');
    await page.help();
    await page.open('inArticle');
    page.setMounted('surface', false);
    await settle();
    expect(host()).toBeNull();
    expect(panel().contains(byTestId('in-article-dialog'))).toBe(true);
  });

  it('is not moved into a dialog inside it whose `open` the browser has taken away', async () => {
    const page = renderPage();
    page.controller.openPanel('a');
    await page.open('inArticle');
    (byTestId('in-article-dialog') as HTMLDialogElement).close();
    page.controller.openPanel('a');
    await settle();
    expect(host()).toBeNull();
    expect(page.getOpen('inArticle')).toBe(false);
  });

  it('is not out yet when it opens again while it slides out', async () => {
    const animations = manualAnimations();
    const page = renderPage({ transitionDuration: 100 });
    await page.open('first');
    await animations.finish();
    await page.help();
    let slidOut = () => {};
    const finished = new Promise<void>((resolve) => {
      slidOut = resolve;
    });
    vi.stubGlobal('CSSTransition', class {});
    panel().getAnimations = () => [Object.assign(new CSSTransition(), { finished })];
    page.controller.closePanel();
    await settle();
    expect(host()).toBe('first');
    page.controller.openPanel('a');
    await settle();
    slidOut();
    await settle();

    // Open, so it stays on top of a dialog that is closing.
    page.setOpen('first', false);
    await settle();
    expect(host()).toBe('first');
    await animations.finish();
    await settle();
    expect(host()).toBeNull();
    vi.unstubAllGlobals();
    animations.restore();
  });

  it('leaves its place in a dialog only for one over that', async () => {
    const page = renderPage({ panelInSurface: true });
    await page.open('first');
    const home = panel().parentElement;
    await page.help();
    expect(panel().parentElement).toBe(home);
    expect(panel().getAttribute('role')).toBe('region');
    await page.open('second');
    expect(panel().parentElement).toBe(byTestId('second'));
    await page.close('second');
    expect(panel().parentElement).toBe(home);
    await page.close('first');
    expect(panel()).toBeNull();
  });

  it('is out of reach in a `<dialog>` the app opens itself, which the marker reports', async () => {
    // jsdom's selector engine does not know `:modal`.
    const matches = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector
    ) {
      return selector === ':modal' ? this.hasAttribute('open') : this.closest(selector) === this;
    });
    const page = renderPage();
    await page.open('first');
    await page.help();
    expect(host()).toBe('first');
    expect(warn).not.toHaveBeenCalled();
    page.controller.closePanel();

    const own = document.createElement('dialog');
    document.body.append(own);
    own.append(marker());
    own.showModal();
    await page.close('first');
    await page.help();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('showModal()');

    own.append(byTestId('home'));
    await page.help();
    expect(warn).toHaveBeenCalledTimes(1);
    matches.mockRestore();
  });

  it('filters without a part in a form around the dialog', async () => {
    const page = renderPage();
    page.controller.openPanel();
    await settle();
    const form = document.createElement('form');
    form.append(...document.body.childNodes);
    document.body.append(form);
    expect((document.querySelector('aside input') as HTMLInputElement).form).toBeNull();
    await page.open('first');
    expect((byTestId('field') as HTMLInputElement).form).toBe(form);
  });
});
