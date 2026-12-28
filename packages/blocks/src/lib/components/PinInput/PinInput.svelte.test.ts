// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PinInputProps } from './index';
import PinInput from './PinInput.svelte';

// Interaction layer for PinInput: auto-advance, backspace-to-previous, arrow
// navigation, paste-to-fill, character filtering, completion. Same DOM stack as
// the other component tests (native mount, @testing-library/dom).

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(props: Partial<PinInputProps> = {}) {
  const instance = mount(PinInput, { target: document.body, props: props as PinInputProps });
  dispose = () => unmount(instance);
  flushSync();
}

const cells = () => screen.getAllByRole('textbox') as HTMLInputElement[];

describe('PinInput', () => {
  it('renders `length` cells with numeric semantics by default', () => {
    render({ length: 4 });
    const c = cells();
    expect(c).toHaveLength(4);
    expect(c[0].getAttribute('inputmode')).toBe('numeric');
    expect(c[0].getAttribute('autocomplete')).toBe('one-time-code');
    expect(c[1].getAttribute('autocomplete')).toBe('off');
  });

  it('mounts without a warning of Svelte', () => {
    const warn = vi.spyOn(console, 'warn');
    render();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('seeds cells from an initial value', () => {
    render({ length: 4, value: '12' });
    const c = cells();
    expect(c[0].value).toBe('1');
    expect(c[1].value).toBe('2');
    expect(c[2].value).toBe('');
  });

  it('advances focus and reports the value as the user types', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ length: 4, onValueChange });
    const c = cells();
    c[0].focus();
    await user.keyboard('12');
    expect(onValueChange).toHaveBeenLastCalledWith('12');
    expect(document.activeElement).toBe(c[2]);
  });

  it('fires onComplete once when the last cell is filled', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render({ length: 3, onComplete });
    cells()[0].focus();
    await user.keyboard('123');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('123');
  });

  it('rejects characters outside the numeric filter', async () => {
    const user = userEvent.setup();
    render({ length: 4 });
    const c = cells();
    c[0].focus();
    await user.keyboard('a');
    expect(c[0].value).toBe('');
    await user.keyboard('7');
    expect(c[0].value).toBe('7');
  });

  it('keeps a filled cell when a rejected character is typed over it', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ length: 4, value: '5', onValueChange });
    const c = cells();
    c[0].focus(); // focus selects the content
    await user.keyboard('a'); // rejected in numeric mode
    expect(c[0].value).toBe('5');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('accepts letters and uppercases them in alphanumeric mode', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ length: 4, type: 'alphanumeric', uppercase: true, onValueChange });
    cells()[0].focus();
    await user.keyboard('ab');
    expect(onValueChange).toHaveBeenLastCalledWith('AB');
  });

  it('backspace clears the current cell, then walks back and clears the previous', async () => {
    const user = userEvent.setup();
    render({ length: 4, value: '12' });
    const c = cells();
    c[1].focus();
    await user.keyboard('{Backspace}'); // clears cell 1 (has value), stays
    expect(c[1].value).toBe('');
    expect(document.activeElement).toBe(c[1]);
    await user.keyboard('{Backspace}'); // cell 1 empty -> go back, clear cell 0
    expect(c[0].value).toBe('');
    expect(document.activeElement).toBe(c[0]);
  });

  it('navigates with arrow keys without changing the value', async () => {
    const user = userEvent.setup();
    render({ length: 4, value: '1234' });
    const c = cells();
    c[0].focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(document.activeElement).toBe(c[2]);
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(c[1]);
    expect(c.map((el) => el.value).join('')).toBe('1234');
  });

  it('distributes a pasted code across cells and focuses the last', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render({ length: 6, onComplete });
    const c = cells();
    c[0].focus();
    await user.paste('123456');
    expect(c.map((el) => el.value).join('')).toBe('123456');
    expect(onComplete).toHaveBeenCalledWith('123456');
  });

  it('fires onComplete again after the parent resets the value (paste retry flow)', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const props = $state<PinInputProps>({ length: 6, value: '', onComplete });
    const instance = mount(PinInput, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();

    cells()[0].focus();
    await user.paste('111111');
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Parent-side reset (wrong code → clear → try again).
    props.value = '';
    flushSync();
    expect(cells().every((el) => el.value === '')).toBe(true);

    cells()[0].focus();
    await user.paste('222222');
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(onComplete).toHaveBeenLastCalledWith('222222');
  });

  it('strips non-matching characters from a pasted string', async () => {
    const user = userEvent.setup();
    render({ length: 6 });
    const c = cells();
    c[0].focus();
    await user.paste('12-34-56');
    expect(c.map((el) => el.value).join('')).toBe('123456');
  });

  it('masks filled cells when `mask` is set', () => {
    render({ length: 4, mask: true, value: '12' });
    // masked cells render as type=password (so they carry no textbox role)
    const masked = Array.from(
      document.querySelectorAll('input[type="password"]')
    ) as HTMLInputElement[];
    expect(masked).toHaveLength(4);
    expect(masked[0].value).toBe('1');
  });

  it('does not accept input when disabled', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ length: 4, disabled: true, onValueChange });
    const inputs = Array.from(
      document.querySelectorAll('input:not([type=hidden])')
    ) as HTMLInputElement[];
    expect(inputs[0].disabled).toBe(true);
    await user.click(inputs[0]);
    await user.keyboard('1');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('exposes a hidden input carrying the value for form submission', async () => {
    const user = userEvent.setup();
    render({ length: 4, name: 'otp' });
    cells()[0].focus();
    await user.keyboard('99');
    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(hidden.name).toBe('otp');
    expect(hidden.value).toBe('99');
  });

  it('wires group + cell ARIA (labelledby, invalid, describedby)', () => {
    render({ length: 4, label: 'Verification code', error: 'Wrong code' });
    const group = screen.getByRole('group');
    const labelId = group.getAttribute('aria-labelledby');
    expect(labelId && document.getElementById(labelId)?.textContent).toBe('Verification code');
    const c = cells();
    expect(c[0].getAttribute('aria-invalid')).toBe('true');
    const describedBy = c[0].getAttribute('aria-describedby');
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe('Wrong code');
  });

  // `required` reached only the label asterisk (through the variant props), so a
  // screen-reader user was never told the field was mandatory. Nine of the
  // eleven components in the form family pass it to the element; these two did
  // not. It belongs on the cells, not on the `role="group"` wrapper — ARIA does
  // not allow `aria-required` there, which is the defect #209 describes.
  it('tells assistive tech that a required field is required', () => {
    render({ length: 4, required: true });
    expect(cells().map((c) => c.getAttribute('aria-required'))).toEqual([
      'true',
      'true',
      'true',
      'true'
    ]);
  });

  it('says nothing about requiredness when the field is optional', () => {
    render({ length: 4 });
    expect(cells().every((c) => c.getAttribute('aria-required') === null)).toBe(true);
  });

  // COMPONENT-API-CONVENTIONS § restProps ordering. PinInput took no restProps
  // at all, so a consumer could neither hand it a `data-*` hook nor an external
  // description — 63 of the package's 74 components did.
  it('passes an unmodelled attribute through to the root', () => {
    render({ length: 4, 'data-testid': 'code-field' } as Partial<PinInputProps>);
    expect(document.querySelector('[data-testid="code-field"]')).not.toBeNull();
  });

  // Regression guard, not evidence: with no restProps at all this was green too,
  // because the contradicting attribute never arrived. It holds the spread order
  // if someone later moves `{...restProps}` after the component's attributes.
  it('keeps its own state when restProps would contradict it', () => {
    // Spread-first means a caller cannot cancel state the component owns. Both
    // halves matter: the cells stay invalid, and the group stays disabled.
    render({
      length: 4,
      error: 'Wrong code',
      disabled: true,
      'aria-disabled': 'false'
    } as Partial<PinInputProps>);

    const group = document.querySelector('[role="group"]');
    expect(group?.getAttribute('aria-disabled')).toBe('true');
    expect(cells()[0].getAttribute('aria-invalid')).toBe('true');
  });

  it('appends a consumer aria-describedby after its own message id', () => {
    render({
      length: 4,
      error: 'Wrong code',
      'aria-describedby': 'outside-hint'
    } as Partial<PinInputProps>);

    const described = cells()[0].getAttribute('aria-describedby') ?? '';
    const parts = described.split(/\s+/).filter(Boolean);
    expect(parts).toHaveLength(2);
    // Internal first, the consumer's last — an external hint adds to the
    // description rather than replacing it.
    expect(parts[1]).toBe('outside-hint');
    expect(parts[0]).not.toBe('outside-hint');
  });

  // ── focus() ── the retry after a rejected code ──────────────────────────

  function mountWith(props: PinInputProps) {
    const instance = mount(PinInput, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
    return instance;
  }

  it('focus() returns the caret to the first cell in the same tick as the clear', async () => {
    const user = userEvent.setup();
    const props = $state<PinInputProps>({ length: 6, value: '' });
    const instance = mountWith(props);
    cells()[0].focus();
    await user.paste('123456');
    expect(document.activeElement).toBe(cells()[5]);

    // The consumer clears and re-focuses synchronously: no effect has re-seeded
    // the cells from the cleared value yet, so a lookup over the cells would
    // still see the rejected code and land on the last cell.
    props.value = '';
    instance.focus();
    expect(document.activeElement).toBe(cells()[0]);
    flushSync();
    expect(cells().every((el) => el.value === '')).toBe(true);
    expect(document.activeElement).toBe(cells()[0]);
  });

  it('focus() lands on the first empty cell of a partial value, on the last of a full one', () => {
    const props = $state<PinInputProps>({ length: 4, value: '12' });
    const instance = mountWith(props);
    instance.focus();
    expect(document.activeElement).toBe(cells()[2]);
    props.value = '1234';
    instance.focus();
    expect(document.activeElement).toBe(cells()[3]);
  });

  // The spy is the assertion: jsdom refuses to focus a disabled input on its
  // own, so `activeElement` alone would be green without the guard.
  it('focus() moves nothing while disabled', () => {
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus');
    try {
      const instance = mountWith({ length: 4, disabled: true });
      instance.focus();
      expect(focusSpy).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(document.body);
    } finally {
      focusSpy.mockRestore();
    }
  });

  it('focus() lands on the last cell of a full read-only row — the cells stay focusable', () => {
    const instance = mountWith({ length: 4, value: '1234', readonly: true });
    instance.focus();
    expect(document.activeElement).toBe(cells()[3]);
  });

  it('focus() does not throw without a cell to focus — zero cells, or after unmount', () => {
    const empty = mount(PinInput, { target: document.body, props: { length: 0 } });
    flushSync();
    expect(() => empty.focus()).not.toThrow();
    unmount(empty);

    const gone = mount(PinInput, { target: document.body, props: { length: 4 } });
    flushSync();
    unmount(gone);
    expect(() => gone.focus()).not.toThrow();
  });

  it('a focus() issued from inside onComplete wins over the paste auto-advance', async () => {
    const user = userEvent.setup();
    const props = $state<PinInputProps>({ length: 6, value: '' });
    props.onComplete = () => {
      props.value = '';
      instance.focus();
    };
    const instance = mountWith(props);
    cells()[0].focus();
    await user.paste('123456');
    expect(document.activeElement).toBe(cells()[0]);
    expect(cells().every((el) => el.value === '')).toBe(true);
  });

  it('a focus() issued from inside onComplete wins over the typing auto-advance', async () => {
    const user = userEvent.setup();
    const props = $state<PinInputProps>({ length: 4, value: '' });
    props.onComplete = () => {
      props.value = '';
      instance.focus();
    };
    const instance = mountWith(props);
    // Leave cell 1 for last, so the completing keystroke is one that auto-advances.
    cells()[0].focus();
    await user.keyboard('1');
    cells()[2].focus();
    await user.keyboard('34');
    cells()[1].focus();
    await user.keyboard('2');
    expect(document.activeElement).toBe(cells()[0]);
    expect(cells().every((el) => el.value === '')).toBe(true);
  });

  it('autoFocus focuses a read-only row on mount', () => {
    mountWith({ length: 4, value: '1234', readonly: true, autoFocus: true });
    expect(document.activeElement).toBe(cells()[3]);
  });

  it('autoFocus does not reach for a disabled row', () => {
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus');
    try {
      mountWith({ length: 4, disabled: true, autoFocus: true });
      expect(focusSpy).not.toHaveBeenCalled();
    } finally {
      focusSpy.mockRestore();
    }
  });

  it('autoFocus runs again whenever it turns true', () => {
    const props = $state<PinInputProps>({ length: 4, value: '12', autoFocus: false });
    mountWith(props);
    expect(document.activeElement).toBe(document.body);
    props.autoFocus = true;
    flushSync();
    expect(document.activeElement).toBe(cells()[2]);

    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    elsewhere.focus();
    props.autoFocus = false;
    flushSync();
    expect(document.activeElement).toBe(elsewhere);
    props.autoFocus = true;
    flushSync();
    expect(document.activeElement).toBe(cells()[2]);
  });

  it('autoFocus focuses the first empty cell on mount, and no later edit moves it again', () => {
    const props = $state<PinInputProps>({ length: 4, value: '12', autoFocus: true });
    mountWith(props);
    expect(document.activeElement).toBe(cells()[2]);

    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    elsewhere.focus();
    props.value = '1';
    flushSync();
    props.disabled = true;
    flushSync();
    props.disabled = false;
    flushSync();
    expect(document.activeElement).toBe(elsewhere);
  });

  // ── length changes ── the buffer follows the cell count ─────────────────

  it('takes input in the cells a grown `length` adds while the value stays the same', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const props = $state<PinInputProps>({ length: 4, value: '1234', name: 'otp', onComplete });
    mountWith(props);
    props.length = 6;
    flushSync();
    expect(cells()).toHaveLength(6);

    cells()[4].focus();
    await user.keyboard('56');
    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(hidden.value).toBe('123456');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('123456');
  });

  it('walks back from an empty trailing cell a grown `length` adds', async () => {
    const user = userEvent.setup();
    const props = $state<PinInputProps>({ length: 4, value: '12', name: 'otp' });
    mountWith(props);
    props.length = 6;
    flushSync();

    cells()[5].focus();
    await user.keyboard('{Backspace}');
    expect(document.activeElement).toBe(cells()[4]);
    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(hidden.value).toBe('12');
  });

  it('completes at a shrunk `length` while the value stays the same', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const props = $state<PinInputProps>({ length: 6, value: '12', onComplete });
    mountWith(props);
    props.length = 4;
    flushSync();

    cells()[2].focus();
    await user.keyboard('34');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('1234');
  });
});
