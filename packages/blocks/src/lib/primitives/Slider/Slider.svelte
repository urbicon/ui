<script lang="ts">
  import { mintAttachment, useBlocksI18n } from '#lib';
  import AlertCircleIconDefault from '#lib/icons/AlertCircleIcon.svelte';
  import CheckCircleIconDefault from '#lib/icons/CheckCircleIcon.svelte';
  import DangerCircleIconDefault from '#lib/icons/DangerCircleIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { eachKeys } from '#lib/internal/each-keys.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { decimalsOf } from '#lib/utils/decimals.js';
  import { useFormField } from '#lib/utils/index.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { SliderProps } from './index';
  import { type SliderVariants, sliderVariants } from './slider.variants';

  const bt = useBlocksI18n();

  const theme = useThemeProps('Slider', () => preset);

  let {
    preset,
    value = $bindable(),
    min = 0,
    max = 100,
    step = 1,
    range = false,
    label,
    showValue = false,
    formatValue,
    marks,
    error: errorProp,
    helper,
    intent = theme.intent ?? 'primary',
    size = theme.size ?? 'md',
    variant = theme.variant ?? 'default',
    disabled = false,
    name,
    field,
    minField,
    maxField,
    validRange,
    recommendedRange,
    outOfValidRangeIntent = 'danger',
    rangeStatusText,
    onValueChange,
    mint = 'none',
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    'aria-describedby': ariaDescribedby,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    ...restProps
  }: SliderProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const InsideRecommendedIcon = resolveIcon('checkCircle', CheckCircleIconDefault);
  const InsideValidOnlyIcon = resolveIcon('alertCircle', AlertCircleIconDefault);
  const OutsideValidIcon = resolveIcon('danger', DangerCircleIconDefault);

  // Without a value the thumb stands where a native range input's does, in the
  // middle, and a range spans everything, so what shows and posts is in bounds.
  const singleValue = $derived(typeof value === 'number' ? value : clamp((min + max) / 2));
  const rangeValue = $derived<[number, number]>(Array.isArray(value) ? value : [min, max]);

  // Each field binds only in the mode that posts it.
  const remoteSingle = useRemoteField(
    'Slider',
    () => ({ field: range ? undefined : field, type: 'number', name: range ? undefined : name }),
    () => singleValue,
    { change: 'leave' }
  );
  const remoteMin = useRemoteField(
    'Slider',
    () => ({
      field: range ? minField : undefined,
      type: 'number',
      name: range && name ? `${name}_min` : undefined
    }),
    () => rangeValue[0],
    { change: 'leave' }
  );
  const remoteMax = useRemoteField(
    'Slider',
    () => ({
      field: range ? maxField : undefined,
      type: 'number',
      name: range && name ? `${name}_max` : undefined
    }),
    () => rangeValue[1],
    { change: 'leave' }
  );

  // All three are read, not short-circuited: Kit warns in development about
  // every issue no `issues()` call returned, and the max's shows once the min's is gone.
  const fieldIssue = $derived(
    [remoteSingle.issue, remoteMin.issue, remoteMax.issue].find((m) => m !== undefined)
  );
  const error = $derived(errorProp ?? fieldIssue);

  // ARIA wiring is shared with every form primitive — see `useFormField`.
  // Slider additionally injects a `statusId` into describedBy when the
  // current value enters a constrained zone (see hasRangeConstraints below).
  const propsId = $props.id();
  const uid = `slider-${propsId}`;
  const ff = useFormField(() => ({
    fieldId: uid,
    helper,
    error,
    disabled
  }));
  const statusId = `${uid}-status`;
  const minLabelId = `${uid}-min-label`;
  const maxLabelId = `${uid}-max-label`;

  let trackRef = $state<HTMLDivElement>();
  let singleThumbRef = $state<HTMLDivElement>();
  let startThumbRef = $state<HTMLDivElement>();
  let endThumbRef = $state<HTMLDivElement>();
  let dragging = $state<'single' | 'start' | 'end' | null>(null);

  const rangeSpan = $derived(max - min || 1);

  const fillLeft = $derived.by(() => {
    if (range) return ((rangeValue[0] - min) / rangeSpan) * 100;
    return 0;
  });

  const fillWidth = $derived.by(() => {
    if (range) return ((rangeValue[1] - rangeValue[0]) / rangeSpan) * 100;
    return ((singleValue - min) / rangeSpan) * 100;
  });

  const thumbPosition = $derived(((singleValue - min) / rangeSpan) * 100);
  const thumbStartPosition = $derived(((rangeValue[0] - min) / rangeSpan) * 100);
  const thumbEndPosition = $derived(((rangeValue[1] - min) / rangeSpan) * 100);

  const defaultFormat = (v: number | [number, number]) => {
    if (Array.isArray(v)) return `${v[0]} – ${v[1]}`;
    return String(v);
  };

  const displayValue = $derived((formatValue ?? defaultFormat)(range ? rangeValue : singleValue));

  // ─── Range-Constraints ──────────────────────────────────────────────────
  type ZoneStatus =
    'none' | 'insideRecommended' | 'insideValidOnly' | 'outsideValidDanger' | 'outsideValidWarning';

  const hasRangeConstraints = $derived(!!validRange || !!recommendedRange);

  // Classification: validRange takes precedence over recommendedRange. A value
  // outside validRange is never "inside-recommended" — regardless of whether
  // recommendedRange contains it. With only validRange (no recommended range),
  // "inside valid" is the only "good" zone → classified as 'insideRecommended'
  // (the variant drives the green color).
  function classifyValue(v: number): ZoneStatus {
    if (!validRange && !recommendedRange) return 'none';
    if (validRange) {
      const inValid = v >= validRange[0] && v <= validRange[1];
      if (!inValid) {
        return outOfValidRangeIntent === 'warning' ? 'outsideValidWarning' : 'outsideValidDanger';
      }
    }
    if (recommendedRange) {
      const inRecommended = v >= recommendedRange[0] && v <= recommendedRange[1];
      if (!inRecommended) return 'insideValidOnly';
    }
    return 'insideRecommended';
  }

  const severityRank: Record<ZoneStatus, number> = {
    none: 0,
    insideRecommended: 1,
    insideValidOnly: 2,
    outsideValidWarning: 3,
    outsideValidDanger: 4
  };

  const currentZoneStatus = $derived.by<ZoneStatus>(() => {
    if (!hasRangeConstraints) return 'none';
    if (range) {
      const a = classifyValue(rangeValue[0]);
      const b = classifyValue(rangeValue[1]);
      return severityRank[a] >= severityRank[b] ? a : b;
    }
    return classifyValue(singleValue);
  });

  function pctOf(v: number) {
    return ((v - min) / rangeSpan) * 100;
  }

  function clampPct(v: number) {
    return Math.max(0, Math.min(100, v));
  }

  const markKeys = $derived(eachKeys(marks ?? [], (mark) => String(mark.value)));

  // Zone boundary points — sorted, deduplicated, clamped to [min, max]
  const zoneBoundaries = $derived.by<number[]>(() => {
    if (!hasRangeConstraints) return [];
    const raw: number[] = [];
    if (validRange) raw.push(validRange[0], validRange[1]);
    if (recommendedRange) raw.push(recommendedRange[0], recommendedRange[1]);
    return raw
      .filter((v, i, arr) => v > min && v < max && arr.indexOf(v) === i)
      .sort((a, b) => a - b);
  });

  // CSS gradient with subtle zone colors
  const trackGradient = $derived.by(() => {
    if (!hasRangeConstraints) return '';

    const colorFor = (status: ZoneStatus) => {
      if (status === 'insideRecommended') return 'var(--color-success-subtle)';
      if (status === 'insideValidOnly') return 'var(--color-warning-subtle)';
      if (status === 'outsideValidDanger') return 'var(--color-danger-subtle)';
      if (status === 'outsideValidWarning') return 'var(--color-warning-subtle)';
      return 'var(--color-surface-interactive)';
    };

    const points = [min, ...zoneBoundaries, max];
    const stops: string[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const segStart = points[i];
      const segEnd = points[i + 1];
      const mid = (segStart + segEnd) / 2;
      const color = colorFor(classifyValue(mid));
      stops.push(`${color} ${clampPct(pctOf(segStart))}%`);
      stops.push(`${color} ${clampPct(pctOf(segEnd))}%`);
    }
    return `linear-gradient(to right, ${stops.join(', ')})`;
  });

  // Warn about range constraints outside [min, max] (once per value)
  let warnedKey = '';
  $effect(() => {
    const key = `${validRange?.[0]}|${validRange?.[1]}|${recommendedRange?.[0]}|${recommendedRange?.[1]}|${min}|${max}`;
    if (key === warnedKey) return;
    warnedKey = key;
    if (validRange && (validRange[0] < min || validRange[1] > max)) {
      console.warn(
        `[Slider] validRange ${JSON.stringify(validRange)} lies outside [${min}, ${max}]. ` +
          'Ranges outside the slider scale are clipped visually.'
      );
    }
    if (recommendedRange && (recommendedRange[0] < min || recommendedRange[1] > max)) {
      console.warn(
        `[Slider] recommendedRange ${JSON.stringify(recommendedRange)} lies outside [${min}, ${max}]. ` +
          'Ranges outside the slider scale are clipped visually.'
      );
    }
  });

  // Range status texts (custom > i18n > English fallback). When the consumer
  // sets no `insideRecommended` override and only `validRange` (without
  // `recommendedRange`) is configured, the default text switches from the
  // recommendation-focused to the validity-focused wording ("In valid range")
  // so no misleading "recommended" shows up.
  const statusTexts = $derived({
    insideRecommended:
      rangeStatusText?.insideRecommended ||
      (validRange && !recommendedRange
        ? bt('slider.rangeStatus.insideValid') || 'In valid range'
        : bt('slider.rangeStatus.insideRecommended') || 'In recommended range'),
    insideValidOnly:
      rangeStatusText?.insideValidOnly ||
      bt('slider.rangeStatus.insideValidOnly') ||
      'Outside recommended range, but valid',
    outsideValid:
      rangeStatusText?.outsideValid ||
      bt('slider.rangeStatus.outsideValid') ||
      'Outside valid range'
  });

  const currentStatusText = $derived.by(() => {
    if (currentZoneStatus === 'insideRecommended') return statusTexts.insideRecommended;
    if (currentZoneStatus === 'insideValidOnly') return statusTexts.insideValidOnly;
    if (currentZoneStatus === 'outsideValidDanger' || currentZoneStatus === 'outsideValidWarning')
      return statusTexts.outsideValid;
    return '';
  });

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the slider's active variants.
  const variantProps: SliderVariants = $derived({
    intent,
    size,
    variant,
    disabled: disabled,
    error: !!error,
    messageType: error ? 'error' : 'helper',
    markLabels: marks?.some((mark) => mark.label) || undefined,
    rangeStatus: currentZoneStatus
  });

  const styles = $derived(sliderVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Slider',
      preset,
      variantProps,
      slotClassesProp,
      sliderVariants.config
    )
  );

  // aria-describedby chain: error > helper, plus rangeStatus when active,
  // plus a consumer-supplied `aria-describedby` (e.g. an external hint) —
  // restProps land on the wrapper div, so without the merge the consumer's
  // description would never reach the focusable thumbs.
  const describedBy = $derived(
    [ff.describedBy, hasRangeConstraints ? statusId : undefined, ariaDescribedby]
      .filter(Boolean)
      .join(' ') || undefined
  );

  // `aria-labelledby` has the same reach problem as `aria-describedby` above:
  // restProps land on the roleless wrapper div, so an external visible label
  // would never name the focusable thumbs. On the range arm one external label
  // would name both thumbs identically ("Padding" / "Padding"), so it is
  // composed with a visually-hidden minimum/maximum qualifier —
  // aria-labelledby concatenates its references in order, yielding
  // "Padding Minimum" / "Padding Maximum" and preserving the distinction the
  // `label`-prop arm gets for free.
  const thumbName = $derived(label || ariaLabel);
  const startLabelledBy = $derived(ariaLabelledby ? `${ariaLabelledby} ${minLabelId}` : undefined);
  const endLabelledBy = $derived(ariaLabelledby ? `${ariaLabelledby} ${maxLabelId}` : undefined);

  function clamp(val: number) {
    const steps = Math.round((val - min) / step);
    // Rounded to the places `min` and `step` have, or three steps of 0.1 make
    // 0.30000000000000004.
    const places = Math.min(100, Math.max(decimalsOf(min), decimalsOf(step)));
    const stepped = Number((min + steps * step).toFixed(places));
    return Math.min(Math.max(stepped, min), max);
  }

  function getValueFromPosition(clientX: number): number {
    if (!trackRef) return min;
    const rect = trackRef.getBoundingClientRect();
    const pct = (clientX - rect.left) / rect.width;
    return clamp(pct * rangeSpan + min);
  }

  function updateValue(newVal: number) {
    if (disabled) return;

    if (range) {
      const rv = [...rangeValue] as [number, number];
      if (dragging === 'start') {
        rv[0] = Math.min(newVal, rv[1]);
      } else if (dragging === 'end') {
        rv[1] = Math.max(newVal, rv[0]);
      }
      value = rv;
    } else {
      value = newVal;
    }
    onValueChange?.(value);
    for (const remote of [remoteSingle, remoteMin, remoteMax]) remote.edited();
  }

  function handlePointerDown(event: PointerEvent, target: 'single' | 'start' | 'end') {
    if (disabled) return;
    // preventDefault() suppresses text selection during the drag — but also the
    // browser's default focus-on-pointerdown, which would strand arrow keys on
    // whatever was focused before (#127). Focus the thumb explicitly so
    // "drag roughly, then arrow-key to the exact value" works. Script focus
    // following pointer input does not match :focus-visible, so no ring appears
    // on mouse-only use.
    event.preventDefault();
    const thumb = event.currentTarget as HTMLElement;
    thumb.setPointerCapture(event.pointerId);
    thumb.focus();
    dragging = target;
  }

  function handlePointerMove(event: PointerEvent) {
    if (!dragging) return;
    updateValue(getValueFromPosition(event.clientX));
  }

  function handlePointerUp() {
    dragging = null;
  }

  function handleTrackClick(event: MouseEvent) {
    if (disabled) return;
    const newVal = getValueFromPosition(event.clientX);

    // A track click is the same "point roughly, then arrow-key" gesture as a
    // thumb drag, so it hands focus to the thumb it moved (#127) — same
    // :focus-visible reasoning as in handlePointerDown.
    if (range) {
      const distStart = Math.abs(newVal - rangeValue[0]);
      const distEnd = Math.abs(newVal - rangeValue[1]);
      const target = distStart <= distEnd ? 'start' : 'end';
      dragging = target;
      updateValue(newVal);
      dragging = null;
      (target === 'start' ? startThumbRef : endThumbRef)?.focus();
    } else {
      dragging = 'single';
      updateValue(newVal);
      dragging = null;
      singleThumbRef?.focus();
    }
  }

  function handleKeydown(event: KeyboardEvent, target: 'single' | 'start' | 'end') {
    if (disabled) return;
    let current: number;

    if (target === 'single') current = singleValue;
    else if (target === 'start') current = rangeValue[0];
    else current = rangeValue[1];

    let newVal: number;
    const bigStep = step * 10;

    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        newVal = clamp(current + step);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        newVal = clamp(current - step);
        break;
      case 'PageUp':
        event.preventDefault();
        newVal = clamp(current + bigStep);
        break;
      case 'PageDown':
        event.preventDefault();
        newVal = clamp(current - bigStep);
        break;
      case 'Home':
        event.preventDefault();
        newVal = min;
        break;
      case 'End':
        event.preventDefault();
        newVal = max;
        break;
      default:
        return;
    }

    dragging = target;
    updateValue(newVal);
    dragging = null;
  }
