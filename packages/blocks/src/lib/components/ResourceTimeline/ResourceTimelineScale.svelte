<!--
  The month, quarter and year views of ResourceTimeline. Not exported: it draws what the timeline
  around it has laid out into lanes, and the timeline keeps the header, the legend and the empty
  state.

  Lists instead of a grid. There are no day cells to move through, so each item is a tab stop of its
  own, and says its dates, because the axis is for the eye alone.
-->
<script lang="ts" generics="T">
  import type { Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { SvelteMap } from 'svelte/reactivity';
  import { useBlocksI18n } from '#lib';
  import { daysBetween, formatDate, formatDateRange, toIso } from '#lib/date/index.js';
  import { getContrastTextColor } from '#lib/internal/contrast.js';
  import { eachKeys } from '#lib/internal/each-keys.js';
  import type { TimelineWindow } from './resource-timeline.engine';
  import {
    getScaleLines,
    getTimelineSegments,
    LABEL_GAP,
    layoutScaleLane,
    MARK_PAD,
    MARK_SIZE,
    type PlacedScaleLine,
    placeScaleLines,
    type ScaleItem
  } from './resource-timeline.scale';
  import type {
    ResourceTimelineContext,
    TimelineGroup,
    TimelineGroupContext,
    TimelineLaneContext,
    TimelineReferenceLine,
    TimelineResource,
    TimelineResourceContext,
    TimelineScaleView,
    TimelineSpanContext
  } from './resource-timeline.types';

  interface Props {
    /** The lanes with every item in the window. Their rows are not used: they count days. */
    lanes: TimelineLaneContext<T>[];
    window: TimelineWindow;
    view: TimelineScaleView;
    weekStartsOn: number;
    locale: string;
    size: 'sm' | 'md' | 'lg';
    /** Today, when it is to be drawn. */
    today: Date | undefined;
    referenceLines: readonly TimelineReferenceLine[];
    maxRows: number | undefined;
    disabled: boolean;
    slot: ResourceTimelineContext['slot'];
    getLabel: ((item: T) => string) | undefined;
    onItemClick: ((item: T, resource: TimelineResource) => void) | undefined;
    resourceLabel: Snippet<[TimelineResourceContext]> | undefined;
    groupLabel: Snippet<[TimelineGroupContext]> | undefined;
    span: Snippet<[TimelineSpanContext<T>]> | undefined;
  }

  let {
    lanes,
    window: win,
    view,
    weekStartsOn,
    locale,
    size,
    today,
    referenceLines,
    maxRows,
    disabled,
    slot,
    getLabel,
    onItemClick,
    resourceLabel,
    groupLabel,
    span: spanSnippet
  }: Props = $props();

  const bt = useBlocksI18n();
  const uid = $props.id();

  // --- Widths ---
  // A guess until the browser has measured, for the server and for the first pass on the client:
  // a lane of 640px, and the average letter of the label's size.
  let axisWidth = $state(0);
  const trackWidth = $derived(axisWidth || 640);
  const LETTER = { sm: 5.2, md: 5.8, lg: 6.4 };

  // With its text: a label that `maxRowsPerLane` hides is not measured again when it changes.
  const widths = new SvelteMap<string, { text: string; width: number }>();
  function widthOf(key: string, text: string): number {
    const known = widths.get(key);
    return known?.text === text ? known.width : text.length * LETTER[size];
  }

  const labels = new WeakMap<Element, { key: string; text: string }>();
  // One for all labels, so that their widths make one new layout. With an observer each, every
  // label makes its own.
  let observer: ResizeObserver | undefined;
  function observeLabels(): ResizeObserver {
    observer ??= new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const label = labels.get(target);
        if (!label || !(target instanceof HTMLElement)) continue;
        // What the text needs, also where it is cut off, and the border. All of it is rounded.
        const width = target.scrollWidth + target.offsetWidth - target.clientWidth + 1;
        const known = widths.get(label.key);
        if (known?.text !== label.text || known.width !== width) {
          widths.set(label.key, { text: label.text, width });
        }
      }
    });
    return observer;
  }

  // biome-ignore lint/nursery/useSvelteReactiveClasses: the markup fills it while it renders, and nothing follows from it
  const measurers = new Map<string, { text: string; measure: Attachment<HTMLElement> }>();

  /**
   * Keeps the width that `text` needs under `key`. The same function for the same label, always:
   * the layout follows from the widths, so a new one per layout would be attached, measure, and
   * with that ask for the next layout, without end.
   */
  function measured(key: string, text: string): Attachment<HTMLElement> {
    const known = measurers.get(key);
    if (known?.text === text) return known.measure;
    const measure: Attachment<HTMLElement> = (node) => {
      if (typeof ResizeObserver === 'undefined') return;
      labels.set(node, { key, text });
      observeLabels().observe(node);
      return () => observer?.unobserve(node);
    };
    measurers.set(key, { text, measure });
    return measure;
  }

  // --- Layout ---
  const dayCount = $derived(daysBetween(win.start, win.end) + 1);
  const named = $derived(getTimelineSegments(win, view, weekStartsOn, locale));
  /** One letter for every month as soon as one name does not fit. */
  const narrow = $derived(
    view !== 'month' &&
      named.some(
        ({ label, days }) => widthOf(`month/${label}`, label) > (days / dayCount) * trackWidth
      )
  );
  const segments = $derived(
    narrow ? getTimelineSegments(win, view, weekStartsOn, locale, true) : named
  );
  const laneKeys = $derived(eachKeys(lanes, (lane) => lane.resource.id));

  const itemText = (span: TimelineSpanContext<T>) => getLabel?.(span.item) ?? '';
  const itemKey = (lane: number, span: TimelineSpanContext<T>) => `${laneKeys[lane]}/${span.id}`;

  const lines = $derived(
    getScaleLines(
      referenceLines,
      win,
      today && { date: today, label: bt('resourceTimeline.today') }
    )
  );
  const placedLines = $derived(
    placeScaleLines(lines, trackWidth, (line) => widthOf(`line/${line.key}`, line.label))
  );

  const laid = $derived(
    lanes.map((lane, index) => {
      const { items, rows, overflow } = layoutScaleLane(lane.spans, {
        dayCount,
        trackWidth,
        labelWidth: (span) => widthOf(itemKey(index, span), itemText(span)),
        lines: lines.map(({ left }) => left),
        maxRows
      });
      return { lane, index, items, rows, overflow, keys: eachKeys(items, ({ span }) => span.id) };
    })
  );

  /** The lanes under their group headings. The lanes come sorted by group. */
  const sections = $derived.by(() => {
    const result: { group?: TimelineGroup; lanes: typeof laid }[] = [];
    for (const entry of laid) {
      const last = result.at(-1);
      if (last && last.group?.id === entry.lane.group?.id) last.lanes.push(entry);
      else result.push({ group: entry.lane.group, lanes: [entry] });
    }
    return result;
  });

  // --- Text and styles ---
  const dates = ({ start, end }: { start: Date; end: Date }) => formatDateRange(start, end, locale);
  const fullDate = (date: Date) =>
    formatDate(date, locale, { day: 'numeric', month: 'short', year: 'numeric' });

  const color = ({ category }: TimelineSpanContext<T>) =>
    category ? `background-color:${category.color};` : '';

  function barStyle({ span, left, width, row }: ScaleItem<T>): string {
    const ink = span.category ? `color:${getContrastTextColor(span.category.color)};` : '';
    return (
      `--rt-span:${width / 100};--rt-row:${row};` +
      `inset-inline-start:calc(${left}% + var(--rt-bar-inset, 0px));${color(span)}${ink}`
    );
  }

  // `cqi` is the width of the lane, which a percentage inside the marker would not be.
  const markWidth = (width: number) => `max(${MARK_SIZE}px, ${width}cqi)`;

  function markerStyle({ left, width, row, beside }: ScaleItem<T>): string {
    const half = `${markWidth(width)} / 2 + ${MARK_PAD}px`;
    const centre = left + width / 2;
    const place =
      beside?.side === 'before'
        ? `inset-inline-end:max(0px, ${100 - centre}% - (${half}));flex-direction:row-reverse;`
        : `inset-inline-start:max(0px, ${centre}% - (${half}));`;
    return `--rt-row:${row};gap:${LABEL_GAP}px;padding-inline:${MARK_PAD}px;${place}`;
  }

  function lineLabelStyle({ side, room, row, left, color: ink }: PlacedScaleLine): string {
    const [edge, at] = side === 'before' ? ['end', 100 - left] : ['start', left];
    return (
      `top:${row}lh;max-width:${room}px;inset-inline-${edge}:calc(${at}% - 1px);` +
      `border-inline-${edge}-width:2px;padding-inline-${edge}:${LABEL_GAP}px;${ink ? `border-color:${ink};` : ''}`
    );
  }

  const SCALE_TRACK =
    'overflow-x-visible [--rt-min-w:0px] [--rt-cols:minmax(0,1fr)] ' +
    '@lg:[--rt-cols:var(--rt-lane-w)_minmax(0,1fr)]';
  const FOCUS =
    'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 ' +
    'focus-visible:outline-primary focus-visible:ring-0';
  const itemState = (lane: TimelineLaneContext<T>) =>
    onItemClick
      ? `${FOCUS} ${isDisabled(lane) ? 'cursor-not-allowed opacity-40' : ''}`
      : 'cursor-default';
  const isDisabled = (lane: TimelineLaneContext<T>) => disabled || lane.resource.disabled === true;
