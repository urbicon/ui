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

  it.each([false, true])('takes no pointer events (unstyled: %s)', (unstyled) => {
    renderTooltip({ label: 'Hint', unstyled });
    // Inline, so that a class cannot turn them on: a click on the panel would
    // bubble into the row, label or Popover trigger around the Tooltip.
    expect(tooltip().style.pointerEvents).toBe('none');
  });
});

// jsdom has no layout, so the trigger and the panel above it get their boxes
// here. That a click goes to what lies under the panel, and what each browser
// reports while the pointer moves, is e2e/overlay-focus.spec.ts.
describe('Tooltip (pointer on the panel)', () => {
  const place = (el: Element, [left, top, right, bottom]: number[]) =>
    vi
      .spyOn(el, 'getBoundingClientRect')
      .mockReturnValue({ left, top, right, bottom, width: right - left } as DOMRect);

  /** Lets the pending `hideDelay` of 0 run out, if there is one. */
  const settle = async () => {
    await flushTimeouts();
    flushSync();
  };

  function pointer(type: string, x: number, y: number, init: PointerEventInit = {}) {
    return new PointerEvent(type, {
      bubbles: !type.endsWith('leave'),
      clientX: x,
      clientY: y,
      pointerType: 'mouse',
      relatedTarget: document.body,
      ...init
    });
  }
  const move = (x: number, y: number, init?: PointerEventInit) =>
    document.body.dispatchEvent(pointer('pointermove', x, y, init));

  /** Shown by hover; the trigger is at y 100 to 130, the panel at 60 to 92. */
  async function shown(props: Partial<TooltipProps> = {}) {
    const onOpenChange = vi.fn();
    renderTooltip({ label: 'Hint', onOpenChange, ...props });
    const wrapper = trigger().parentElement as HTMLElement;
    place(wrapper, [100, 100, 200, 130]);
    place(tooltip(), [110, 60, 190, 92]);
    fireEvent.mouseEnter(wrapper);
    await settle();
    const isOpen = () => onOpenChange.mock.lastCall?.[0] === true;
    expect(isOpen()).toBe(true);
    const leave = (x: number, y: number, init?: PointerEventInit) => {
      wrapper.dispatchEvent(pointer('pointerleave', x, y, init));
      fireEvent.mouseLeave(wrapper);
    };
    return { wrapper, isOpen, leave, onOpenChange };
  }

  it('stays open in the gap and on the panel, and closes when the pointer has left', async () => {
    const { isOpen, leave } = await shown();
    leave(150, 98);
    await settle();
    expect(isOpen()).toBe(true);
    move(150, 75);
    await settle();
    expect(isOpen()).toBe(true);

    move(300, 75);
    await settle();
    expect(isOpen()).toBe(false);
  });

  it('closes when the pointer leaves the trigger to another side, unless it then gets there', async () => {
    const { isOpen, leave } = await shown();
    leave(150, 132);
    move(150, 75);
    await settle();
    expect(isOpen()).toBe(true);
    dispose?.();

    const away = await shown();
    away.leave(150, 132);
    await settle();
    expect(away.isOpen()).toBe(false);
  });

  it('forgets the pointer when it closes on Escape', async () => {
    const { wrapper, isOpen, leave } = await shown();
    leave(150, 75);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    flushSync();
    expect(isOpen()).toBe(false);

    fireEvent.focusIn(wrapper);
    await settle();
    expect(isOpen()).toBe(true);
    fireEvent.focusOut(wrapper);
    await settle();
    expect(isOpen()).toBe(false);
  });

  it('reports nothing once it is gone from under the pointer', async () => {
    const { leave, onOpenChange } = await shown();
    leave(150, 75);
    await settle();
    onOpenChange.mockClear();
    dispose?.();
    dispose = undefined;

    move(300, 75);
    await settle();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('comes back from the panel to the trigger without closing', async () => {
    const { wrapper, isOpen, leave } = await shown();
    leave(150, 98);
    move(150, 110);
    fireEvent.mouseEnter(wrapper);
    await settle();
    expect(isOpen()).toBe(true);
  });

  it('closes when the page moves it from under a resting pointer', async () => {
    const { isOpen, leave } = await shown();
    leave(150, 75);
    await settle();
    expect(isOpen()).toBe(true);

    place(tooltip(), [110, 138, 190, 170]);
    window.dispatchEvent(new Event('scroll'));
    await settle();
    await settle();
    expect(isOpen()).toBe(false);
  });

  it('closes once the pointer is where it cannot be followed', async () => {
    const outside = await shown();
    outside.leave(150, 98);
    document.body.dispatchEvent(pointer('pointerout', 150, 75, { relatedTarget: null }));
    await settle();
    expect(outside.isOpen()).toBe(false);
    dispose?.();

    const overFrame = await shown();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    overFrame.leave(150, 98);
    frame.dispatchEvent(pointer('pointerover', 150, 75));
    await settle();
    expect(overFrame.isOpen()).toBe(false);
  });

  it('closes after a press, which is meant for what lies under it', async () => {
    const { isOpen, leave } = await shown();
    leave(150, 75);
    document.body.dispatchEvent(pointer('pointerdown', 150, 75));
    move(151, 75);
    await settle();
    expect(isOpen()).toBe(false);
  });

  it('makes way for the tooltip of a trigger under it', async () => {
    const { isOpen, leave } = await shown();
    const other = mount(Tooltip, {
      target: document.body,
      props: { label: 'Other', children: triggerContent('<button>Other</button>'), showDelay: 0 }
    });
    flushSync();
    leave(150, 75);
    fireEvent.mouseEnter(
      screen.getByRole('button', { name: 'Other' }).parentElement as HTMLElement
    );
    move(151, 75);
    await settle();
    expect(isOpen()).toBe(false);
    expect(document.querySelector('[role="tooltip"]:popover-open')?.textContent).toContain('Other');
    unmount(other);
  });

  it('does not follow a finger', async () => {
    const { isOpen, leave } = await shown();
    leave(150, 75, { pointerType: 'touch' });
    await settle();
    expect(isOpen()).toBe(false);
  });
});
