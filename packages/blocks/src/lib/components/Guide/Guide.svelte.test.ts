// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuideController, type GuideStorageAdapter } from '../../utils/guide.svelte';
import GuideTourHarness from './__fixtures__/GuideTourHarness.svelte';
import type { GuideProps } from './index';

// The tour renderer's restProps contract (COMPONENT-API-CONVENTIONS § Common
// props). Guide has no single root — a live region, a full-screen popover layer
// and the scrim are positioning machinery — so the rest lands on the bubble, the
// `role="dialog"` surface that `class` styles too. Target-less steps keep the
// bubble centered, so no layout is needed.

const noopStorage: GuideStorageAdapter = { load: () => [], save: () => {} };

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function startTour(guideProps: GuideProps = {}) {
  const controller = new GuideController({ storage: noopStorage, dev: false });
  const instance = mount(GuideTourHarness, {
    target: document.body,
    props: { controller, guideProps }
  });
  dispose = () => unmount(instance);
  flushSync();
  controller.startTour({ id: 'welcome', steps: [{ title: 'One' }, { title: 'Two' }] });
  flushSync();
  return controller;
}

const bubble = () => document.querySelector('[role="dialog"]') as HTMLElement;

describe('Guide (restProps)', () => {
  it('passes an unmodelled attribute through to the bubble', () => {
    startTour({ 'data-testid': 'tour', class: 'max-w-xs' });

    expect(bubble().getAttribute('data-testid')).toBe('tour');
    expect(bubble().textContent).toContain('One');
    // `class` keeps going through the tv() pipeline next to the spread.
    expect(bubble().classList.contains('max-w-xs')).toBe(true);
    expect(bubble().classList.contains('guide-tour-bubble')).toBe(true);
  });

  it('renders the attribute only while a step shows', () => {
    const controller = new GuideController({ storage: noopStorage, dev: false });
    const instance = mount(GuideTourHarness, {
      target: document.body,
      props: { controller, guideProps: { 'data-testid': 'tour' } }
    });
    dispose = () => unmount(instance);
    flushSync();

    expect(document.querySelector('[data-testid="tour"]')).toBeNull();
  });

  it('keeps its own dialog semantics against a contradicting consumer', () => {
    startTour({ role: 'region', tabindex: 0, 'aria-modal': 'false', 'aria-label': 'Tour' });

    const el = document.querySelector('.guide-tour-bubble') as HTMLElement;
    expect(el.getAttribute('role')).toBe('dialog');
    expect(el.getAttribute('tabindex')).toBe('-1');
    expect(el.getAttribute('aria-modal')).toBe('true');
    expect(el.getAttribute('aria-label')).toBe('Guided tour');
  });

  it('keeps its positioning style against a consumer style', () => {
    startTour({ style: 'position:static' });
    expect(bubble().style.position).toBe('fixed');
  });

  it('runs a consumer onkeydown after its own arrow-key stepping', () => {
    const seen: boolean[] = [];
    const controller = startTour({ onkeydown: (event) => seen.push(event.defaultPrevented) });

    bubble().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    );
    flushSync();

    expect(controller.stepIndex).toBe(1);
    expect(bubble().textContent).toContain('Two');
    // The bubble had already claimed the key when the consumer's handler ran.
    expect(seen).toEqual([true]);
  });

  it('still skips the tour on Escape when a consumer onkeydown prevents it', () => {
    const controller = startTour({ onkeydown: (event) => event.preventDefault() });

    bubble().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    flushSync();

    expect(controller.isTourActive).toBe(false);
  });
});

// The bubble outlives its step for the popover's exit fade. jsdom runs no
// transitions, so the ones the container has are handed out here; which ones an
// engine starts is asserted in e2e/guide.spec.ts.
describe('Guide (exit)', () => {
  /** Gives the tour's container a running transition; returns what ends it. */
  function runExit() {
    class Transition {}
    vi.stubGlobal('CSSTransition', Transition);
    let finish = () => {};
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const container = document.querySelector('.guide-tour') as HTMLElement;
    container.getAnimations = () => [
      Object.assign(new Transition(), { finished }) as unknown as Animation
    ];
    return finish;
  }

  const settled = () => new Promise((resolve) => setTimeout(resolve));

  it('removes the bubble at once when nothing fades', async () => {
    const controller = startTour();
    controller.skip();
    await settled();
    expect(bubble()).toBeNull();
  });

  it('keeps the last step for the fade, and only for that', async () => {
    const controller = startTour();
    const finish = runExit();
    controller.skip();
    await settled();
    expect(bubble().textContent).toContain('One');

    finish();
    await settled();
    expect(bubble()).toBeNull();
  });

  it('keeps a tour that starts again during the fade', async () => {
    const controller = startTour();
    const finish = runExit();
    controller.skip();
    await settled();
    controller.startTour({ id: 'again', steps: [{ title: 'Again' }] });
    finish();
    await settled();
    expect(bubble().textContent).toContain('Again');

    controller.skip();
    await settled();
    expect(bubble()).toBeNull();
  });
});