</script>

{#snippet content(span: TimelineSpanContext<T>)}
  {#if spanSnippet}{@render spanSnippet(span)}{:else}{itemText(span)}{/if}
{/snippet}

<!-- A button, or plain text when a click has nothing to do. -->
{#snippet item(
  lane: TimelineLaneContext<T>,
  span: TimelineSpanContext<T>,
  look: string,
  style: string,
  body: Snippet
)}
  {#if onItemClick}
    <button
      type="button"
      class={look}
      {style}
      disabled={isDisabled(lane)}
      aria-label="{itemText(span) || bt('resourceTimeline.occupied')}, {dates(span)}"
      onclick={() => onItemClick(span.item, span.resource)}
    >
      {@render body()}
    </button>
  {:else}
    <div class={look} {style}>
      {@render body()}
      <span class="sr-only">
        {#if !spanSnippet && !getLabel}{bt('resourceTimeline.occupied')}{/if}
        {dates(span)}
      </span>
    </div>
  {/if}
{/snippet}

{#snippet laneRow({ lane, index, items, rows, overflow, keys }: (typeof laid)[number])}
  <div class={slot('lane')} style="--rt-rows:{rows}">
    <div
      id="{uid}-lane-{index}"
      class={slot('laneHeader', '@max-lg:border-r-0 @max-lg:px-0 @max-lg:pb-0')}
    >
      {#if resourceLabel}
        {@render resourceLabel({ resource: lane.resource })}
      {:else}
        <span class={slot('laneLabel')}>{lane.resource.label}</span>
        {#if lane.resource.description}
          <span class={slot('laneDescription')}>{lane.resource.description}</span>
        {/if}
      {/if}
      <!-- Not on the lane, where it would cover an item. -->
      {#if overflow > 0}
        <span class={slot('overflow', 'static self-start bg-transparent px-0')}>
          {bt('resourceTimeline.moreItems', { count: overflow })}
        </span>
      {/if}
    </div>

    <div class={slot('laneTrack')} style="container-type:inline-size">
      {#each segments.slice(1) as segment (toIso(segment.date))}
        <span class={slot('gridLine')} style="inset-inline-start:{segment.left}%"></span>
      {/each}
      {#each placedLines.lines as line (line.key)}
        <span
          class={slot('referenceLine', line.isToday ? 'text-text-primary' : undefined)}
          style="inset-inline-start:{line.left}%{line.color ? `;color:${line.color}` : ''}"
        ></span>
      {/each}

      {#if items.length > 0}
        <!-- biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of a list without markers -->
        <ul role="list" aria-labelledby="{uid}-lane-{index}">
          {#each items as entry, i (keys[i])}
            {const { span, beside } = $derived(entry)}
            <li>
              {#if beside}
                {#snippet mark()}
                  <span
                    class={[slot('markerDot'), !span.category && 'bg-primary']}
                    style="width:{markWidth(entry.width)};height:{MARK_SIZE}px;{color(span)}"
                  ></span>
                  {#if spanSnippet || getLabel}
                    <span
                      class={slot('markerLabel')}
                      style="max-width:{beside.room}px"
                      {@attach measured(itemKey(index, span), itemText(span))}
                      >{@render content(span)}</span
                    >
                  {/if}
                {/snippet}
                {@render item(
                  lane,
                  span,
                  slot('marker', itemState(lane)),
                  markerStyle(entry),
                  mark
                )}
              {:else}
                {#snippet bar()}
                  <span class={slot('spanLabel')}>{@render content(span)}</span>
                {/snippet}
                {@render item(
                  lane,
                  span,
                  slot(
                    'span',
                    [
                      itemState(lane),
                      !span.isStart && 'rounded-s-none',
                      !span.isEnd && 'rounded-e-none',
                      !span.category && 'bg-primary'
                    ]
                      .filter(Boolean)
                      .join(' ')
                  ),
                  barStyle(entry),
                  bar
                )}
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="sr-only">{bt('resourceTimeline.emptyLane')}</p>
      {/if}
    </div>
  </div>
{/snippet}

<div class={slot('scale')}>
  <!-- biome-ignore lint/a11y/useSemanticElements: a <fieldset> groups form fields -->
  <div role="group" aria-label={bt('resourceTimeline.grid')} class={slot('track', SCALE_TRACK)}>
    <div class={slot('dayHeaderRow')}>
      <span class={slot('corner', '@max-lg:hidden')}></span>
      <div class="min-w-0">
        <div
          class={slot('axis')}
          style="grid-template-columns:{segments
            .map(({ days }) => `minmax(0,${days}fr)`)
            .join(' ')}"
          aria-hidden="true"
          bind:clientWidth={axisWidth}
        >
          {#each segments as segment (toIso(segment.date))}
            <!-- A label its stretch has no room for wraps to a second line, which is cut off: of
                 the 31st alone in its week, a "3" would be left. -->
            <span class={slot('segment')}>
              <span class="flex h-[1lh] flex-wrap overflow-hidden before:h-full"
                >{segment.label}</span
              >
            </span>
          {/each}
        </div>
        {#if view !== 'month'}
          <!-- The names to measure, in the look of the axis, whichever of the two it shows. -->
          <div class="invisible flex h-0 overflow-hidden">
            {#each named as { date, label } (toIso(date))}
              <span class={slot('segment', 'shrink-0')} {@attach measured(`month/${label}`, label)}
                >{label}</span
              >
            {/each}
          </div>
        {/if}
        {#if placedLines.lines.length > 0}
          <!-- biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of a list without markers -->
          <ul role="list" class={slot('referenceLabels')} style="height:{placedLines.rows}lh">
            {#each placedLines.lines as line (line.key)}
              <li
                class={slot('referenceLabel', line.isToday ? 'text-text-primary' : undefined)}
                style={lineLabelStyle(line)}
                aria-current={line.isToday ? 'date' : undefined}
                {@attach measured(`line/${line.key}`, line.label)}
              >
                {line.label}<span class="sr-only">, {fullDate(line.date)}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>

    <div class={slot('body')}>
      {#each sections as section, s (section.group?.id ?? `${uid}-${s}`)}
        {#if section.group}
          <!-- biome-ignore lint/a11y/useSemanticElements: a <fieldset> groups form fields -->
          <div role="group" aria-labelledby="{uid}-group-{s}">
            <div class={slot('groupRow')}>
              <span id="{uid}-group-{s}" class={slot('groupLabel')}>
                {#if groupLabel}
                  {@render groupLabel({
                    group: section.group,
                    resources: section.lanes.map(({ lane }) => lane.resource)
                  })}
                {:else}
                  {section.group.label}
                {/if}
              </span>
            </div>
            {#each section.lanes as entry (laneKeys[entry.index])}
              {@render laneRow(entry)}
            {/each}
          </div>
        {:else}
          {#each section.lanes as entry (laneKeys[entry.index])}
            {@render laneRow(entry)}
          {/each}
        {/if}
      {/each}
    </div>
  </div>
</div>
