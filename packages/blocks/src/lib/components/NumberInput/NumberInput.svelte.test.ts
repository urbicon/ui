// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage, restoreStorage } from '../../../../../../scripts/vitest-storage';
import type { NumberInputProps } from './index';
import NumberInput from './NumberInput.svelte';

// Interaction layer for NumberInput: stepper buttons, Arrow-key + wheel
// increment, min/max clamping, decimal-step float safety. Built on Input, so
// this also guards that Input actually forwards the numeric handlers. Same DOM
// stack as the other component tests (native mount, @testing-library/dom).

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(props: Partial<NumberInputProps> = {}) {
  const instance = mount(NumberInput, { target: document.body, props: props as NumberInputProps });
  dispose = () => unmount(instance);
  flushSync();
}

const spin = () => screen.getByRole('spinbutton') as HTMLInputElement;
// The stepper buttons are aria-hidden (the spinbutton owns a11y), so query the DOM.
const steppers = () => Array.from(document.querySelectorAll('button')) as HTMLButtonElement[];

describe('NumberInput', () => {
  it('exposes spinbutton semantics with value/min/max', () => {
    render({ value: 5, min: 0, max: 10 });
    expect(spin().getAttribute('aria-valuenow')).toBe('5');
    expect(spin().getAttribute('aria-valuemin')).toBe('0');
    expect(spin().getAttribute('aria-valuemax')).toBe('10');
  });

  it('steps up and down by step via the stepper buttons', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: 5, step: 2, onValueChange });
    const [up, down] = steppers();

    await user.click(up);
    expect(onValueChange).toHaveBeenLastCalledWith(7);
    await user.click(down);
    expect(onValueChange).toHaveBeenLastCalledWith(5);
  });

  it('disables the up stepper at max', () => {
    render({ value: 10, min: 0, max: 10, step: 1 });
    const [up, down] = steppers();
    expect(up.disabled).toBe(true);
    expect(down.disabled).toBe(false);
  });

  it('steps with ArrowUp / ArrowDown (Input forwards onkeydown)', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: 3, step: 1, onValueChange });

    spin().focus();
    await user.keyboard('{ArrowUp}');
    expect(onValueChange).toHaveBeenLastCalledWith(4);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(onValueChange).toHaveBeenLastCalledWith(2);
  });

  it('rounds a decimal step to the step scale (no float drift)', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: 0.1, step: 0.2, onValueChange });

    await user.click(steppers()[0]);
    expect(onValueChange).toHaveBeenLastCalledWith(0.3); // not 0.30000000000000004
  });

  it('clamps typed input to max on blur', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: null, min: 0, max: 100, onValueChange });

    const input = spin();
    await user.type(input, '250');
    expect(onValueChange).toHaveBeenLastCalledWith(250); // raw while typing
    await user.tab();
    flushSync();
    expect(onValueChange).toHaveBeenLastCalledWith(100); // clamped on blur
    expect(input.value).toBe('100');
  });

  it('accepts a comma as the decimal separator', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: null, onValueChange });

    await user.type(spin(), '1,5');
    expect(onValueChange).toHaveBeenLastCalledWith(1.5);
  });

  it('keeps the stepper clickable (pointer-events re-enabled inside Input decoration)', () => {
    // Input renders a right-side snippet in a `pointer-events-none` decoration
    // container, so the stepper wrapper must re-enable pointer events or the
    // buttons are dead to mouse in a real browser. jsdom can't observe the
    // computed value, so assert the class that restores it; real clickability is
    // an e2e concern.
    render({ value: 1 });
    expect(steppers()[0].parentElement?.classList.contains('pointer-events-auto')).toBe(true);
  });

  it('shows a pointer on the stepper buttons, and none once one is disabled', () => {
    // Tailwind 4's preflight leaves a <button> on the default arrow. A disabled
    // stepper drops pointer events, so the hover — and the cursor — fall
    // through to the stepper column underneath.
    render({ value: 10, max: 10 });
    const [up, down] = steppers();
    expect(down.classList.contains('cursor-pointer')).toBe(true);
    expect(up.disabled).toBe(true);
    expect(up.classList.contains('disabled:pointer-events-none')).toBe(true);
  });

  it('lands on the near bound when stepping from empty', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: null, min: 5, max: 9, step: 1, onValueChange });

    await user.click(steppers()[0]); // ↑ from empty → min, not min + step
    expect(onValueChange).toHaveBeenLastCalledWith(5);
  });

  it('lands on max when stepping down from empty', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: null, min: 5, max: 9, step: 1, onValueChange });

    await user.click(steppers()[1]); // ↓ from empty → max
    expect(onValueChange).toHaveBeenLastCalledWith(9);
  });

  it('does not step a readonly field via Arrow keys', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: 5, step: 1, readonly: true, onValueChange });

    spin().focus();
    await user.keyboard('{ArrowUp}');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('formats to fixed precision', () => {
    render({ value: 1.5, precision: 2 });
    expect(spin().value).toBe('1.50');
  });

  it('rounds a sub-decimal (exponential) step on its own scale', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render({ value: 0, step: 1e-7, onValueChange });

    await user.click(steppers()[0]);
    // decimalsOf must read the exponent (1e-7 stringifies without a literal '.')
    // or the value rounds down to 0 decimals and the step is swallowed.
    expect(onValueChange).toHaveBeenLastCalledWith(1e-7);
  });
});

