<script lang="ts">
  import { flushSync } from 'svelte';
  import { useBlocksI18n } from '#lib';
  import ChevronDownIconDefault from '#lib/icons/ChevronDownIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import { Input } from '#lib/primitives/Input/index.js';
  import { getBlocksConfig, useThemeProps } from '#lib/provider/index.js';
  import { setWrapperCascade } from '#lib/provider/wrapper-cascade.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { decimalsOf } from '#lib/utils/decimals.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { getTierContext } from '#lib/utils/tier-context.js';
  import type { NumberInputProps } from './index';
  import { type NumberInputSlots, numberInputVariants } from './numberinput.variants';
  import { readNumber } from './read-number';

  const bt = useBlocksI18n();

  const ChevronIcon = resolveIcon('chevronDown', ChevronDownIconDefault);

  const theme = useThemeProps('NumberInput', () => preset);

  let {
    // Out of the forwarded bag, each for its own reason: `preset` because it
    // must resolve under this name rather than Input's (see below),
    // `slotClasses` because it is the strongest rung of that same cascade, and
    // `unstyled` because the stepper below is this component's own markup and
    // has to obey it too. `preset` leads: the theme reads below read it.
    preset,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    // Resolved under this name and handed to Input as its own props; where
    // this name sets nothing they stay `undefined`, and Input resolves its own.
    variant = theme.variant,
    size = theme.size,
    intent = theme.intent,
    tier,
    value = $bindable(null),
    min,
    max,
    step = 1,
    precision,
    hideStepper = false,
    disabled = false,
    readonly = false,
    name: nameProp,
    // Out of the bag for the hidden input, which is the one that posts.
    form,
    field,
    error: errorProp,
    onValueChange,
    rightIcon: userRightIcon,
    // Out of the bag too, so the handlers below run them after their own
    // instead of replacing them.
    onfocus: onfocusProp,
    onblur: onblurProp,
    onkeydown: onkeydownProp,
    onwheel: onwheelProp,
    ...restProps
  }: NumberInputProps = $props();

  const blocksConfig = getBlocksConfig();
  // Instance, then a Toolbar's TierContext, then this name's theme — the order
  // Input applies to its own tier; what is left unset Input resolves itself.
  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier);
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  // Handed down rather than resolved here, and not forwarded as `preset`:
  // inside Input the name would be `Input`, so a preset written for the number
  // field would style every text field under the provider too. Input resolves
  // it against its own variant props, which is where the axes a rule may key on
  // actually are.
  //
  // One record for two element sets: Input reads the keys of its own slots off
  // it, `slot()` below reads `numberInputVariants`'s two. `numberInputVariants`
  // declares no axes of its own, so the condition object is Input's set — which
  // is also the only set a caller of a number field has words for.
  const cascade = setWrapperCascade('NumberInput', {
    get preset() {
      return preset;
    },
    get slotClasses() {
      return slotClassesProp;
    }
  });

  const styles = $derived(unstyled ? undefined : numberInputVariants());

  function slot(slotName: NumberInputSlots): string {
    // Reached only from the `stepper` snippet, which Input renders as its
    // `rightIcon` — so Input has run and published by the time this is called.
    const overrides = cascade.resolved()[slotName] ?? '';
    return styles?.[slotName]({ class: overrides }) ?? overrides;
  }

  // What the hidden input posts and the remote field's `set()` receives: only a
  // real number, since `NaN` would post the string "NaN".
  const posted = $derived(value != null && Number.isFinite(value) ? value : undefined);
  const remote = useRemoteField(
    'NumberInput',
    () => ({ field, type: 'number', name: nameProp }),
    () => posted,
    { change: 'leave' }
  );
  const name = $derived(remote.name);

  // Tracks focus so the wheel handler only steers a focused field (scrolling the
  // page over an unfocused one must not change it). Set by the input's focus/blur.
  let focused = $state(false);

  // Display mirrors `value` (derived) but is overridden with the raw text while
  // typing, so intermediate states — a trailing separator, a lone leading `-` —
  // survive until blur. Same override pattern as CurrencyInput.
  const formatted = $derived(value == null ? '' : formatNumber(value));
  let display = $derived(formatted);

  // Text that spells no number holds none: `value` is `null` under it, so the
  // number typed before it is not posted, and the submit is blocked, as a native
  // number input does with `badInput`. The message waits until the field is left
  // or submitted, because every `-5` starts out as a lone `-`.
  const unreadable = $derived(readNumber(display) === undefined);
  let left = $state(false);
  const parseError = $derived(unreadable ? bt('numberInput.invalidNumber') : undefined);
  // It outranks the field's issue, which is about what was last validated.
  const error = $derived(errorProp ?? (left ? parseError : undefined) ?? remote.issue);

  function reportUnreadable(node: HTMLInputElement) {
    node.setCustomValidity(parseError ?? '');
  }

  // The text as it was last typed, until it is settled. Leaving a field that was
  // only tabbed through, or whose text your code has replaced since, must not
  // write a clamped or rounded number.
  let typed: string | undefined;

  // `formatted` is also the text field's default text, which a form reset (Kit's
  // after a successful remote form submit) restores, so the reset keeps the
  // number, in an edit form too. Svelte's binding then writes that default text
  // back into `acceptText`.
  let textEl: HTMLInputElement | undefined;
  const holdTextEl = (node: HTMLInputElement) => {
    textEl = node;
    return () => {
      textEl = undefined;
    };
  };
  const formReset = useFormReset(() => textEl);

  function roundTo(v: number, decimals: number): number {
    const factor = 10 ** decimals;
    return Math.round(v * factor) / factor;
  }

  function formatNumber(v: number): string {
    return precision != null ? v.toFixed(precision) : String(v);
  }

  function clampValue(v: number | null): number | null {
    if (v == null) return null;
    let r = v;
    if (min != null && r < min) r = min;
    if (max != null && r > max) r = max;
    if (precision != null) r = roundTo(r, precision);
    return r;
  }

  function commit(next: number | null) {
    if (next !== value) {
      value = next;
      onValueChange?.(next);
      remote.edited();
    }
    display = next == null ? '' : formatNumber(next);
    typed = undefined;
    left = false;
  }

  // The typed text is final: the field is left, or Enter submits its form, which
  // blurs nothing. The number is clamped then, and text that is none says so.
  function settle() {
    if (display !== typed) return;
    if (unreadable) left = true;
    else commit(clampValue(value));
  }

  function stepBy(dir: 1 | -1) {
    if (disabled || readonly) return;
    // Round on the step's own scale so 0.1 + 0.2 lands on 0.3, not 0.30000000004.
    const decimals = precision ?? decimalsOf(step);
    // From an empty field, the first step lands *on* the near bound (min for ↑,
    // max for ↓) when one is set, instead of overshooting it by a full step.
    if (value == null) {
      const bound = dir === 1 ? min : max;
      commit(clampValue(roundTo(bound ?? dir * step, decimals)));
      return;
    }
    commit(clampValue(roundTo(value + dir * step, decimals)));
  }

  // Every write to the field's text, a keystroke or not: Input restoring a
  // `persistKey` entry writes the bound text without an `input` event.
  //
  // Once per write. By a second call for the same text the parent may have
  // answered the first with a number of its own, which would replace the text
  // while it is being typed.
  //
  // A write while a form reset is in flight is the reset's, and the number it
  // spells is already held, unless the form's `onreset` set another one, which
  // the default text Svelte reads back can still predate. Either way the
  // number stays as it is and shows formatted.
  function acceptText(raw: string) {
    left = false;
    if (formReset.resetting()) {
      display = formatted;
      typed = undefined;
      return;
    }
    typed = raw;
    const parsed = readNumber(raw) ?? null;
    if (parsed !== value) {
      value = parsed;
      onValueChange?.(parsed);
      remote.edited();
    }
    display = raw; // keep the raw text; clamp/format happens on blur
  }

  function handleFocus() {
    focused = true;
  }

  function handleBlur() {
    focused = false;
    settle();
  }

  function handleKeydown(event: KeyboardEvent) {
    // Bail before preventDefault so a disabled/readonly field keeps native caret
    // motion (ArrowUp/Down jump to start/end) instead of swallowing the keys.
    if (disabled || readonly) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      stepBy(1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      stepBy(-1);
    } else if (event.key === 'Enter' && !event.isComposing) {
      settle();
      // A handler further up may submit the form in this very event
      // (Cmd+Enter), before Svelte would write the number into it.
      flushSync();
    }
  }

  function handleWheel(event: WheelEvent) {
    // Only steer the value when the field is focused, so scrolling the page with
    // the pointer over an unfocused field doesn't silently change it. Bail on
    // disabled/readonly before preventDefault so page scroll isn't blocked either.
    if (disabled || readonly || !focused) return;
    event.preventDefault();
    stepBy(event.deltaY < 0 ? 1 : -1);
  }

  const atMin = $derived(min != null && value != null && value <= min);
  const atMax = $derived(max != null && value != null && value >= max);
