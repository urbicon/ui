<script lang="ts">
  import ChevronDownIconDefault from '#lib/icons/ChevronDownIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import { Input } from '#lib/primitives/Input/index.js';
  import { getBlocksConfig, useThemeProps } from '#lib/provider/index.js';
  import { setWrapperCascade } from '#lib/provider/wrapper-cascade.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { getTierContext } from '#lib/utils/tier-context.js';
  import type { NumberInputProps } from './index';
  import { type NumberInputSlots, numberInputVariants } from './numberinput.variants';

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
    field,
    error: errorProp,
    onValueChange,
    rightIcon: userRightIcon,
    // Out of the bag too, so the handlers below run them after their own
    // instead of replacing them.
    oninput: oninputProp,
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
    () => posted
  );
  const name = $derived(remote.name);
  const error = $derived(errorProp ?? remote.issue);

  // Tracks focus so the wheel handler only steers a focused field (scrolling the
  // page over an unfocused one must not change it). Set by the input's focus/blur.
  let focused = $state(false);

  // Display mirrors `value` (derived) but is overridden with the raw text while
  // typing, so intermediate states — a trailing separator, a lone leading `-` —
  // survive until blur. Same override pattern as CurrencyInput.
  const formatted = $derived(value == null ? '' : formatNumber(value));
  let display = $derived(formatted);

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

  function decimalsOf(n: number): number {
    if (!Number.isFinite(n)) return 0;
    const s = String(n);
    // Exponential notation (e.g. `1e-7` → "1e-7") carries no literal `.`; derive
    // the decimal count from the exponent plus any mantissa fraction so a tiny
    // step isn't silently rounded down to 0 decimals (which would swallow it).
    const e = s.indexOf('e');
    if (e !== -1) {
      const mantissa = s.slice(0, e);
      const exp = Number(s.slice(e + 1));
      const dot = mantissa.indexOf('.');
      const mantissaDecimals = dot === -1 ? 0 : mantissa.length - dot - 1;
      return Math.max(0, mantissaDecimals - exp);
    }
    const dot = s.indexOf('.');
    return dot === -1 ? 0 : s.length - dot - 1;
  }

  function roundTo(v: number, decimals: number): number {
    const factor = 10 ** decimals;
    return Math.round(v * factor) / factor;
  }

  function formatNumber(v: number): string {
    return precision != null ? v.toFixed(precision) : String(v);
  }

  function parseNumber(raw: string): number | null {
    // Accept a comma as the decimal separator so `1,5` works under DE keyboards.
    const t = raw.trim().replace(',', '.');
    if (t === '') return null;
    const n = Number(t);
    // NaN (e.g. a lone `-` mid-compose, or junk) leaves the value untouched so
    // the raw text can stay in the field until it parses or the user blurs.
    return Number.isFinite(n) ? n : (value ?? null);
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
    }
    display = next == null ? '' : formatNumber(next);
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
  // `persistKey` entry writes the bound text without an `input` event, and
  // left to `handleInput` alone the field would show one number while `value`,
  // `aria-valuenow` and the hidden `name` input held another.
  //
  // A write while a form reset is in flight is the reset's, and the number it
  // spells is already held, unless the form's `onreset` set another one, which
  // the default text Svelte reads back can still predate. Either way the
  // number stays as it is and shows formatted.
  function acceptText(raw: string) {
    if (formReset.resetting()) {
      display = formatted;
      return;
    }
    const parsed = parseNumber(raw);
    if (parsed !== value) {
      value = parsed;
      onValueChange?.(parsed);
    }
    display = raw; // keep the raw text; clamp/format happens on blur
  }

  function handleInput(event: Event) {
    acceptText((event.currentTarget as HTMLInputElement).value);
  }

  function handleFocus() {
    focused = true;
  }

  function handleBlur() {
    focused = false;
    commit(clampValue(value));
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
  oninput={composeHandlers(handleInput, oninputProp)}
  onfocus={composeHandlers(handleFocus, onfocusProp)}
  onblur={composeHandlers(handleBlur, onblurProp)}
  onkeydown={composeHandlers(handleKeydown, onkeydownProp)}
  onwheel={composeHandlers(handleWheel, onwheelProp)}
  rightIcon={userRightIcon ?? (hideStepper ? undefined : stepper)}
/>

{#if name}
  <input type="hidden" {name} value={posted ?? ''} />
{/if}