// COMPONENT-API-CONVENTIONS § Common props. The rest travels through Input to
// its `<input>`, the house route for a single-control field; NumberInput's own
// attributes go after it, and the handlers it attaches compose with a
// consumer's (internal first) instead of replacing them.
describe('NumberInput (restProps)', () => {
  it('passes an unmodelled attribute through to the input', () => {
    render({ 'data-testid': 'qty', autocomplete: 'off' });
    expect(spin().getAttribute('data-testid')).toBe('qty');
    expect(spin().getAttribute('autocomplete')).toBe('off');
  });

  it('keeps its own spinbutton state against a contradicting consumer', () => {
    render({
      value: 5,
      error: 'Too many',
      role: 'textbox',
      'aria-valuenow': 99,
      'aria-invalid': 'false'
    });
    const field = screen.getByRole('spinbutton') as HTMLInputElement;
    expect(field.getAttribute('aria-valuenow')).toBe('5');
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps `class` on the field wrapper, not on the input', () => {
    render({ class: 'w-24' });
    expect(spin().classList.contains('w-24')).toBe(false);
    expect(spin().closest('.w-24')).not.toBeNull();
  });

  it('runs a consumer onkeydown after its own Arrow stepping', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const seen: boolean[] = [];
    render({
      value: 5,
      onValueChange,
      onkeydown: (event) => seen.push(event.defaultPrevented)
    });

    spin().focus();
    await user.keyboard('{ArrowUp}');

    expect(onValueChange).toHaveBeenLastCalledWith(6);
    // The step had already claimed the key when the consumer's handler ran.
    expect(seen).toEqual([true]);
  });

  it('runs a consumer oninput and still parses the typed value', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const oninput = vi.fn();
    render({ onValueChange, oninput });

    await user.type(spin(), '7');

    expect(oninput).toHaveBeenCalledOnce();
    expect(onValueChange).toHaveBeenLastCalledWith(7);
  });

  it('runs consumer onfocus/onblur and still clamps on blur', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onfocus = vi.fn();
    const onblur = vi.fn();
    render({ max: 10, onValueChange, onfocus, onblur });

    await user.type(spin(), '42');
    await user.tab();

    expect(onfocus).toHaveBeenCalledOnce();
    expect(onblur).toHaveBeenCalledOnce();
    expect(onValueChange).toHaveBeenLastCalledWith(10);
  });

  it('runs a consumer onwheel and still steps a focused field', () => {
    const onValueChange = vi.fn();
    const onwheel = vi.fn();
    render({ value: 5, onValueChange, onwheel });

    // Focus first: the wheel steers only a focused field, and that state is set
    // by NumberInput's own onfocus — composing must not lose it.
    spin().focus();
    spin().dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true, cancelable: true }));
    flushSync();

    expect(onwheel).toHaveBeenCalledOnce();
    expect(onValueChange).toHaveBeenLastCalledWith(6);
  });
});

describe('NumberInput (keystrokes that leave the default text)', () => {
  // The text field's default text is the number formatted, not the text
  // typed, and it follows the number only at Svelte's next flush, which async
  // work pending above the field defers. A keystroke that leaves the default
  // text in the field is still a keystroke, not a form reset.
  it('takes a second keystroke that comes before the flush', async () => {
    const onValueChange = vi.fn();
    render({ value: 5, name: 'qty', onValueChange });

    spin().value = '51';
    fireEvent.input(spin());
    spin().value = '5';
    fireEvent.input(spin());
    for (let turn = 0; turn < 2; turn++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
    }

    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(spin().value).toBe('5');
    expect(spin().getAttribute('aria-valuenow')).toBe('5');
    expect(hidden.value).toBe('5');
    expect(onValueChange).toHaveBeenLastCalledWith(5);
  });

  it('takes a Backspace back to the text the precision formats to', async () => {
    const user = userEvent.setup();
    render({ value: null, precision: 2, name: 'qty' });

    await user.type(spin(), '1.234');
    await user.keyboard('{Backspace}');
    flushSync();

    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(spin().value).toBe('1.23');
    expect(spin().getAttribute('aria-valuenow')).toBe('1.23');
    expect(hidden.value).toBe('1.23');
  });
});

