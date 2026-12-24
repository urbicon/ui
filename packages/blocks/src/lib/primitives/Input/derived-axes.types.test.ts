import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import type { CalendarProps } from '#lib/components/Calendar/index.js';
import type { CompositionBarProps } from '#lib/components/CompositionBar/index.js';
import type { CopyButtonProps } from '#lib/components/CopyButton/index.js';
import type { CurrencyInputProps } from '#lib/components/CurrencyInput/index.js';
import type { LocaleSwitcherProps } from '#lib/components/LocaleSwitcher/index.js';
import type { NumberInputProps } from '#lib/components/NumberInput/index.js';
import type { PinInputProps } from '#lib/components/PinInput/index.js';
import type { TimeInputProps } from '#lib/components/TimeInput/index.js';
import type { AccordionProps } from '#lib/primitives/Accordion/index.js';
import type { ButtonProps } from '#lib/primitives/Button/index.js';
import type { SelectProps } from '#lib/primitives/Select/index.js';
import type { SliderProps } from '#lib/primitives/Slider/index.js';
import type { StepperProps } from '#lib/primitives/Stepper/index.js';
import type { TextareaProps } from '#lib/primitives/Textarea/index.js';
import type { InputProps } from './index';

const children = createRawSnippet(() => ({ render: () => '<div></div>' }));

// Compile-time contract: an axis a field computes for itself is not a prop of
// any props type built on it. The assertions live in the type positions; the
// single runtime expect only keeps vitest satisfied.
describe('derived tv() axes stay out of the props types', () => {
  it('rejects them where a caller would pass them', () => {
    const rejected = [
      // @ts-expect-error computed from the icon snippets and the clear button
      { hasLeftIcon: true } satisfies InputProps,
      // @ts-expect-error computed from the icon snippets and the clear button
      { hasRightIcon: true } satisfies InputProps,
      // @ts-expect-error set per icon container
      { iconPosition: 'right' } satisfies InputProps,
      // @ts-expect-error follows from `error`
      { messageType: 'error' } satisfies InputProps,
      // @ts-expect-error the wrapper inherits Input's type
      { hasRightIcon: true } satisfies NumberInputProps,
      // @ts-expect-error the wrapper inherits Input's type
      { iconPosition: 'left' } satisfies CurrencyInputProps,
      // @ts-expect-error follows from `error`
      { messageType: 'error' } satisfies SelectProps,
      // @ts-expect-error the wrapper inherits Select's type
      { messageType: 'error' } satisfies LocaleSwitcherProps,
      // @ts-expect-error follows from `error`
      { messageType: 'error' } satisfies TextareaProps,
      // @ts-expect-error follows from `error`
      { messageType: 'error' } satisfies PinInputProps,
      // @ts-expect-error follows from `error`
      { messageType: 'error' } satisfies TimeInputProps,
      // @ts-expect-error follows from `error`
      { messageType: 'error' } satisfies SliderProps,
      // @ts-expect-error follows from which items are open
      { children, expanded: true } satisfies AccordionProps,
      // @ts-expect-error set where a step draws its "optional" note
      { children, optionalNote: true } satisfies StepperProps,
      // @ts-expect-error follows from the view switcher
      { stacksOnNarrow: true } satisfies CalendarProps,
      // @ts-expect-error a prop of CalendarHeader, not of Calendar
      { showToday: false } satisfies CalendarProps,
      // @ts-expect-error set per navigation button
      { navPlacement: 'next' } satisfies CalendarProps,
      // @ts-expect-error follows from each item's `intent`
      { items: [], fill: 'primary' } satisfies CompositionBarProps,
      // @ts-expect-error follows from the hovered segment
      { items: [], dimmed: true } satisfies CompositionBarProps,
      // @ts-expect-error follows from the ButtonGroup around it
      { buttonGroupConnected: true } satisfies ButtonProps
    ];

    // The axes a wrapper forwards stay props, redeclared with their own default.
    const forwarded = [
      {
        size: 'sm',
        tier: 'commit',
        variant: 'filled',
        intent: 'danger'
      } satisfies NumberInputProps,
      {
        size: 'sm',
        tier: 'commit',
        variant: 'filled',
        intent: 'danger'
      } satisfies CurrencyInputProps,
      { tier: 'commit' } satisfies LocaleSwitcherProps,
      { value: 'x', variant: 'filled', intent: 'danger', tier: 'modify' } satisfies CopyButtonProps
    ];

    expect([rejected, forwarded]).toBeDefined();
  });
});