</script>

{#snippet stepper()}
  <!-- Re-enable pointer events: Input renders a right-side snippet inside a
       `pointer-events-none` decoration container (input.variants.ts), so without
       this the stepper buttons would be dead to mouse clicks in a real browser. -->
  <span class={slot('stepper')}>
    <button
      type="button"
      class={slot('stepperButton')}
      tabindex="-1"
      aria-hidden="true"
      disabled={disabled || readonly || atMax}
      onmousedown={(e) => e.preventDefault()}
      onclick={() => stepBy(1)}
    >
      <ChevronIcon class="h-3.5 w-3.5 rotate-180" />
    </button>
    <button
      type="button"
      class={slot('stepperButton')}
      tabindex="-1"
      aria-hidden="true"
      disabled={disabled || readonly || atMin}
      onmousedown={(e) => e.preventDefault()}
      onclick={() => stepBy(-1)}
    >
      <ChevronIcon class="h-3.5 w-3.5" />
    </button>
  </span>
{/snippet}

<Input
  {...restProps}
  unstyled={unstyledProp}
  {form}
  {disabled}
  {readonly}
  {variant}
  {size}
  {intent}
  {error}
  tier={effectiveTier}
  type="text"
  inputmode="decimal"
  role="spinbutton"
  aria-valuenow={value ?? undefined}
  aria-valuemin={min}
  aria-valuemax={max}
  bind:value={() => display, acceptText}
  defaultValue={formatted}
  {@attach holdTextEl}
  {@attach reportUnreadable}
  {@attach remote.block}
  onfocus={composeHandlers(handleFocus, onfocusProp)}
  onblur={composeHandlers(handleBlur, onblurProp)}
  onkeydown={composeHandlers(handleKeydown, onkeydownProp)}
  onwheel={composeHandlers(handleWheel, onwheelProp)}
  rightIcon={userRightIcon ?? (hideStepper ? undefined : stepper)}
/>

{#if name}
  <input type="hidden" {@attach remote.control} {name} {form} {disabled} value={posted ?? ''} />
{/if}