describe('NumberInput (writes that are not keystrokes)', () => {
  // A restored `persistKey` entry and a form reset write the bound text without
  // an `input` event. A restored entry moves the number with the text; a reset
  // writes the number's own text back and keeps it. Either way the field shows
  // the number it submits.
  afterEach(() => {
    // Unmounting flushes a pending save into the installed storage.
    dispose?.();
    dispose = undefined;
    vi.useRealTimers();
    restoreStorage();
  });

  it('moves the number with a restored entry, not only the text', () => {
    vi.useFakeTimers();
    const storage = installMemoryStorage('localStorage', { urbicon_qty_v1: '"7"' });
    const onValueChange = vi.fn();
    render({ persistKey: 'qty', value: 5, name: 'qty', onValueChange });

    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(spin().value).toBe('7');
    expect(spin().getAttribute('aria-valuenow')).toBe('7');
    expect(hidden.value).toBe('7');
    expect(onValueChange).toHaveBeenLastCalledWith(7);

    // The stepper steps from the restored number, and that is what is stored.
    fireEvent.click(steppers()[0]);
    flushSync();
    vi.advanceTimersByTime(1000);
    expect(spin().value).toBe('8');
    expect(storage.getItem('urbicon_qty_v1')).toBe('"8"');
  });

  it('keeps the number through a form reset', async () => {
    const form = document.createElement('form');
    document.body.append(form);
    const onValueChange = vi.fn();
    const instance = mount(NumberInput, {
      target: form,
      props: { value: 5, name: 'qty', onValueChange } as NumberInputProps
    });
    dispose = () => unmount(instance);
    flushSync();

    spin().value = '012';
    fireEvent.input(spin());
    flushSync();
    expect(onValueChange).toHaveBeenLastCalledWith(12);

    form.reset();
    // Svelte reads the reset text back a microtask after the event and checks
    // the field a tick later, a task in async mode.
    for (let turn = 0; turn < 2; turn++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
    }

    // The text the user typed goes, as a native field's would; the number stays.
    const hidden = document.querySelector('input[type="hidden"]') as HTMLInputElement;
    expect(spin().value).toBe('12');
    expect(spin().getAttribute('aria-valuenow')).toBe('12');
    expect(hidden.value).toBe('12');
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });
});

