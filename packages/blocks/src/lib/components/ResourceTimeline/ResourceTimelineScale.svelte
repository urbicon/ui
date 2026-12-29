<!--
  The month, quarter and year views of ResourceTimeline. Not exported: it draws what the timeline
  around it has laid out into lanes, and the timeline keeps the header, the legend and the empty
  state.

  Lists instead of a grid. There are no day cells to move through, so each item is a tab stop of its
  own, and says its dates, because the axis is for the eye alone.
-->
<script lang="ts" generics="T">
  import { type Snippet, untrack } from 'svelte';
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

  const widths = new SvelteMap<string, number>();
  const widthOf = (key: string, text: string) => widths.get(key) ?? text.length * LETTER[size];

  /**
   * Keeps the width of a label's text under `key`. On an element inside the one that cuts the text
   * off, so that it reports what the label needs and not what it got.
   */
  function measured(key: string): Attachment<HTMLElement> {
    return (node) => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        const width = Math.ceil(node.getBoundingClientRect().width);
        if (untrack(() => widths.get(key)) !== width) widths.set(key, width);
      });
      observer.observe(node);
      return () => {
        observer.disconnect();
        widths.delete(key);
      };
    };
  }

  // --- Layout ---
  const dayCount = $derived(daysBetween(win.start, win.end) + 1);
  /** Too little room for "Sept" in `year`, and for "September" in `quarter`. */
  const narrow = $derived(trackWidth < (view === 'year' ? 12 * 28 : 3 * 72));
  const segments = $derived(getTimelineSegments(win, view, weekStartsOn, locale, narrow));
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
      `left:calc(${left}% + var(--rt-bar-inset, 0px));${color(span)}${ink}`
    );
  }

  // `cqi` is the width of the lane, which a percentage inside the marker would not be.
  const markWidth = (width: number) => `max(${MARK_SIZE}px, ${width}cqi)`;

  function markerStyle({ left, width, row, beside }: ScaleItem<T>): string {
    const half = `${markWidth(width)} / 2 + ${MARK_PAD}px`;
    const centre = left + width / 2;
    const place =
      beside?.side === 'before'
        ? `right:max(0px, ${100 - centre}% - (${half}));flex-direction:row-reverse;`
        : `left:max(0px, ${centre}% - (${half}));`;
    return `--rt-row:${row};gap:${LABEL_GAP}px;padding-inline:${MARK_PAD}px;${place}`;
  }

  function lineLabelStyle({ side, row, left, color: ink }: PlacedScaleLine): string {
    const place =
      side === 'before'
        ? `right:calc(${100 - left}% - 1px);border-right-width:2px;padding-right:${LABEL_GAP}px;`
        : `left:calc(${left}% - 1px);border-left-width:2px;padding-left:${LABEL_GAP}px;`;
    return `top:${row}lh;${place}${ink ? `border-color:${ink};` : ''}`;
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
        <span class={slot('gridLine')} style="left:{segment.left}%"></span>
      {/each}
      {#each placedLines.lines as line (line.key)}
        <span
          class={slot('referenceLine', line.isToday ? 'text-text-primary' : undefined)}
          style="left:{line.left}%{line.color ? `;color:${line.color}` : ''}"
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
                    <span class={slot('markerLabel')} style="max-width:{beside.room}px">
                      <span class="inline-block" {@attach measured(itemKey(index, span))}>
                        {@render content(span)}
                      </span>
                    </span>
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
                      !span.isStart && 'rounded-l-none',
                      !span.isEnd && 'rounded-r-none',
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
            <span class={slot('segment')}>{segment.label}</span>
          {/each}
        </div>
        {#if placedLines.lines.length > 0}
          <!-- biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of a list without markers -->
          <ul role="list" class={slot('referenceLabels')} style="height:{placedLines.rows}lh">
            {#each placedLines.lines as line (line.key)}
              <li
                class={slot('referenceLabel', line.isToday ? 'text-text-primary' : undefined)}
                style={lineLabelStyle(line)}
                aria-current={line.isToday ? 'date' : undefined}
                {@attach measured(`line/${line.key}`)}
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
