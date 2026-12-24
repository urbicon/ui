// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import type { Snippet } from 'svelte';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TooltipProps } from './index';
import Tooltip from './Tooltip.svelte';

// Interaction layer for Tooltip — the open/close contract after the move to
// `open` (bindable) + `onOpenChange` (P1 open-state vocabulary): hover/focus
// drive the state through the show/hide delays, Escape dismisses, and
// `bind:open` gives programmatic control ("Copied!" feedback). Same stack as
// the other DOM tests: Svelte's own `mount`/`unmount`, @testing-library/dom +
// user-event, native vitest matchers. jsdom has no top layer, so these tests
// assert state + aria wiring (aria-describedby pairing), not visual visibility
// — that is Playwright's (`e2e/tooltip-motion`, `e2e/overlay-focus`) job.
//
// Delays are set to 0 so `show()`/`hide()` resolve on the next macrotask; the
// tests flush with a real 0ms sleep instead of fake timers (user-event and
// fake timers interact poorly without `advanceTimers` plumbing).

const flushTimeouts = () => new Promise((resolve) => setTimeout(resolve, 1));

const triggerContent = (html = '<button>Save</button>'): Snippet =>
  createRawSnippet(() => ({ render: () => html }));

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function renderTooltip(props: Partial<TooltipProps> & { label: string }) {
  const instance = mount(Tooltip, {
    target: document.body,
    props: { children: triggerContent(), showDelay: 0, hideDelay: 0, ...props }
  });
  dispose = () => unmount(instance);
  flushSync();
}

const trigger = () => screen.getByRole('button', { name: 'Save' });
const tooltip = () => screen.getByRole('tooltip', { hidden: true });

describe('Tooltip (component interaction)', () => {
  it('opens on hover and reports through onOpenChange', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderTooltip({ label: 'Save your changes', onOpenChange });

    await user.hover(trigger());
    await flushTimeouts();
    flushSync();

    expect(onOpenChange).toHaveBeenNthCalledWith(1, true);

    await user.unhover(trigger());
    await flushTimeouts();
    flushSync();

    expect(onOpenChange).toHaveBeenNthCalledWith(2, false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it('closes on Escape and fires onOpenChange(false) once', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderTooltip({ label: 'Save your changes', onOpenChange });

    // Focus-open path (keyboard modality).
    trigger().focus();
    await flushTimeouts();
    flushSync();
    expect(onOpenChange).toHaveBeenNthCalledWith(1, true);

    await user.keyboard('{Escape}');
    flushSync();
    expect(onOpenChange).toHaveBeenNthCalledWith(2, false);

    // The pending hide timeout from a later blur must not double-report —
    // setOpen's no-change guard keeps it quiet.
    trigger().blur();
    await flushTimeouts();
    flushSync();
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it('does not fire onOpenChange from a show timer that outlives the unmount', async () => {
    // Hover starts the showDelay timer; unmounting inside that window must
    // clear it — otherwise the timer fires setOpen after destroy (a write to
    // the destroyed $bindable plus a ghost "opened" callback).
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderTooltip({ label: 'Save your changes', showDelay: 20, onOpenChange });

    await user.hover(trigger());
    dispose?.();
    dispose = undefined;

    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('supports programmatic display via the bindable open prop without echoing onOpenChange', async () => {
    const onOpenChange = vi.fn();
    renderTooltip({ label: 'Copied!', open: true, onOpenChange });
    flushSync();

    // Mounted open, but the consumer's own write is not echoed back through the
    // callback.
    expect(tooltip().matches(':popover-open')).toBe(true);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe('Tooltip (description)', () => {
  const observed = () => new Promise((resolve) => setTimeout(resolve, 0));
  const describedBy = (el: Element) => el.getAttribute('aria-describedby');

  it('describes the control, closed or open, and not the wrapper', () => {
    renderTooltip({ label: 'Save your changes' });

    expect(describedBy(trigger())).toBe(tooltip().id);
    expect(describedBy(trigger().parentElement as HTMLElement)).toBeNull();
  });

  it('describes the wrapper when there is no control in it', () => {
    renderTooltip({ label: 'Hint', children: triggerContent('<em>term</em>') });

    const term = screen.getByText('term');
    expect(describedBy(term)).toBeNull();
    expect(describedBy(term.parentElement as HTMLElement)).toBe(tooltip().id);
  });

  it('keeps the description the control already has, and takes only its own away', async () => {
    renderTooltip({
      label: 'Hint',
      children: triggerContent('<button aria-describedby="own">Save</button>')
    });
    const button = trigger();
    expect(describedBy(button)).toBe(`own ${tooltip().id}`);

    // The consumer writes the attribute again, the way a framework update does.
    button.setAttribute('aria-describedby', 'other');
    await observed();
    expect(describedBy(button)).toBe(`other ${tooltip().id}`);

    dispose?.();
    dispose = undefined;
    expect(describedBy(button)).toBe('other');
  });

  it('follows when the control is replaced', async () => {
    renderTooltip({ label: 'Hint' });
    const first = trigger();
    const second = document.createElement('button');
    second.textContent = 'Save';
    first.replaceWith(second);
    await observed();

    expect(describedBy(second)).toBe(tooltip().id);
    expect(describedBy(first)).toBeNull();
  });

  it('leaves a label out that only repeats the name, and follows when the name changes', async () => {
    renderTooltip({
      label: 'Copy',
      children: triggerContent('<button aria-label="Copy"><svg></svg></button>')
    });
    const button = screen.getByRole('button');
    expect(describedBy(button)).toBeNull();

    button.setAttribute('aria-label', 'Copy the link');
    await observed();
    expect(describedBy(button)).toBe(tooltip().id);
  });

  it('describes nothing while disabled or without a label', () => {
    renderTooltip({ label: 'Hint', disabled: true });
    expect(describedBy(trigger())).toBeNull();
    dispose?.();
    renderTooltip({ label: '' });
    expect(describedBy(trigger())).toBeNull();
  });
});

describe('Tooltip (WCAG 1.4.13)', () => {
  async function openByHover(props: Partial<TooltipProps> = {}) {
    const onOpenChange = vi.fn();
    renderTooltip({ label: 'Hint', onOpenChange, ...props });
    fireEvent.mouseEnter(trigger().parentElement as HTMLElement);
    await flushTimeouts();
    flushSync();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    return onOpenChange;
  }

  it('closes on Escape with focus elsewhere, and claims the key', async () => {
    const onOpenChange = await openByHover();
    const below = vi.fn();
    document.addEventListener('keydown', below, { once: true });

    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(key);
    flushSync();

    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    // Claimed on arrival, which is what a Dialog or Popover around it asks for.
    expect(below).toHaveBeenCalledOnce();
    expect(key.defaultPrevented).toBe(true);
  });

  it('leaves Escape alone while it is closed', () => {
    renderTooltip({ label: 'Hint' });
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    trigger().dispatchEvent(key);
    expect(key.defaultPrevented).toBe(false);
  });

  it('stays open while the pointer is on the panel, a press there included', async () => {
    const consumer = vi.fn();
    const onOpenChange = await openByHover({ onmouseenter: consumer });
    const wrapper = trigger().parentElement as HTMLElement;

    fireEvent.mouseLeave(wrapper);
    fireEvent.mouseEnter(tooltip());
    await flushTimeouts();
    expect(consumer).toHaveBeenCalledOnce();
    expect(onOpenChange).toHaveBeenCalledTimes(1);

    fireEvent.focusOut(wrapper);
    await flushTimeouts();
    expect(onOpenChange).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(tooltip());
    await flushTimeouts();
    flushSync();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});