describe('NumberInput (text that is typed, and what is posted for it)', () => {
  function renderInForm(props: Partial<NumberInputProps> = {}) {
    const form = document.createElement('form');
    document.body.append(form);
    const instance = mount(NumberInput, {
      target: form,
      props: { name: 'qty', ...props } as NumberInputProps
    });
    dispose = () => unmount(instance);
    flushSync();
    return form;
  }
  const posted = (form: HTMLFormElement) => new FormData(form).get('qty');

  it.each([
    ['1.234,50', '1234.5'],
    ['1,234.50', '1234.5'],
    ['−5', '-5']
  ])('takes %s for the number it spells, typed or pasted', async (text, number) => {
    const user = userEvent.setup();
    const form = renderInForm();
    await user.type(spin(), text);
    expect(posted(form)).toBe(number);
    await user.clear(spin());
    expect(posted(form)).toBe('');
    await user.paste(text);
    expect(posted(form)).toBe(number);
    await user.tab();
    expect(spin().value).toBe(number);
    expect(form.checkValidity()).toBe(true);
  });

  it('keeps text that is no number, says so, and holds the submit back', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const form = renderInForm({ value: 5, onValueChange });

    await user.clear(spin());
    await user.type(spin(), '1.23,45');
    // Not the 1.23 it spelled on the way.
    expect(onValueChange).toHaveBeenLastCalledWith(null);
    expect(posted(form)).toBe('');
    expect(form.checkValidity()).toBe(false);
    // Said once the field is left: a `-5` starts out as text that is no number.
    expect(spin().getAttribute('aria-invalid')).toBeNull();

    await user.tab();
    expect(spin().value).toBe('1.23,45');
    expect(spin().getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain('Invalid number');

    await user.clear(spin());
    await user.type(spin(), '7');
    expect(document.body.textContent).not.toContain('Invalid number');
    expect(form.checkValidity()).toBe(true);
    expect(posted(form)).toBe('7');
  });

  it('drops text that is no number when the form is reset', async () => {
    const user = userEvent.setup();
    const form = renderInForm({ value: 5 });
    await user.type(spin(), 'x9');
    await user.tab();
    expect(form.checkValidity()).toBe(false);

    form.reset();
    for (let turn = 0; turn < 2; turn++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
    }
    expect(spin().value).toBe('');
    expect(form.checkValidity()).toBe(true);
    expect(document.body.textContent).not.toContain('Invalid number');
  });

  it('drops text that is no number when a value is set', async () => {
    const user = userEvent.setup();
    const props = $state<NumberInputProps>({ value: 5, name: 'qty' });
    const form = document.createElement('form');
    document.body.append(form);
    const instance = mount(NumberInput, { target: form, props });
    dispose = () => unmount(instance);
    flushSync();
    await user.type(spin(), 'x9');
    await user.tab();
    expect(form.checkValidity()).toBe(false);

    props.value = 8;
    flushSync();
    expect(spin().value).toBe('8');
    expect(form.checkValidity()).toBe(true);
    expect(posted(form)).toBe('8');
    expect(document.body.textContent).not.toContain('Invalid number');
  });

  it('keeps its number through a reset of a form it only names', async () => {
    const form = document.createElement('form');
    form.id = 'elsewhere';
    document.body.append(form);
    const onValueChange = vi.fn();
    render({ value: 1.005, precision: 2, name: 'qty', form: 'elsewhere', onValueChange });

    form.reset();
    for (let turn = 0; turn < 2; turn++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
    }
    // The default text says 1.00 (`toFixed`); that is not the number held.
    expect(onValueChange).not.toHaveBeenCalled();
    expect(posted(form)).toBe('1.005');
  });

  it('lets an explicit error stand over its own message', async () => {
    const user = userEvent.setup();
    renderInForm({ error: 'Too much' });
    await user.type(spin(), 'x');
    await user.tab();
    expect(document.body.textContent).toContain('Too much');
    expect(document.body.textContent).not.toContain('Invalid number');
  });

  it('clamps and rounds on Enter, which submits without a blur', async () => {
    const user = userEvent.setup();
    const form = renderInForm({ max: 100, precision: 2 });
    await user.type(spin(), '150.559');
    expect(posted(form)).toBe('150.559');
    fireEvent.keyDown(spin(), { key: 'Enter' });
    flushSync();
    expect(posted(form)).toBe('100');
    expect(spin().value).toBe('100.00');
  });

  it('has the number in the form when a handler submits on the same Enter', async () => {
    const user = userEvent.setup();
    const form = renderInForm({ max: 100 });
    let sent: unknown;
    form.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') sent = posted(form);
    });
    await user.type(spin(), '150{Enter}');
    expect(sent).toBe('100');
  });

  // `-` and `.` spell no number yet, so the parent hears `null` on the way.
  it.each(['-5', '.75', '1 234,5'])(
    'keeps typing whole when the parent answers null with a number: %s',
    async (text) => {
      const expected = { '-5': -5, '.75': 0.75, '1 234,5': 1234.5 }[text];
      const props = $state<NumberInputProps>({ value: 5 });
      props.onValueChange = (next) => {
        props.value = next ?? 0;
      };
      const instance = mount(NumberInput, { target: document.body, props });
      dispose = () => unmount(instance);
      flushSync();
      const user = userEvent.setup();
      await user.type(spin(), text, { initialSelectionStart: 0, initialSelectionEnd: 1 });
      expect(spin().value).toBe(text);
      expect(props.value).toBe(expected);
    }
  );

  it('does not settle a number the code has set over a typed text', async () => {
    const user = userEvent.setup();
    const props = $state<NumberInputProps>({ max: 100 });
    const instance = mount(NumberInput, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
    await user.type(spin(), 'abc');
    await user.tab();
    props.value = 500;
    flushSync();
    await user.click(spin());
    await user.tab();
    expect(props.value).toBe(500);
    expect(spin().value).toBe('500');
  });

  it('leaves the number alone when it is only tabbed through', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const form = renderInForm({ value: 12.345, max: 10, precision: 2, onValueChange });
    await user.tab();
    expect(document.activeElement).toBe(spin());
    await user.tab();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(posted(form)).toBe('12.345');
  });
});