</script>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.wrapper, className)
    : styles.wrapper({ class: [slotClasses?.wrapper, className] })}
  {...restProps}
  {@attach remoteSingle.block}
  {@attach remoteMin.block}
  {@attach remoteMax.block}
>
  {#if label || showValue}
    <div
      class={unstyled ? (slotClasses?.header ?? '') : styles.header({ class: slotClasses?.header })}
    >
      {#if label}
        <span
          class={unstyled
            ? (slotClasses?.label ?? '')
            : styles.label({ class: slotClasses?.label })}
        >
          {label}
        </span>
      {/if}
      {#if showValue}
        <span
          class={unstyled
            ? (slotClasses?.valueText ?? '')
            : styles.valueText({ class: slotClasses?.valueText })}
        >
          {displayValue}
        </span>
      {/if}
    </div>
  {/if}

  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <!-- biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a click on the track moves the thumb; the thumb is the keyboard control -->
  <div
    bind:this={trackRef}
    {@attach mintAttachment(mint, { enabled: !disabled })}
    class={unstyled ? (slotClasses?.base ?? '') : styles.base({ class: slotClasses?.base })}
    onclick={handleTrackClick}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
  >
    <div
      class={unstyled ? (slotClasses?.track ?? '') : styles.track({ class: slotClasses?.track })}
      style={hasRangeConstraints ? `background: ${trackGradient}` : undefined}
    >
      <div
        class={unstyled ? (slotClasses?.range ?? '') : styles.range({ class: slotClasses?.range })}
        style="left: {fillLeft}%; width: {fillWidth}%"
      ></div>
    </div>

    {#if hasRangeConstraints}
      {#each zoneBoundaries as boundary (boundary)}
        <span
          aria-hidden="true"
          class={unstyled
            ? (slotClasses?.boundaryTick ?? '')
            : styles.boundaryTick({ class: slotClasses?.boundaryTick })}
          style="left: {clampPct(pctOf(boundary))}%"
        ></span>
      {/each}
    {/if}

    {#if range}
      {#if ariaLabelledby}
        <span id={minLabelId} class="sr-only">{bt('accessibility.minimum') || 'Minimum'}</span>
        <span id={maxLabelId} class="sr-only">{bt('accessibility.maximum') || 'Maximum'}</span>
      {/if}
      <div
        bind:this={startThumbRef}
        role="slider"
        tabindex={disabled ? -1 : 0}
        aria-valuemin={min}
        aria-valuemax={rangeValue[1]}
        aria-valuenow={rangeValue[0]}
        aria-labelledby={startLabelledBy}
        aria-label={startLabelledBy
          ? undefined
          : thumbName
            ? `${thumbName} minimum`
            : bt('accessibility.minimum') || 'Minimum'}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : undefined}
        aria-disabled={disabled || undefined}
        class={unstyled ? (slotClasses?.thumb ?? '') : styles.thumb({ class: slotClasses?.thumb })}
        style="left: {thumbStartPosition}%"
        onpointerdown={(e) => handlePointerDown(e, 'start')}
        onkeydown={(e) => handleKeydown(e, 'start')}
      ></div>
      <div
        bind:this={endThumbRef}
        role="slider"
        tabindex={disabled ? -1 : 0}
        aria-valuemin={rangeValue[0]}
        aria-valuemax={max}
        aria-valuenow={rangeValue[1]}
        aria-labelledby={endLabelledBy}
        aria-label={endLabelledBy
          ? undefined
          : thumbName
            ? `${thumbName} maximum`
            : bt('accessibility.maximum') || 'Maximum'}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : undefined}
        aria-disabled={disabled || undefined}
        class={unstyled ? (slotClasses?.thumb ?? '') : styles.thumb({ class: slotClasses?.thumb })}
        style="left: {thumbEndPosition}%"
        onpointerdown={(e) => handlePointerDown(e, 'end')}
        onkeydown={(e) => handleKeydown(e, 'end')}
      ></div>
    {:else}
      <div
        bind:this={singleThumbRef}
        role="slider"
        tabindex={disabled ? -1 : 0}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={singleValue}
        aria-labelledby={ariaLabelledby}
        aria-label={ariaLabelledby
          ? undefined
          : thumbName || bt('accessibility.slider') || 'Slider'}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : undefined}
        aria-disabled={disabled || undefined}
        class={unstyled ? (slotClasses?.thumb ?? '') : styles.thumb({ class: slotClasses?.thumb })}
        style="left: {thumbPosition}%"
        onpointerdown={(e) => handlePointerDown(e, 'single')}
        onkeydown={(e) => handleKeydown(e, 'single')}
      ></div>
    {/if}

    {#if marks}
      {#each marks as mark, i (markKeys[i])}
        {const pos = $derived(((mark.value - min) / rangeSpan) * 100)}
        {#if mark.label}
          <span
            class={unstyled ? (slotClasses?.mark ?? '') : styles.mark({ class: slotClasses?.mark })}
            style="left: {pos}%"
          >
            {mark.label}
          </span>
        {/if}
      {/each}
    {/if}
  </div>

  {#if remoteSingle.name}
    <input
      type="hidden"
      {@attach remoteSingle.control}
      name={remoteSingle.name}
      {disabled}
      value={singleValue}
    />
  {/if}
  {#if remoteMin.name}
    <input
      type="hidden"
      {@attach remoteMin.control}
      name={remoteMin.name}
      {disabled}
      value={rangeValue[0]}
    />
  {/if}
  {#if remoteMax.name}
    <input
      type="hidden"
      {@attach remoteMax.control}
      name={remoteMax.name}
      {disabled}
      value={rangeValue[1]}
    />
  {/if}

  {#if hasRangeConstraints}
    <div
      id={statusId}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      class={unstyled
        ? (slotClasses?.rangeStatus ?? '')
        : styles.rangeStatus({ class: slotClasses?.rangeStatus })}
    >
      <span
        aria-hidden="true"
        class={unstyled
          ? (slotClasses?.rangeStatusIcon ?? '')
          : styles.rangeStatusIcon({ class: slotClasses?.rangeStatusIcon })}
      >
        {#if currentZoneStatus === 'insideRecommended'}
          <InsideRecommendedIcon />
        {:else if currentZoneStatus === 'insideValidOnly'}
          <InsideValidOnlyIcon />
        {:else if currentZoneStatus === 'outsideValidDanger' || currentZoneStatus === 'outsideValidWarning'}
          <OutsideValidIcon />
        {/if}
      </span>
      {currentStatusText}
    </div>
  {/if}

  <CoreFieldMessage
    {error}
    {helper}
    errorId={ff.errorId}
    helperId={ff.helperId}
    class={unstyled
      ? (slotClasses?.message ?? '')
      : styles.message({ class: slotClasses?.message })}
  />
</div>
