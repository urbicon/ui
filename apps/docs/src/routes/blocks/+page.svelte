<!-- urbicon-ignore hardcoded-z-index — the two z values are local to a cell that
     sets `isolate` (line 177), so they order the overlay link against the specimen
     inside one stacking context and can never meet the global overlay scale. -->
<!-- biome-ignore-all lint/a11y/useAnchorContent: each cell link is an empty overlay (`cellLink`) named by its aria-label, which the rule does not count as content -->
<!--
  Blocks overview — the "specimen book". A printed-catalogue take on the
  component index: cells share hairlines (1px grid gaps) instead of floating
  as cards, chapters follow the sidebar's functional groups, and every entry
  in the Blocks navigation renders as a living specimen that links to its doc
  page. Chapter list + counts derive from navigationItems, so the numbers can
  never go stale; a DEV-only effect fails loud when a nav entry has no cell
  (or a cell has no nav entry).

  Specimens are display dummies by design: the cell's overlay link swallows
  the pointer (the inner wrapper is pointer-events-none), so a click means
  "go to the docs", never "operate the demo" — the doc pages own the
  playgrounds. Overlay-only components (Dialog, Drawer, CommandPalette,
  Toast …) and viewport-scale ones (Sidebar, SidebarLayout, Planner) are
  token-built miniature sketches instead, a pattern this page already
  established for Dialog/Popover/Tooltip.
-->
<script lang="ts">
  import {
    A2UI_CATALOG_ID,
    A2UIView,
    Accordion,
    AccordionItem,
    Alert,
    AreaChart,
    ArrowUpRightIcon,
    Avatar,
    AvatarGroup,
    Badge,
    BarChart,
    Breadcrumb,
    Button,
    ButtonGroup,
    Calendar,
    Card,
    ChartFrame,
    Chat,
    ChatMessage,
    type ChatMessageData,
    ChatMessageList,
    type ChatReasoningPart,
    type ChatToolCallPart,
    Checkbox,
    CitationChip,
    CodeBlock,
    Collapsible,
    Combobox,
    CompositionBar,
    CopyButton,
    CurrencyInput,
    DatePicker,
    DateRangePicker,
    DonutChart,
    EmptyState,
    FileUpload,
    FormField,
    GuideBeacon,
    GuideMarker,
    GuideProvider,
    InboxIcon,
    Input,
    JourneyTimeline,
    Kbd,
    LineChart,
    Link,
    LocaleSwitcher,
    Menu,
    NumberInput,
    Pagination,
    PinInput,
    Progress,
    PromptInput,
    QRCode,
    RadioGroup,
    RadioItem,
    ReasoningDisclosure,
    Sankey,
    Scroller,
    ScrollSpy,
    SearchIcon,
    SegmentGroup,
    SegmentItem,
    Select,
    Separator,
    Sidenote,
    Skeleton,
    Slider,
    Sparkline,
    SpecTable,
    Spinner,
    SplitPane,
    StatTile,
    Stepper,
    StepperStep,
    StreamingMarkdown,
    Tab,
    TabItem,
    TableOfContents,
    TabPanel,
    Textarea,
    ThemeSwitcher,
    TimeInput,
    Toggle,
    Toolbar,
    ToolCallCard,
    URBICON_A2UI_CATALOG_ID,
    urbiconA2uiCatalog
  } from '@urbicon-ui/blocks';
  import { BLOCKS_COMPONENT_COUNT, navigationItems } from '#lib/navigation.js';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';

  // ── Chapters — derived from the sidebar nav (single source of truth) ──
  const blocksGroups = navigationItems.find((item) => item.href === '/blocks')?.children ?? [];

  // One honest trait line per chapter — architecture facts from
  // docs/COMPONENT-FAMILIES.md, phrased at group (not family) precision.
  const CHAPTER_TRAITS: Record<string, string> = {
    Form: 'hold a value · modify tier',
    Actions: 'dispatch actions · commit tier',
    Overlay: 'top layer · focus managed',
    Feedback: 'status & ambient · fixed geometry',
    Layout: 'architectural surfaces · contain tier',
    Navigation: 'where you are · roving focus',
    Display: 'data, time & identity',
    AI: 'streams & agent surfaces · untrusted by default'
  };

  const chapters = blocksGroups.map((group) => ({
    name: group.name,
    slug: group.name.toLowerCase(),
    count: group.children?.length ?? 0,
    traits: CHAPTER_TRAITS[group.name] ?? ''
  }));

  // ── Scrollspy for the chapter register ────────────────────────────
  // Before the first section crosses the trigger line, `active` is '' → fall back to
  // the first chapter so the register never renders without a current mark.
  const spy = new ScrollSpy(() => chapters.map((chapter) => chapter.slug));
  const activeChapter = $derived(spy.active || (chapters[0]?.slug ?? ''));

  // DEV-only completeness gate: every nav entry needs a specimen cell and
  // every cell a nav entry — a new component added to navigation.ts without
  // a specimen (or vice versa) fails loud in the console instead of silently
  // shipping an incomplete catalogue.
  $effect(() => {
    if (!import.meta.env?.DEV) return;
    const cells = new Set(
      Array.from(document.querySelectorAll('[data-specimen]')).map((el) =>
        el.getAttribute('data-specimen')
      )
    );
    const nav = new Set<string>();
    for (const group of blocksGroups) {
      for (const item of group.children ?? []) {
        nav.add(item.name);
        if (!cells.has(item.name)) {
          console.error(`[specimen book] nav entry "${item.name}" (${group.name}) has no cell`);
        }
      }
    }
    for (const name of cells) {
      if (name && !nav.has(name)) {
        console.error(`[specimen book] cell "${name}" has no entry in navigation.ts`);
      }
    }
  });

  // ── Catalogue cell grammar ─────────────────────────────────────────
  // Cells share hairlines via the grid's 1px gaps over a border-coloured
  // ground — no radius, no elevation, no lift. Hover is a room-tinted field
  // + the arrow; the overlay link owns the pointer.
  const grid =
    'grid grid-flow-dense grid-cols-1 auto-rows-[160px] gap-px ' +
    'border border-border-subtle bg-border-subtle sm:grid-cols-2 lg:grid-cols-4';

  const cell =
    'group relative isolate flex flex-col overflow-hidden bg-surface-base p-5 ' +
    'transition-colors duration-[var(--blocks-duration-fast,150ms)] hover:bg-primary-subtle';
  const cellLg = `${cell} row-span-2 sm:col-span-2`;
  const cellWd = `${cell} sm:col-span-2`;
  const cellRow = `${cell} sm:col-span-2 lg:col-span-4`;
  const cellTall = `${cell} row-span-3 sm:col-span-2`;

  const cellLink =
    'absolute inset-0 z-[1] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary';

  // Specimens are display dummies: `inert` (set on every cell's inner wrapper)
  // removes their controls from tab order and the accessibility tree, so the
  // only interactive element per cell is the overlay link with its aria-label.
  const inner = 'relative z-[2] flex h-full flex-col pointer-events-none';
  const demo = 'flex flex-1 items-center justify-center';

  // ── Specimen data — one small studio universe, deterministic ──────
  const kickoff = new Date('2026-07-09T00:00:00');
  const reviewRange = {
    start: new Date('2026-07-09T00:00:00'),
    end: new Date('2026-07-14T00:00:00')
  };

  // Scroller specimen — enough token-layer chips that the row has to scroll
  // even at the wide cell width (6 × 7.5rem > the 2-column cell).
  const scrollerItems = [
    { id: 'foundation', label: 'Foundation', note: 'OKLCH ramps' },
    { id: 'semantic', label: 'Semantic', note: 'light-dark()' },
    { id: 'interaction', label: 'Interaction', note: 'hover & focus' },
    { id: 'motion', label: 'Motion', note: 'mint presets' },
    { id: 'elevation', label: 'Elevation', note: 'shadow scale' },
    { id: 'zindex', label: 'Z-index', note: 'layer tokens' }
  ];

  const calendarValue = new Date('2026-07-09T00:00:00');
  const calendarEvents = [
    {
      id: 'review',
      title: 'Design review',
      start: new Date('2026-07-10T00:00:00'),
      allDay: true,
      categoryId: 'studio'
    },
    {
      id: 'handoff',
      title: 'Handoff',
      start: new Date('2026-07-21T00:00:00'),
      allDay: true,
      categoryId: 'studio'
    }
  ];
  const calendarCategories = [{ id: 'studio', label: 'Studio', color: 'var(--color-primary)' }];

  const barData = [
    { label: 'Q1', values: [38, 22] },
    { label: 'Q2', values: [52, 28] },
    { label: 'Q3', values: [44, 25] },
    { label: 'Q4', values: [61, 31] }
  ];
  const barSeries = [{ label: 'Revenue' }, { label: 'Costs' }];

  const areaData = [
    { label: 'Jan', values: [12, 8] },
    { label: 'Feb', values: [16, 9] },
    { label: 'Mar', values: [14, 12] },
    { label: 'Apr', values: [21, 13] },
    { label: 'May', values: [19, 16] },
    { label: 'Jun', values: [26, 18] }
  ];
  const areaSeries = [{ label: 'New' }, { label: 'Returning' }];

  const lineData = [
    { label: 'Mon', values: [42] },
    { label: 'Tue', values: [38] },
    { label: 'Wed', values: [51] },
    { label: 'Thu', values: [46] },
    { label: 'Fri', values: [58] }
  ];

  const donutData = [
    { label: 'Direct', value: 45 },
    { label: 'Search', value: 30 },
    { label: 'Referral', value: 25 }
  ];

  const sankeyNodes = [
    { id: 'search', label: 'Search', intent: 'primary' as const },
    { id: 'direct', label: 'Direct', intent: 'neutral' as const },
    { id: 'site', label: 'Site', intent: 'success' as const }
  ];
  const sankeyLinks = [
    { source: 'search', target: 'site', value: 64 },
    { source: 'direct', target: 'site', value: 36 }
  ];

  const usage = [4, 6, 5, 9, 7, 12, 10, 15, 13, 18];

  const compositionItems = [
    { label: 'Documents', value: 412, intent: 'primary' as const },
    { label: 'Media', value: 264, intent: 'secondary' as const },
    { label: 'Other', value: 98, intent: 'success' as const }
  ];

  // ResourceTimeline sketch — three lanes over a seven-day window. `place` is
  // the grid placement of a bar in the overlay grid: column 1 is the lane
  // column, so day N starts at line N + 1.
  const timelineLanes = [
    { id: 'lane-1', label: 'w-7' },
    { id: 'lane-2', label: 'w-5' },
    { id: 'lane-3', label: 'w-8' }
  ];

  const timelineBars = [
    { id: 'bar-1', tone: 'bg-primary/70', place: 'row-start-1 col-start-2 col-span-3' },
    { id: 'bar-2', tone: 'bg-primary/30', place: 'row-start-2 col-start-4 col-span-4' },
    { id: 'bar-3', tone: 'bg-primary/70', place: 'row-start-3 col-start-2 col-span-2' },
    { id: 'bar-4', tone: 'bg-text-tertiary/20', place: 'row-start-3 col-start-6 col-span-3' }
  ];

  const journeyItems = [
    { id: 'brief', title: 'Brief', status: 'complete' as const, focusable: false },
    { id: 'design', title: 'Design', status: 'active' as const, focusable: false },
    { id: 'build', title: 'Build', status: 'pending' as const, focusable: false }
  ];

  // ── AI chapter specimens — one tiny conversation universe ──────────
  const aiMessages: ChatMessageData[] = [
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'How do I theme the buttons?' }] },
    {
      id: 'a1',
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Register a **preset** on the provider and reference it by name.' }
      ]
    }
  ];

  const singleMessage: ChatMessageData = {
    id: 'a2',
    role: 'assistant',
    parts: [
      { type: 'text', text: 'You can override a single slot with `slotClasses` — no full rebuild.' }
    ]
  };

  const streamingMarkdownDemo = `### Theming
Tokens switch light and dark automatically:

- \`bg-surface-base\`
- \`text-text-primary\``;

  const toolCallDemo: ChatToolCallPart = {
    type: 'tool-call',
    id: 'weather-1',
    name: 'get_weather',
    state: 'complete',
    input: { city: 'Berlin' },
    output: { temperature: 21 }
  };

  const reasoningDemo: ChatReasoningPart = {
    type: 'reasoning',
    durationMs: 3000,
    text: 'A single DatePicker binds one date — the range preset keeps one popover for both bounds.'
  };

  const citationDemo = {
    id: '1',
    title: 'Design tokens reference',
    url: 'https://ui.urbicon.de/customization/tokens',
    snippet: 'Semantic tokens switch light and dark via light-dark().'
  };

  // A2UIView specimen — a settled, catalog-conformant sign-in surface (the agent
  // emitted data, not code) rendered from an accumulated envelope array, here
  // against the opt-in Urbicon-native catalog: real intents/variants + Input.
  const a2uiFormDemo: unknown[] = [
    { version: '1.0', createSurface: { surfaceId: 'sb', catalogId: URBICON_A2UI_CATALOG_ID } },
    {
      version: '1.0',
      updateComponents: {
        surfaceId: 'sb',
        components: [
          { id: 'root', component: 'Card', variant: 'elevated', child: 'col' },
          { id: 'col', component: 'Column', children: ['title', 'email', 'submit'] },
          { id: 'title', component: 'Text', text: 'Welcome back', variant: 'h4' },
          {
            id: 'email',
            component: 'Input',
            label: 'Email',
            inputType: 'email',
            value: { '@path': '/email' }
          },
          { id: 'submit_label', component: 'Text', text: 'Sign in' },
          {
            id: 'submit',
            component: 'Button',
            intent: 'primary',
            child: 'submit_label',
            action: { event: { name: 'signin', context: {} } }
          }
        ]
      }
    },
    { version: '1.0', updateDataModel: { surfaceId: 'sb', value: { email: '' } } }
  ];

  // Fault-chip specimen — `Video` is outside the subset, so it renders as a
  // visible fault chip instead of anything the catalog never sanctioned.
  const a2uiFaultDemo: unknown[] = [
    { version: '1.0', createSurface: { surfaceId: 'sbx', catalogId: A2UI_CATALOG_ID } },
    {
      version: '1.0',
      updateComponents: {
        surfaceId: 'sbx',
        components: [
          { id: 'root', component: 'Card', child: 'clip' },
          { id: 'clip', component: 'Video', url: 'https://example.com/tour.mp4' }
        ]
      }
    }
  ];
</script>

<SeoMeta
  title="Blocks"
  description={`${BLOCKS_COMPONENT_COUNT} Svelte 5 + Tailwind 4 components — form controls to charts. Interactive, accessible, token-driven.`}
/>

<!-- Color Rooms hero field — full-width band flush to the app sidebar; the
     inner wrapper re-aligns with the body column below. -->
<div data-room-hero>
  <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
    <p class="meta-marker text-text-tertiary text-xs font-medium tracking-wider uppercase">
      Specimen book — Svelte 5 · Tailwind 4 · zero third-party dependencies
    </p>
    <div class="mt-4 flex items-center gap-3">
      <h1 class="text-text-primary text-4xl font-bold tracking-tight sm:text-5xl">Blocks</h1>
      <span
        data-room-chip
        class="bg-primary/10 text-primary rounded-full px-3 py-1 text-xs font-semibold"
      >
        {BLOCKS_COMPONENT_COUNT}
      </span>
    </div>
    <p class="text-text-secondary mt-4 max-w-xl text-base sm:text-lg">
      The complete set as living specimens. Every cell renders the real component and links to its
      page — props, variants, playground.
    </p>
  </div>
</div>

<!-- Chapter register — sticky mono rail, scrollspy marks the active chapter.
     In the rooms skin [data-room-register] extends the hero field and stays a
     colour band while pinned; in the bare library skin it falls back to the
     paper + hairline declared here. -->
<nav
  data-room-register
  aria-label="Component chapters"
  class="bg-surface-base border-border-hairline sticky top-(--sidebar-layout-header-h) z-[var(--z-sticky)] border-b"
>
  <!-- overflow-x-auto forces overflow-y to auto as well, so the strip must not
       overflow vertically by even 1px — classic-scrollbar systems would render
       a vertical bar for it. The links therefore carry no -mb-px overhang (a
       scroll container clips it anyway, it can never overlap the nav hairline
       below); the active border-b-2 sits fully inside, flush on the hairline. -->
  <div
    class="mx-auto flex max-w-7xl items-baseline gap-x-6 overflow-x-auto overflow-y-hidden px-4 sm:px-6 lg:px-8"
  >
    {#each chapters as chapter (chapter.slug)}
      <a
        href="#{chapter.slug}"
        aria-current={activeChapter === chapter.slug ? 'true' : undefined}
        class="text-text-secondary hover:text-text-primary aria-[current]:border-primary aria-[current]:text-primary border-b-2 border-transparent py-2.5 font-mono text-[11.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase transition-colors"
      >
        {chapter.name}
        <span class="text-text-tertiary ml-0.5">{chapter.count}</span>
      </a>
    {/each}
  </div>
</nav>

<!-- `--docs-anchor-offset` is the same contract DocsLayout publishes on its
     pages: how far below the viewport top a chapter jump has to land to clear
     what is pinned above it. This page builds its own shell, so it declares its
     own — the register's height on top of the mobile header. The chapters' own
     `pt-14` supplies the breathing room, which is why nothing is added here.
     It used to be this calc() written out at all eight chapters.

     2.5rem is MEASURED, not derived: the register declares no height of its own
     (its links' `py-2.5` and the 11.5px line make it), so this number can only
     be taken from the rendered strip — 40.25px at 1400px, the odd quarter being
     its border. The eight copies said 3.25rem, which was 11.75px of nothing
     above every chapter heading; deduplicating them carried the wrong value
     forward until it was checked in the browser. Re-measure it if the register's
     type or padding changes. -->
<div
  class="mx-auto max-w-7xl px-4 pb-12 [--docs-anchor-offset:calc(var(--sidebar-layout-header-h)+2.5rem)] sm:px-6 lg:px-8"
>
  {#snippet arrow()}
    <ArrowUpRightIcon
      class="text-text-quaternary h-3.5 w-3.5 -translate-x-1 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100"
    />
  {/snippet}

  {#snippet heading(name: string)}
    <div class="mb-3 flex items-center justify-between">
      <span
        class="text-text-tertiary group-hover:text-text-secondary text-2xs font-mono font-medium tracking-[0.08em] uppercase transition-colors duration-200"
        >{name}</span
      >
      {@render arrow()}
    </div>
  {/snippet}

  {#snippet chapterHead(index: number)}
    {const chapter = $derived(chapters[index])}
    <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 pt-14 pb-4">
      <h2
        id="{chapter.slug}-title"
        class="text-text-primary text-2xl font-bold tracking-tight sm:text-3xl"
      >
        {chapter.name}
      </h2>
      <p class="text-text-tertiary text-2xs font-mono tracking-[0.08em] uppercase">
        {chapter.count} components · {chapter.traits}
      </p>
    </div>
  {/snippet}

  <!-- ════════════════════════ Form ════════════════════════ -->
  <section
    id="form"
    data-chapter
    aria-labelledby="form-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(0)}
    <div class={grid}>
      <!-- FileUpload ── 2×2 -->
      <div class={cellLg} data-specimen="FileUpload">
        <a
          href={resolve('/blocks/components/file-upload')}
          class={cellLink}
          aria-label="FileUpload docs"
        ></a>
        <div class={inner} inert>
          {@render heading('FileUpload')}
          <div class="flex flex-1 flex-col justify-center">
            <FileUpload
              title="Drop files to upload"
              description="PDF, PNG — up to 10 MB"
              maxFileSize={10 * 1024 * 1024}
            />
          </div>
        </div>
      </div>

      <!-- Input ── 2×1 -->
      <div class={cellWd} data-specimen="Input">
        <a href={resolve('/blocks/primitives/input')} class={cellLink} aria-label="Input docs"></a>
        <div class={inner} inert>
          {@render heading('Input')}
          <div class="flex flex-1 flex-col justify-center">
            <Input label="Email" placeholder="ada@atelier.example" size="sm" />
          </div>
        </div>
      </div>

      <!-- Select ── 2×1 -->
      <div class={cellWd} data-specimen="Select">
        <a href={resolve('/blocks/primitives/select')} class={cellLink} aria-label="Select docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Select')}
          <div class="flex flex-1 flex-col justify-center">
            <Select
              label="Region"
              size="sm"
              value="fra"
              options={[
                { label: 'Frankfurt', value: 'fra' },
                { label: 'Amsterdam', value: 'ams' },
                { label: 'Oslo', value: 'osl' }
              ]}
            />
          </div>
        </div>
      </div>

      <!-- DatePicker ── 2×1 -->
      <div class={cellWd} data-specimen="DatePicker">
        <a
          href={resolve('/blocks/components/date-picker')}
          class={cellLink}
          aria-label="DatePicker docs"
        ></a>
        <div class={inner} inert>
          {@render heading('DatePicker')}
          <div class="flex flex-1 flex-col justify-center">
            <DatePicker value={kickoff} label="Kickoff" size="sm" clearable={false} />
          </div>
        </div>
      </div>

      <!-- DateRangePicker ── 2×1 -->
      <div class={cellWd} data-specimen="DateRangePicker">
        <a
          href={resolve('/blocks/components/date-range-picker')}
          class={cellLink}
          aria-label="DateRangePicker docs"
        ></a>
        <div class={inner} inert>
          {@render heading('DateRangePicker')}
          <div class="flex flex-1 flex-col justify-center">
            <DateRangePicker
              value={reviewRange}
              label="Review window"
              size="sm"
              clearable={false}
            />
          </div>
        </div>
      </div>

      <!-- Combobox ── 2×1 -->
      <div class={cellWd} data-specimen="Combobox">
        <a href={resolve('/blocks/primitives/combobox')} class={cellLink} aria-label="Combobox docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Combobox')}
          <div class="flex flex-1 flex-col justify-center">
            <Combobox
              label="Assignee"
              size="sm"
              placeholder="Search people…"
              options={[
                { label: 'Ada Lovelace', value: 'ada' },
                { label: 'Grace Hopper', value: 'grace' },
                { label: 'Margaret Hamilton', value: 'margaret' }
              ]}
            />
          </div>
        </div>
      </div>

      <!-- CurrencyInput ── 2×1 -->
      <div class={cellWd} data-specimen="CurrencyInput">
        <a
          href={resolve('/blocks/components/currency-input')}
          class={cellLink}
          aria-label="CurrencyInput docs"
        ></a>
        <div class={inner} inert>
          {@render heading('CurrencyInput')}
          <div class="flex flex-1 flex-col justify-center">
            <CurrencyInput label="Budget" value={123456} currency="EUR" size="sm" />
          </div>
        </div>
      </div>

      <!-- NumberInput ── 2×1 -->
      <div class={cellWd} data-specimen="NumberInput">
        <a
          href={resolve('/blocks/components/number-input')}
          class={cellLink}
          aria-label="NumberInput docs"
        ></a>
        <div class={inner} inert>
          {@render heading('NumberInput')}
          <div class="flex flex-1 flex-col justify-center">
            <NumberInput label="Seats" value={12} min={1} max={64} size="sm" />
          </div>
        </div>
      </div>

      <!-- TimeInput ── 2×1 -->
      <div class={cellWd} data-specimen="TimeInput">
        <a
          href={resolve('/blocks/components/time-input')}
          class={cellLink}
          aria-label="TimeInput docs"
        ></a>
        <div class={inner} inert>
          {@render heading('TimeInput')}
          <div class="flex flex-1 flex-col justify-center">
            <TimeInput label="Stand-up" value="09:30" size="sm" />
          </div>
        </div>
      </div>

      <!-- Slider ── 2×1 -->
      <div class={cellWd} data-specimen="Slider">
        <a href={resolve('/blocks/primitives/slider')} class={cellLink} aria-label="Slider docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Slider')}
          <div class="flex flex-1 flex-col justify-center">
            <Slider
              value={64}
              min={0}
              max={100}
              label="Grid density"
              showValue
              formatValue={(v) => `${v}%`}
            />
          </div>
        </div>
      </div>

      <!-- Textarea ── 2×1 -->
      <div class={cellWd} data-specimen="Textarea">
        <a href={resolve('/blocks/primitives/textarea')} class={cellLink} aria-label="Textarea docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Textarea')}
          <div class="flex flex-1 flex-col justify-center">
            <Textarea placeholder="What changed in this revision?" minRows={2} />
          </div>
        </div>
      </div>

      <!-- FormField ── 2×1 -->
      <div class={cellWd} data-specimen="FormField">
        <a
          href={resolve('/blocks/primitives/form-field')}
          class={cellLink}
          aria-label="FormField docs"
        ></a>
        <div class={inner} inert>
          {@render heading('FormField')}
          <div class="flex flex-1 flex-col justify-center">
            <FormField label="API key" helper="Stored locally, never synced.">
              {#snippet children({ id, describedBy, invalid })}
                <input
                  {id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  value="uib_9f3k…"
                  readonly
                  class="rounded-modify border-border-default bg-surface-elevated text-text-primary w-full border px-3 py-1.5 font-mono text-sm"
                />
              {/snippet}
            </FormField>
          </div>
        </div>
      </div>

      <!-- RadioGroup ── 2×1 -->
      <div class={cellWd} data-specimen="RadioGroup">
        <a
          href={resolve('/blocks/primitives/radio-group')}
          class={cellLink}
          aria-label="RadioGroup docs"
        ></a>
        <div class={inner} inert>
          {@render heading('RadioGroup')}
          <div class="flex flex-1 flex-col justify-center">
            <RadioGroup label="Plan" value="pro" orientation="horizontal" size="sm">
              <RadioItem value="free" label="Free" />
              <RadioItem value="pro" label="Pro" />
              <RadioItem value="team" label="Team" />
            </RadioGroup>
          </div>
        </div>
      </div>

      <!-- PinInput ── 2×1 · mid-entry, four of six cells filled -->
      <div class={cellWd} data-specimen="PinInput">
        <a
          href={resolve('/blocks/components/pin-input')}
          class={cellLink}
          aria-label="PinInput docs"
        ></a>
        <div class={inner} inert>
          {@render heading('PinInput')}
          <div class="flex flex-1 flex-col justify-center">
            <PinInput label="Verification code" value="4921" size="sm" />
          </div>
        </div>
      </div>

      <!-- Checkbox ── 1×1 -->
      <div class={cell} data-specimen="Checkbox">
        <a href={resolve('/blocks/primitives/checkbox')} class={cellLink} aria-label="Checkbox docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Checkbox')}
          <div class="flex flex-1 flex-col items-center justify-center gap-3">
            <Checkbox checked={true} slotClasses={{ box: 'rounded-full' }} />
            <Checkbox checked={true} slotClasses={{ box: 'w-7 h-7 rounded-md', icon: 'w-5 h-5' }} />
            <Checkbox checked={false} />
          </div>
        </div>
      </div>

      <!-- Toggle ── 1×1 -->
      <div class={cell} data-specimen="Toggle">
        <a href={resolve('/blocks/primitives/toggle')} class={cellLink} aria-label="Toggle docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Toggle')}
          <div class="flex flex-1 flex-col items-center justify-center gap-3">
            <Toggle checked={true} />
            <Toggle checked={false} />
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ════════════════════════ Actions ════════════════════════ -->
  <section
    id="actions"
    data-chapter
    aria-labelledby="actions-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(1)}
    <div class={grid}>
      <!-- Button ── 2×2 -->
      <div class={cellLg} data-specimen="Button">
        <a href={resolve('/blocks/primitives/button')} class={cellLink} aria-label="Button docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Button')}
          <div class="flex flex-1 flex-col items-center justify-center gap-3.5">
            <Button intent="primary" mint={['scale', 'ripple']}>Save changes</Button>
            <Button variant="outlined">Cancel</Button>
            <Button variant="ghost" intent="danger">Delete project</Button>
          </div>
        </div>
      </div>

      <!-- CommandPalette ── 2×2 · overlay-only, token-built sketch -->
      <div class={cellLg} data-specimen="CommandPalette">
        <a
          href={resolve('/blocks/components/command-palette')}
          class={cellLink}
          aria-label="CommandPalette docs"
        ></a>
        <div class={inner} inert>
          {@render heading('CommandPalette')}
          <div class={demo}>
            <div
              class="border-border-subtle bg-surface-overlay w-full max-w-[300px] overflow-hidden rounded-lg border shadow-(--blocks-shadow-md)"
            >
              <div class="border-border-hairline flex items-center gap-2 border-b px-3 py-2.5">
                <SearchIcon class="text-text-tertiary h-3.5 w-3.5" />
                <span class="text-text-tertiary flex-1 text-xs">Search commands…</span>
                <kbd class="text-text-quaternary text-3xs font-mono">⌘K</kbd>
              </div>
              <div class="p-1.5 text-xs">
                <div
                  class="bg-surface-selected text-text-primary flex items-center justify-between rounded-md px-2.5 py-1.5"
                >
                  <span>New file</span>
                  <kbd class="text-text-quaternary text-3xs font-mono">⌘N</kbd>
                </div>
                <div class="text-text-secondary flex items-center justify-between px-2.5 py-1.5">
                  <span>Toggle theme</span>
                  <kbd class="text-text-quaternary text-3xs font-mono">⌘T</kbd>
                </div>
                <div class="text-text-secondary flex items-center justify-between px-2.5 py-1.5">
                  <span>Open settings</span>
                  <kbd class="text-text-quaternary text-3xs font-mono">⌘,</kbd>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Menu ── 2×1 -->
      <div class={cellWd} data-specimen="Menu">
        <a href={resolve('/blocks/primitives/menu')} class={cellLink} aria-label="Menu docs"></a>
        <div class={inner} inert>
          {@render heading('Menu')}
          <div class={demo}>
            <Menu
              items={[
                { label: 'Edit', onSelect: () => {} },
                { label: 'Duplicate', onSelect: () => {} },
                { label: 'Archive', onSelect: () => {} }
              ]}
              placeholder="Actions"
              size="sm"
              class="w-full"
            />
          </div>
        </div>
      </div>

      <!-- Toolbar ── 2×1 -->
      <div class={cellWd} data-specimen="Toolbar">
        <a href={resolve('/blocks/primitives/toolbar')} class={cellLink} aria-label="Toolbar docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Toolbar')}
          <div class={demo}>
            <Toolbar aria-label="Formatting">
              <Button variant="ghost" size="xs" intent="primary"><b>B</b></Button>
              <Button variant="ghost" size="xs"><em>I</em></Button>
              <Button variant="ghost" size="xs"><u>U</u></Button>
              <Separator orientation="vertical" size="sm" />
              <Button variant="ghost" size="xs">Left</Button>
              <Button variant="ghost" size="xs">Center</Button>
            </Toolbar>
          </div>
        </div>
      </div>

      <!-- ButtonGroup ── 2×1 -->
      <div class={cellWd} data-specimen="ButtonGroup">
        <a
          href={resolve('/blocks/primitives/button-group')}
          class={cellLink}
          aria-label="ButtonGroup docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ButtonGroup')}
          <div class={demo}>
            <ButtonGroup>
              <Button size="sm" intent="primary">Left</Button>
              <Button size="sm" intent="primary" variant="outlined">Center</Button>
              <Button size="sm" intent="primary" variant="outlined">Right</Button>
            </ButtonGroup>
          </div>
        </div>
      </div>

      <!-- CopyButton ── 2×1 · beside the string it copies -->
      <div class={cellWd} data-specimen="CopyButton">
        <a
          href={resolve('/blocks/components/copy-button')}
          class={cellLink}
          aria-label="CopyButton docs"
        ></a>
        <div class={inner} inert>
          {@render heading('CopyButton')}
          <div class={demo}>
            <div
              class="border-border-subtle bg-surface-elevated flex items-center gap-2 rounded-lg border py-1 pr-1 pl-3"
            >
              <code class="text-text-secondary font-mono text-xs">bun add @urbicon-ui/blocks</code>
              <CopyButton value="bun add @urbicon-ui/blocks" size="xs" variant="ghost" />
            </div>
          </div>
        </div>
      </div>

      <!-- ThemeSwitcher ── 1×1 -->
      <div class={cell} data-specimen="ThemeSwitcher">
        <a
          href={resolve('/blocks/components/theme-switcher')}
          class={cellLink}
          aria-label="ThemeSwitcher docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ThemeSwitcher')}
          <div class={demo}>
            <ThemeSwitcher size="md" variant="outlined" />
          </div>
        </div>
      </div>

      <!-- LocaleSwitcher ── 1×1 -->
      <div class={cell} data-specimen="LocaleSwitcher">
        <a
          href={resolve('/blocks/components/locale-switcher')}
          class={cellLink}
          aria-label="LocaleSwitcher docs"
        ></a>
        <div class={inner} inert>
          {@render heading('LocaleSwitcher')}
          <div class={demo}>
            <LocaleSwitcher size="sm" showFlag variant="outlined" />
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ════════════════════════ Overlay ════════════════════════ -->
  <section
    id="overlay"
    data-chapter
    aria-labelledby="overlay-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(2)}
    <div class={grid}>
      <!-- ConfirmDialog ── 2×1 · overlay-only, token-built sketch -->
      <div class={cellWd} data-specimen="ConfirmDialog">
        <a
          href={resolve('/blocks/primitives/confirm-dialog')}
          class={cellLink}
          aria-label="ConfirmDialog docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ConfirmDialog')}
          <div class={demo}>
            <div
              class="border-border-subtle bg-surface-overlay w-full max-w-[240px] rounded-lg border p-3.5 shadow-(--blocks-shadow-sm)"
            >
              <p class="text-text-primary text-xs font-bold">Delete project?</p>
              <p class="text-text-secondary text-2xs mt-1">This can't be undone.</p>
              <div class="mt-3 flex justify-end gap-1.5">
                <span
                  class="border-border-default text-text-secondary text-2xs rounded-md border px-2.5 py-1"
                  >Cancel</span
                >
                <span class="bg-danger text-text-on-fill text-2xs rounded-md px-2.5 py-1"
                  >Delete</span
                >
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Guide ── 2×1 · beacon + marker render inert without a provider -->
      <div class={cellWd} data-specimen="Guide">
        <a href={resolve('/blocks/components/guide')} class={cellLink} aria-label="Guide docs"></a>
        <div class={inner} inert>
          {@render heading('Guide')}
          <div class="flex flex-1 items-center justify-center gap-8">
            <!-- Marker + beacon need a Guide context to render; a bare provider
                 (internal controller, no tour) keeps them purely presentational. -->
            <GuideProvider>
              <span class="text-text-primary inline-flex items-center gap-2 text-sm">
                Billing <GuideMarker for="billing" article="billing-help" />
              </span>
              <span class="text-text-primary relative inline-flex items-center gap-2.5 text-sm">
                Rooms theme <GuideBeacon size="md" />
              </span>
            </GuideProvider>
          </div>
        </div>
      </div>

      <!-- Drawer ── 2×1 · overlay-only, token-built sketch -->
      <div class={cellWd} data-specimen="Drawer">
        <a href={resolve('/blocks/primitives/drawer')} class={cellLink} aria-label="Drawer docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Drawer')}
          <div class={demo}>
            <div
              class="border-border-subtle bg-surface-quiet relative h-[76px] w-full max-w-[240px] overflow-hidden rounded-lg border"
            >
              <div
                class="border-border-subtle bg-surface-overlay absolute inset-y-0 right-0 w-[45%] border-l p-2.5 shadow-(--blocks-shadow-md)"
              >
                <div class="bg-text-primary/25 h-2 w-12 rounded"></div>
                <div class="bg-text-tertiary/15 mt-2 h-1.5 w-full rounded"></div>
                <div class="bg-text-tertiary/15 mt-1.5 h-1.5 w-3/4 rounded"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Dialog ── 1×1 · overlay-only, token-built sketch -->
      <div class={cell} data-specimen="Dialog">
        <a href={resolve('/blocks/primitives/dialog')} class={cellLink} aria-label="Dialog docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Dialog')}
          <div class={demo}>
            <div
              class="border-border-subtle bg-surface-overlay w-full max-w-[130px] overflow-hidden rounded-lg border shadow-(--blocks-shadow-sm)"
            >
              <div class="from-primary to-primary-emphasis h-1.5 bg-linear-to-r"></div>
              <div class="p-2.5">
                <div class="bg-text-primary/20 mb-1.5 h-2 w-14 rounded"></div>
                <div class="bg-text-tertiary/10 mb-2.5 h-1.5 w-full rounded"></div>
                <div class="flex justify-end gap-1.5">
                  <div class="bg-border-default h-4 w-10 rounded"></div>
                  <div class="bg-primary h-4 w-10 rounded"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Popover ── 1×1 · overlay-only, token-built sketch -->
      <div class={cell} data-specimen="Popover">
        <a href={resolve('/blocks/primitives/popover')} class={cellLink} aria-label="Popover docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Popover')}
          <div class="flex flex-1 flex-col items-center justify-center gap-1.5">
            <div
              class="border-border-subtle bg-surface-overlay rounded-lg border p-2.5 shadow-(--blocks-shadow-sm)"
            >
              <div class="mb-1.5 flex items-center gap-2">
                <div class="bg-success h-2 w-2 rounded-full"></div>
                <div class="bg-text-tertiary/20 h-1.5 w-16 rounded"></div>
              </div>
              <div class="bg-text-tertiary/10 h-1.5 w-12 rounded"></div>
            </div>
            <svg
              aria-hidden="true"
              class="text-surface-overlay h-2 w-3 rotate-180"
              viewBox="0 0 12 8"><path fill="currentColor" d="M6 8 0 0h12z" /></svg
            >
            <Button variant="outlined" size="xs" intent="primary">Trigger</Button>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ════════════════════════ Feedback ════════════════════════ -->
  <section
    id="feedback"
    data-chapter
    aria-labelledby="feedback-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(3)}
    <div class={grid}>
      <!-- EmptyState ── 2×2 -->
      <div class={cellLg} data-specimen="EmptyState">
        <a
          href={resolve('/blocks/components/empty-state')}
          class={cellLink}
          aria-label="EmptyState docs"
        ></a>
        <div class={inner} inert>
          {@render heading('EmptyState')}
          <div class={demo}>
            <EmptyState
              icon={InboxIcon}
              title="No entries yet"
              description="Create the first entry to get started."
              density="compact"
            >
              {#snippet cta()}
                <Button size="sm" intent="primary">New entry</Button>
              {/snippet}
            </EmptyState>
          </div>
        </div>
      </div>

      <!-- Alert ── 2×1 -->
      <div class={cellWd} data-specimen="Alert">
        <a href={resolve('/blocks/primitives/alert')} class={cellLink} aria-label="Alert docs"></a>
        <div class={inner} inert>
          {@render heading('Alert')}
          <div class={demo}>
            <Alert intent="info" title="Draft restored" class="w-full">
              Your unsaved changes from 14:32 were recovered.
            </Alert>
          </div>
        </div>
      </div>

      <!-- Toast ── 2×1 · portal-only (Toaster), token-built sketch -->
      <div class={cellWd} data-specimen="Toast">
        <a href={resolve('/blocks/primitives/toast')} class={cellLink} aria-label="Toast docs"></a>
        <div class={inner} inert>
          {@render heading('Toast')}
          <div class="flex flex-1 flex-col items-center justify-center gap-2">
            <div
              class="border-success/30 bg-success/5 flex w-full max-w-[280px] items-start gap-2 rounded-lg border p-2"
            >
              <div class="bg-success mt-0.5 h-3 w-3 shrink-0 rounded-full"></div>
              <div class="flex-1">
                <div class="bg-success/30 mb-1 h-2 w-12 rounded"></div>
                <div class="bg-text-tertiary/15 h-1.5 w-20 rounded"></div>
              </div>
            </div>
            <div
              class="border-danger/30 bg-danger/5 flex w-full max-w-[280px] items-start gap-2 rounded-lg border p-2"
            >
              <div class="bg-danger mt-0.5 h-3 w-3 shrink-0 rounded-full"></div>
              <div class="flex-1">
                <div class="bg-danger/30 mb-1 h-2 w-10 rounded"></div>
                <div class="bg-text-tertiary/15 h-1.5 w-16 rounded"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Progress ── 2×1 -->
      <div class={cellWd} data-specimen="Progress">
        <a href={resolve('/blocks/primitives/progress')} class={cellLink} aria-label="Progress docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Progress')}
          <div class="flex flex-1 items-center gap-6">
            <Progress
              value={80}
              shape="circular"
              circularSize={64}
              strokeWidth={6}
              intent="primary"
              showValue
            />
            <div class="flex flex-1 flex-col gap-3">
              <Progress value={65} intent="primary" />
              <Progress intent="primary" />
            </div>
          </div>
        </div>
      </div>

      <!-- Skeleton ── 2×1 -->
      <div class={cellWd} data-specimen="Skeleton">
        <a href={resolve('/blocks/primitives/skeleton')} class={cellLink} aria-label="Skeleton docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Skeleton')}
          <div class={demo}>
            <div class="flex w-full items-center gap-3">
              <Skeleton variant="circular" size="md" />
              <div class="flex flex-1 flex-col gap-2">
                <Skeleton variant="text" size="sm" class="w-3/4" />
                <Skeleton variant="text" size="xs" class="w-1/2" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Badge ── 2×1 -->
      <div class={cellWd} data-specimen="Badge">
        <a href={resolve('/blocks/primitives/badge')} class={cellLink} aria-label="Badge docs"></a>
        <div class={inner} inert>
          {@render heading('Badge')}
          <div class={demo}>
            <div class="flex flex-wrap items-center gap-3">
              <Badge intent="success">Online</Badge>
              <Badge intent="warning" variant="soft">Syncing</Badge>
              <Badge intent="danger" variant="outlined">Offline</Badge>
            </div>
          </div>
        </div>
      </div>

      <!-- Spinner ── 2×1 -->
      <div class={cellWd} data-specimen="Spinner">
        <a href={resolve('/blocks/primitives/spinner')} class={cellLink} aria-label="Spinner docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Spinner')}
          <div class="flex flex-1 items-center justify-center gap-6">
            <Spinner size="sm" intent="primary" />
            <Spinner size="md" intent="success" />
            <Spinner size="lg" intent="danger" />
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ════════════════════════ Layout ════════════════════════ -->
  <section
    id="layout"
    data-chapter
    aria-labelledby="layout-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(4)}
    <div class={grid}>
      <!-- Card ── 2×2 (profile composition) -->
      <div class={cellLg} data-specimen="Card">
        <a href={resolve('/blocks/primitives/card')} class={cellLink} aria-label="Card docs"></a>
        <div class={inner} inert>
          {@render heading('Card')}
          <div class={demo}>
            <Card
              unstyled
              class="border-border-subtle bg-surface-elevated w-full overflow-hidden rounded-xl border"
            >
              <div class="from-primary to-success h-16 bg-linear-to-r"></div>
              <div class="px-4 pb-4">
                <div class="-mt-7">
                  <Avatar name="Ada Lovelace" size="lg" class="ring-surface-elevated ring-4" />
                </div>
                <h3 class="text-text-primary mt-2 text-sm font-bold">Ada Lovelace</h3>
                <p class="text-text-tertiary text-xs">Design Engineer</p>
                <div class="mt-3 flex flex-wrap gap-1.5">
                  <Badge size="sm" intent="primary" variant="soft">Svelte</Badge>
                  <Badge size="sm" intent="success" variant="soft">TypeScript</Badge>
                  <Badge size="sm" intent="neutral" variant="soft">Tailwind</Badge>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>

      <!-- Accordion ── 2×1 -->
      <div class={cellWd} data-specimen="Accordion">
        <a
          href={resolve('/blocks/primitives/accordion')}
          class={cellLink}
          aria-label="Accordion docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Accordion')}
          <div class="flex flex-1 items-start">
            <Accordion size="sm" class="w-full">
              <AccordionItem value="a1" title="Token-driven theming">
                OKLCH semantic tokens — dark mode included.
              </AccordionItem>
              <AccordionItem value="a2" title="Accessible by default">
                Keyboard navigation and ARIA built in.
              </AccordionItem>
            </Accordion>
          </div>
        </div>
      </div>

      <!-- Collapsible ── 2×1 -->
      <div class={cellWd} data-specimen="Collapsible">
        <a
          href={resolve('/blocks/primitives/collapsible')}
          class={cellLink}
          aria-label="Collapsible docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Collapsible')}
          <div class="flex flex-1 flex-col justify-center">
            <Collapsible title="Advanced options" defaultOpen>
              <p class="text-text-secondary text-sm">
                Region, retention and export settings live here.
              </p>
            </Collapsible>
          </div>
        </div>
      </div>

      <!-- SidebarLayout ── 2×1 · app-shell scale, token-built sketch -->
      <div class={cellWd} data-specimen="SidebarLayout">
        <a
          href={resolve('/blocks/components/sidebar-layout')}
          class={cellLink}
          aria-label="SidebarLayout docs"
        ></a>
        <div class={inner} inert>
          {@render heading('SidebarLayout')}
          <div class={demo}>
            <div
              class="border-border-subtle bg-surface-quiet flex h-[76px] w-full max-w-[240px] overflow-hidden rounded-lg border"
            >
              <div class="border-border-subtle bg-surface-elevated w-[30%] border-r p-2">
                <div class="bg-text-primary/25 h-1.5 w-8 rounded"></div>
                <div class="bg-primary/40 mt-2 h-1.5 w-10 rounded"></div>
                <div class="bg-text-tertiary/15 mt-1.5 h-1.5 w-9 rounded"></div>
                <div class="bg-text-tertiary/15 mt-1.5 h-1.5 w-7 rounded"></div>
              </div>
              <div class="flex-1 p-2.5">
                <div class="bg-text-primary/20 h-2 w-16 rounded"></div>
                <div class="bg-text-tertiary/10 mt-2 h-1.5 w-full rounded"></div>
                <div class="bg-text-tertiary/10 mt-1.5 h-1.5 w-4/5 rounded"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- SplitPane ── 2×1 · a real two-pane split with its handle -->
      <div class={cellWd} data-specimen="SplitPane">
        <a
          href={resolve('/blocks/primitives/split-pane')}
          class={cellLink}
          aria-label="SplitPane docs"
        ></a>
        <div class={inner} inert>
          {@render heading('SplitPane')}
          <div class={demo}>
            <div
              class="border-border-subtle h-[76px] w-full max-w-[240px] overflow-hidden rounded-lg border"
            >
              <SplitPane defaultRatio={0.4} min="20%" max="80%" handleLabel="Resize panes">
                {#snippet start()}
                  <div class="bg-surface-elevated h-full p-2">
                    <div class="bg-text-primary/25 h-1.5 w-8 rounded"></div>
                    <div class="bg-text-tertiary/15 mt-2 h-1.5 w-10 rounded"></div>
                  </div>
                {/snippet}
                {#snippet end()}
                  <div class="bg-surface-quiet h-full p-2">
                    <div class="bg-text-primary/20 h-2 w-12 rounded"></div>
                    <div class="bg-text-tertiary/10 mt-2 h-1.5 w-4/5 rounded"></div>
                  </div>
                {/snippet}
              </SplitPane>
            </div>
          </div>
        </div>
      </div>

      <!-- Scroller ── 2×1 · sized so the row genuinely overflows here -->
      <div class={cellWd} data-specimen="Scroller">
        <a href={resolve('/blocks/primitives/scroller')} class={cellLink} aria-label="Scroller docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Scroller')}
          <div class="flex flex-1 flex-col justify-center">
            <Scroller label="Token layers" itemBasis="7.5rem" gap="sm">
              {#each scrollerItems as item (item.id)}
                <div class="border-border-subtle bg-surface-elevated rounded-lg border px-3 py-2">
                  <p class="text-text-primary text-xs font-medium">{item.label}</p>
                  <p class="text-text-tertiary text-2xs">{item.note}</p>
                </div>
              {/each}
            </Scroller>
          </div>
        </div>
      </div>

      <!-- Sidebar ── 1×1 · fixed-position, token-built sketch -->
      <div class={cell} data-specimen="Sidebar">
        <a href={resolve('/blocks/primitives/sidebar')} class={cellLink} aria-label="Sidebar docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Sidebar')}
          <div class={demo}>
            <div
              class="border-border-subtle bg-surface-elevated h-[76px] w-[68px] rounded-lg border p-2 shadow-(--blocks-shadow-sm)"
            >
              <div class="bg-text-primary/25 h-1.5 w-7 rounded"></div>
              <div class="bg-primary/40 mt-2.5 h-1.5 w-10 rounded"></div>
              <div class="bg-text-tertiary/15 mt-1.5 h-1.5 w-8 rounded"></div>
              <div class="bg-text-tertiary/15 mt-1.5 h-1.5 w-9 rounded"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Separator ── 1×1 -->
      <div class={cell} data-specimen="Separator">
        <a
          href={resolve('/blocks/primitives/separator')}
          class={cellLink}
          aria-label="Separator docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Separator')}
          <div class="flex flex-1 flex-col items-center justify-center gap-3">
            <div class="w-full">
              <Separator size="sm" />
            </div>
            <div class="flex h-6 items-center gap-3">
              <span class="text-text-tertiary text-xs">A</span>
              <Separator orientation="vertical" size="sm" />
              <span class="text-text-tertiary text-xs">B</span>
              <Separator orientation="vertical" size="sm" />
              <span class="text-text-tertiary text-xs">C</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ════════════════════════ Navigation ════════════════════════ -->
  <section
    id="navigation"
    data-chapter
    aria-labelledby="navigation-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(5)}
    <div class={grid}>
      <!-- Tab ── 2×2 -->
      <div class={cellLg} data-specimen="Tab">
        <a href={resolve('/blocks/primitives/tab')} class={cellLink} aria-label="Tab docs"></a>
        <div class={inner} inert>
          {@render heading('Tab')}
          <div class="{demo} w-full">
            <Tab defaultValue="home" size="sm" class="w-full">
              {#snippet tabs()}
                <TabItem value="home">Home</TabItem>
                <TabItem value="explore">Explore</TabItem>
                <TabItem value="library">Library</TabItem>
              {/snippet}
              {#snippet panels()}
                <TabPanel value="home">
                  <p class="text-text-secondary text-sm">
                    The default tab — line variant, token-driven, keyboard-navigable.
                  </p>
                </TabPanel>
                <TabPanel value="explore">
                  <p class="text-text-secondary text-sm">Discover components, patterns, tokens.</p>
                </TabPanel>
                <TabPanel value="library">
                  <p class="text-text-secondary text-sm">Your saved components and presets.</p>
                </TabPanel>
              {/snippet}
            </Tab>
          </div>
        </div>
      </div>

      <!-- Stepper ── 2×2 (vertical, with descriptions) -->
      <div class={cellLg} data-specimen="Stepper">
        <a href={resolve('/blocks/primitives/stepper')} class={cellLink} aria-label="Stepper docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Stepper')}
          <div class="flex flex-1 items-center">
            <Stepper activeStep={1} orientation="vertical" size="sm">
              <StepperStep label="Account" description="Create your login" />
              <StepperStep label="Workspace" description="Name the studio" />
              <StepperStep label="Invite" description="Bring the team" />
            </Stepper>
          </div>
        </div>
      </div>

      <!-- Breadcrumb ── 1×1 -->
      <div class={cell} data-specimen="Breadcrumb">
        <a
          href={resolve('/blocks/primitives/breadcrumb')}
          class={cellLink}
          aria-label="Breadcrumb docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Breadcrumb')}
          <div class={demo}>
            <Breadcrumb
              items={[
                { label: 'Home', href: '#' },
                { label: 'Docs', href: '#' },
                { label: 'Tokens' }
              ]}
              size="sm"
            />
          </div>
        </div>
      </div>

      <!-- Link ── 1×1: both voices, prose and a standalone handle -->
      <div class={cell} data-specimen="Link">
        <a href={resolve('/blocks/primitives/link')} class={cellLink} aria-label="Link docs"></a>
        <div class={inner} inert>
          {@render heading('Link')}
          <div class="{demo} flex-col gap-3">
            <p class="text-text-secondary text-sm">
              Read the <Link href="#">docs</Link> first.
            </p>
            <div class="flex gap-4 text-sm">
              <Link variant="standalone" href="#" active>Overview</Link>
              <Link variant="standalone" href="#">Settings</Link>
            </div>
          </div>
        </div>
      </div>

      <!-- SegmentGroup ── 2×1 -->
      <div class={cellWd} data-specimen="SegmentGroup">
        <a
          href={resolve('/blocks/primitives/segment-group')}
          class={cellLink}
          aria-label="SegmentGroup docs"
        ></a>
        <div class={inner} inert>
          {@render heading('SegmentGroup')}
          <div class={demo}>
            <SegmentGroup value="week" size="sm" ariaLabel="Range">
              <SegmentItem value="day">Day</SegmentItem>
              <SegmentItem value="week">Week</SegmentItem>
              <SegmentItem value="month">Month</SegmentItem>
            </SegmentGroup>
          </div>
        </div>
      </div>

      <!-- Pagination ── 2×1 -->
      <div class={cellWd} data-specimen="Pagination">
        <a
          href={resolve('/blocks/primitives/pagination')}
          class={cellLink}
          aria-label="Pagination docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Pagination')}
          <div class={demo}>
            <Pagination currentPage={2} totalPages={5} size="sm" intent="primary" />
          </div>
        </div>
      </div>

      <!-- TableOfContents ── 2×2 · a chapter and the sections of the current one -->
      <div class={cellLg} data-specimen="TableOfContents">
        <a
          href={resolve('/blocks/components/table-of-contents')}
          class={cellLink}
          aria-label="TableOfContents docs"
        ></a>
        <div class={inner} inert>
          {@render heading('TableOfContents')}
          <div class={demo}>
            <TableOfContents
              activeId="height"
              headings={[
                { id: 'tower', level: 2, text: 'The tower does the work' },
                { id: 'height', level: 3, text: 'Height and pressure' },
                { id: 'reserve', level: 3, text: 'The reserve for a fire' },
                { id: 'pump', level: 2, text: 'What the pump is for' },
                { id: 'night', level: 3, text: 'Filling at night' }
              ]}
            />
          </div>
        </div>
      </div>

      <!-- JourneyTimeline ── 2×1 -->
      <div class={cellWd} data-specimen="JourneyTimeline">
        <a
          href={resolve('/blocks/primitives/journey-timeline')}
          class={cellLink}
          aria-label="JourneyTimeline docs"
        ></a>
        <div class={inner} inert>
          {@render heading('JourneyTimeline')}
          <div class={demo}>
            <JourneyTimeline items={journeyItems} orientation="horizontal" size="sm" />
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ════════════════════════ Display ════════════════════════ -->
  <section
    id="display"
    data-chapter
    aria-labelledby="display-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(6)}
    <div class={grid}>
      <!-- BarChart ── 2×2 -->
      <div class={cellLg} data-specimen="BarChart">
        <a
          href={resolve('/blocks/components/bar-chart')}
          class={cellLink}
          aria-label="BarChart docs"
        ></a>
        <div class={inner} inert>
          {@render heading('BarChart')}
          <div class="flex flex-1 flex-col justify-center">
            <BarChart height={180} data={barData} series={barSeries} />
          </div>
        </div>
      </div>

      <!-- AreaChart ── 2×2 -->
      <div class={cellLg} data-specimen="AreaChart">
        <a
          href={resolve('/blocks/components/area-chart')}
          class={cellLink}
          aria-label="AreaChart docs"
        ></a>
        <div class={inner} inert>
          {@render heading('AreaChart')}
          <div class="flex flex-1 flex-col justify-center">
            <AreaChart height={180} data={areaData} series={areaSeries} stacked />
          </div>
        </div>
      </div>

      <!-- Calendar ── 2×3 (a month grid needs the extra row to breathe) -->
      <div class={cellTall} data-specimen="Calendar">
        <a href={resolve('/blocks/components/calendar')} class={cellLink} aria-label="Calendar docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Calendar')}
          <div class="flex flex-1 items-center justify-center">
            <Calendar
              value={calendarValue}
              defaultMonth={6}
              defaultYear={2026}
              size="sm"
              events={calendarEvents}
              categories={calendarCategories}
            />
          </div>
        </div>
      </div>

      <!-- LineChart ── 2×1 -->
      <div class={cellWd} data-specimen="LineChart">
        <a
          href={resolve('/blocks/components/line-chart')}
          class={cellLink}
          aria-label="LineChart docs"
        ></a>
        <div class={inner} inert>
          {@render heading('LineChart')}
          <div class="flex flex-1 flex-col justify-center">
            <LineChart height={92} data={lineData} />
          </div>
        </div>
      </div>

      <!-- DonutChart ── 2×1 -->
      <div class={cellWd} data-specimen="DonutChart">
        <a
          href={resolve('/blocks/components/donut-chart')}
          class={cellLink}
          aria-label="DonutChart docs"
        ></a>
        <div class={inner} inert>
          {@render heading('DonutChart')}
          <div class={demo}>
            <DonutChart size={92} data={donutData} showLegend={false} showTotal />
          </div>
        </div>
      </div>

      <!-- Sankey ── 2×2 (flows and node labels need real room; width tracks
           the cell via the component's own ResizeObserver) -->
      <div class={cellLg} data-specimen="Sankey">
        <a href={resolve('/blocks/components/sankey')} class={cellLink} aria-label="Sankey docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Sankey')}
          <div class="flex flex-1 flex-col justify-center">
            <Sankey height={220} nodes={sankeyNodes} links={sankeyLinks} />
          </div>
        </div>
      </div>

      <!-- Sparkline ── 2×1 -->
      <div class={cellWd} data-specimen="Sparkline">
        <a
          href={resolve('/blocks/components/sparkline')}
          class={cellLink}
          aria-label="Sparkline docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Sparkline')}
          <div class={demo}>
            <Sparkline
              data={usage}
              area
              showEndPoint
              width={260}
              height={48}
              ariaLabel="Usage trend, last 10 days"
            />
          </div>
        </div>
      </div>

      <!-- StatTile ── 4×1 · a row, as on a dashboard -->
      <div class={cellRow} data-specimen="StatTile">
        <a
          href={resolve('/blocks/components/stat-tile')}
          class={cellLink}
          aria-label="StatTile docs"
        ></a>
        <div class={inner} inert>
          {@render heading('StatTile')}
          <div class="flex flex-1 items-center gap-4 sm:gap-10">
            <StatTile
              label="Projects"
              value="12"
              sublabel="2 new"
              padding="none"
              class="bg-transparent"
            />
            <StatTile
              label="In review"
              value="3"
              sublabel="1 overdue"
              intent="warning"
              padding="none"
              class="bg-transparent"
            />
            <StatTile
              label="Hours this week"
              value="31.5"
              sublabel="of 40"
              padding="none"
              class="bg-transparent max-sm:hidden"
            />
          </div>
        </div>
      </div>

      <!-- CompositionBar ── 2×1 -->
      <div class={cellWd} data-specimen="CompositionBar">
        <a
          href={resolve('/blocks/components/composition-bar')}
          class={cellLink}
          aria-label="CompositionBar docs"
        ></a>
        <div class={inner} inert>
          {@render heading('CompositionBar')}
          <div class="flex flex-1 flex-col justify-center">
            <CompositionBar items={compositionItems} size="sm" showTotal />
          </div>
        </div>
      </div>

      <!-- ChartFrame ── 2×1 (custom marks on the shared frame) -->
      <div class={cellWd} data-specimen="ChartFrame">
        <a
          href={resolve('/blocks/components/chart-frame')}
          class={cellLink}
          aria-label="ChartFrame docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ChartFrame')}
          <div class="flex flex-1 flex-col justify-center">
            <ChartFrame height={92} ariaLabel="Custom marks demo">
              {#snippet children({ innerWidth, innerHeight })}
                <polyline
                  points={`0,${innerHeight} ${innerWidth * 0.25},${innerHeight * 0.55} ${innerWidth * 0.55},${innerHeight * 0.7} ${innerWidth},${innerHeight * 0.1}`}
                  fill="none"
                  class="stroke-primary"
                  stroke-width="2"
                />
                <circle cx={innerWidth} cy={innerHeight * 0.1} r="3" class="fill-primary" />
              {/snippet}
            </ChartFrame>
          </div>
        </div>
      </div>

      <!-- Planner ── 2×1 · fills its container at app scale, sketch -->
      <div class={cellWd} data-specimen="Planner">
        <a href={resolve('/blocks/components/planner')} class={cellLink} aria-label="Planner docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Planner')}
          <div class={demo}>
            <div
              class="border-border-subtle grid h-[76px] w-full max-w-[260px] grid-cols-5 gap-px overflow-hidden rounded-lg border bg-[var(--color-border-hairline)]"
            >
              <div class="bg-surface-elevated p-1">
                <div class="bg-primary/70 mt-2 h-2.5 rounded-sm"></div>
              </div>
              <div class="bg-surface-elevated p-1">
                <div class="bg-text-tertiary/20 mt-5 h-2.5 rounded-sm"></div>
              </div>
              <div class="bg-surface-elevated p-1">
                <div class="bg-primary/70 h-2.5 rounded-sm"></div>
                <div class="bg-primary/30 mt-1 h-2.5 rounded-sm"></div>
              </div>
              <div class="bg-surface-elevated p-1"></div>
              <div class="bg-surface-elevated p-1">
                <div class="bg-text-tertiary/20 mt-3 h-2.5 rounded-sm"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ResourceTimeline ── 2×1 · viewport-scale board, sketch.
           Two grids over one another: the cells auto-place, the bars are
           explicitly placed. One grid cannot do both — the placement algorithm
           runs the explicit items first and then pushes the auto ones past
           them, which shifts every cell out from under its bar. -->
      <div class={cellWd} data-specimen="ResourceTimeline">
        <a
          href={resolve('/blocks/components/resource-timeline')}
          class={cellLink}
          aria-label="ResourceTimeline docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ResourceTimeline')}
          <div class={demo}>
            <div
              class="border-border-subtle relative h-[76px] w-full max-w-[260px] overflow-hidden rounded-lg border"
            >
              <div
                class="grid h-full grid-cols-[3rem_repeat(7,1fr)] grid-rows-3 gap-px bg-[var(--color-border-hairline)]"
              >
                {#each timelineLanes as lane (lane.id)}
                  <div class="bg-surface-elevated flex items-center px-1.5">
                    <div class="bg-text-tertiary/30 h-1.5 rounded-sm {lane.label}"></div>
                  </div>
                  {#each Array(7) as _, day (day)}
                    <div class="bg-surface-elevated"></div>
                  {/each}
                {/each}
              </div>
              <div
                class="pointer-events-none absolute inset-0 grid grid-cols-[3rem_repeat(7,1fr)] grid-rows-3 gap-px"
              >
                {#each timelineBars as bar (bar.id)}
                  <div class="mx-[2px] my-auto h-2.5 rounded-sm {bar.tone} {bar.place}"></div>
                {/each}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Avatar ── 2×1 (stack + the identity shape axis) -->
      <div class={cellWd} data-specimen="Avatar">
        <a href={resolve('/blocks/primitives/avatar')} class={cellLink} aria-label="Avatar docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Avatar')}
          <div class="flex flex-1 items-center justify-center gap-8">
            <!-- AvatarGroup, not a hand-rolled `-space-x-3`: the overlap hides the
                 second initial ("AL" reads "AI"), and the counter-shift that fixes
                 it lives in AvatarGroup's variants. A hand-built row reproduces the
                 defect on the specimen page that is supposed to demonstrate the
                 component. -->
            <AvatarGroup
              items={[
                { name: 'Ada Lovelace', randomColor: true },
                { name: 'Anna Keller', randomColor: true },
                { name: 'Samir Tahir', randomColor: true },
                { name: 'Io Nakamura', randomColor: true },
                { name: 'Grace Hopper', randomColor: true },
                { name: 'Alan Turing', randomColor: true },
                { name: 'Rina Osei', randomColor: true },
                { name: 'Bo Lindqvist', randomColor: true }
              ]}
              max={4}
            />
            <div class="flex items-center gap-3">
              <Avatar name="Grace Hopper" status="online" />
              <Avatar name="Grace Hopper" variant="rounded" />
              <Avatar name="Grace Hopper" variant="square" />
            </div>
          </div>
        </div>
      </div>

      <!-- AvatarGroup ── 2×1 · the hotel hosts from the landing -->
      <div class={cellWd} data-specimen="AvatarGroup">
        <a
          href={resolve('/blocks/components/avatar-group')}
          class={cellLink}
          aria-label="AvatarGroup docs"
        ></a>
        <div class={inner} inert>
          {@render heading('AvatarGroup')}
          <div class={demo}>
            <AvatarGroup
              items={[
                { name: 'Núria Pons' },
                { name: 'Gian Caduff' },
                { name: 'Ladina Planta' },
                { name: 'Inês Camacho' },
                { name: 'Tomás Varela' }
              ]}
              max={4}
            />
          </div>
        </div>
      </div>

      <!-- Tooltip ── 2×1 · top-layer, token-built sketch -->
      <div class={cellWd} data-specimen="Tooltip">
        <a href={resolve('/blocks/primitives/tooltip')} class={cellLink} aria-label="Tooltip docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Tooltip')}
          <div class="flex flex-1 flex-col items-center justify-center gap-1.5">
            <div
              class="bg-surface-inverted text-text-inverted text-2xs rounded-md px-2.5 py-1 font-medium shadow-(--blocks-shadow-sm)"
            >
              Copy to clipboard
            </div>
            <svg aria-hidden="true" class="text-surface-inverted h-2 w-3" viewBox="0 0 12 8"
              ><path fill="currentColor" d="M6 8 0 0h12z" /></svg
            >
            <Button variant="outlined" size="xs">Copy</Button>
          </div>
        </div>
      </div>

      <!-- Sidenote ── 2×1 · the note beside its line -->
      <div class={cellWd} data-specimen="Sidenote">
        <a href={resolve('/blocks/components/sidenote')} class={cellLink} aria-label="Sidenote docs"
        ></a>
        <div class={inner} inert>
          {@render heading('Sidenote')}
          <div class={demo}>
            <p class="text-text-secondary max-w-xs text-sm">
              The pump runs at night<Sidenote index={1}>Power is cheaper then.</Sidenote>, and with
              too little <Sidenote term="head">The height it lifts to.</Sidenote> it runs hot.
            </p>
          </div>
        </div>
      </div>

      <!-- SpecTable ── 2×2 -->
      <div class={cellLg} data-specimen="SpecTable">
        <a
          href={resolve('/blocks/primitives/spec-table')}
          class={cellLink}
          aria-label="SpecTable docs"
        ></a>
        <div class={inner} inert>
          {@render heading('SpecTable')}
          <div class={demo}>
            <SpecTable caption="In the list of messages" class="w-full">
              <thead>
                <tr><th>Key</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><th><Kbd keys="J" size="sm" /></th><td>Goes to the next message</td></tr>
                <tr><th><Kbd keys="E" size="sm" /></th><td>Archives it and goes on</td></tr>
                <tr><th><Kbd keys="R" size="sm" /></th><td>Starts an answer</td></tr>
              </tbody>
            </SpecTable>
          </div>
        </div>
      </div>

      <!-- Kbd ── 1×1 -->
      <div class={cellWd} data-specimen="Kbd">
        <a href={resolve('/blocks/primitives/kbd')} class={cellLink} aria-label="Kbd docs"></a>
        <div class={inner} inert>
          {@render heading('Kbd')}
          <div class="flex flex-1 flex-col items-center justify-center gap-3">
            <span class="text-text-secondary inline-flex items-center gap-2 text-xs">
              Palette <Kbd keys="⌘K" size="sm" />
            </span>
            <span class="text-text-secondary inline-flex items-center gap-2 text-xs">
              Send <Kbd keys={['⇧', '⏎']} size="sm" />
            </span>
          </div>
        </div>
      </div>

      <!-- QRCode ── 1×1 -->
      <div class={cellWd} data-specimen="QRCode">
        <a href={resolve('/blocks/components/qr-code')} class={cellLink} aria-label="QRCode docs"
        ></a>
        <div class={inner} inert>
          {@render heading('QRCode')}
          <div class={demo}>
            <QRCode value="https://ui.urbicon.de" size={88} />
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ════════════════════════ AI ════════════════════════ -->
  <section
    id="ai"
    data-chapter
    aria-labelledby="ai-title"
    class="scroll-mt-[var(--docs-anchor-offset,0rem)]"
  >
    {@render chapterHead(7)}
    <div class={grid}>
      <!-- A2UIView ── 2×2 · a rendered agent surface + a fault chip -->
      <div class={cellLg} data-specimen="A2UIView">
        <a
          href={resolve('/blocks/components/a2-ui-view')}
          class={cellLink}
          aria-label="A2UIView docs"
        ></a>
        <div class={inner} inert>
          {@render heading('A2UIView')}
          <div class="flex min-h-0 flex-1 flex-col justify-center gap-3 overflow-hidden">
            <A2UIView payload={a2uiFormDemo} catalogs={[urbiconA2uiCatalog]} />
            <A2UIView payload={a2uiFaultDemo} />
          </div>
        </div>
      </div>

      <!-- Chat ── 2×2 · the layout shell: header + list + composer -->
      <div class={cellLg} data-specimen="Chat">
        <a href={resolve('/blocks/components/chat')} class={cellLink} aria-label="Chat docs"></a>
        <div class={inner} inert>
          {@render heading('Chat')}
          <div class="flex min-h-0 flex-1 flex-col">
            <Chat
              class="border-border-subtle bg-surface-elevated overflow-hidden rounded-xl border"
            >
              {#snippet header()}
                <span class="text-text-secondary px-3 py-2 text-xs font-medium">Assistant</span>
              {/snippet}
              <ChatMessageList messages={aiMessages} class="px-2" />
              {#snippet composer()}
                <PromptInput placeholder="Reply…" minRows={1} onSubmit={() => {}} />
              {/snippet}
            </Chat>
          </div>
        </div>
      </div>

      <!-- ChatMessageList ── 2×2 · two messages, stick-to-bottom log -->
      <div class={cellLg} data-specimen="ChatMessageList">
        <a
          href={resolve('/blocks/components/chat-message-list')}
          class={cellLink}
          aria-label="ChatMessageList docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ChatMessageList')}
          <div class="flex min-h-0 flex-1 flex-col">
            <ChatMessageList
              messages={aiMessages}
              class="border-border-subtle bg-surface-base rounded-xl border"
            />
          </div>
        </div>
      </div>

      <!-- ChatMessage ── 2×1 · a single assistant bubble -->
      <div class={cellWd} data-specimen="ChatMessage">
        <a
          href={resolve('/blocks/components/chat-message')}
          class={cellLink}
          aria-label="ChatMessage docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ChatMessage')}
          <div class="flex flex-1 flex-col justify-center">
            <ChatMessage message={singleMessage} />
          </div>
        </div>
      </div>

      <!-- StreamingMarkdown ── 2×1 · settled markdown -->
      <div class={cellWd} data-specimen="StreamingMarkdown">
        <a
          href={resolve('/blocks/components/streaming-markdown')}
          class={cellLink}
          aria-label="StreamingMarkdown docs"
        ></a>
        <div class={inner} inert>
          {@render heading('StreamingMarkdown')}
          <div class="flex flex-1 flex-col justify-center overflow-hidden">
            <StreamingMarkdown content={streamingMarkdownDemo} size="sm" />
          </div>
        </div>
      </div>

      <!-- ToolCallCard ── 2×1 · a completed call, both registers.
           The default is one muted row — right inside a message, too little to
           recognise in a gallery cell on its own. Showing it above its framed
           sibling fills the cell and says what the component's one variant is
           for; expanding it instead would push the header out of a 160px cell
           and leave the reader looking at raw JSON. -->
      <div class={cellWd} data-specimen="ToolCallCard">
        <a
          href={resolve('/blocks/components/tool-call-card')}
          class={cellLink}
          aria-label="ToolCallCard docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ToolCallCard')}
          <div class="flex flex-1 flex-col justify-center gap-2 overflow-hidden">
            <ToolCallCard toolCall={toolCallDemo} />
            <ToolCallCard toolCall={toolCallDemo} variant="card" />
          </div>
        </div>
      </div>

      <!-- ReasoningDisclosure ── 2×1 · settled trace, opened -->
      <div class={cellWd} data-specimen="ReasoningDisclosure">
        <a
          href={resolve('/blocks/components/reasoning-disclosure')}
          class={cellLink}
          aria-label="ReasoningDisclosure docs"
        ></a>
        <div class={inner} inert>
          {@render heading('ReasoningDisclosure')}
          <div class="flex flex-1 flex-col justify-center overflow-hidden">
            <ReasoningDisclosure reasoning={reasoningDemo} defaultOpen />
          </div>
        </div>
      </div>

      <!-- PromptInput ── 2×1 · the composer -->
      <div class={cellWd} data-specimen="PromptInput">
        <a
          href={resolve('/blocks/components/prompt-input')}
          class={cellLink}
          aria-label="PromptInput docs"
        ></a>
        <div class={inner} inert>
          {@render heading('PromptInput')}
          <div class="flex flex-1 flex-col justify-center">
            <PromptInput placeholder="Ask anything…" minRows={1} onSubmit={() => {}} />
          </div>
        </div>
      </div>

      <!-- CodeBlock ── 2×1 · read-only code + copy -->
      <div class={cellWd} data-specimen="CodeBlock">
        <a
          href={resolve('/blocks/components/code-block')}
          class={cellLink}
          aria-label="CodeBlock docs"
        ></a>
        <div class={inner} inert>
          {@render heading('CodeBlock')}
          <div class="flex flex-1 flex-col justify-center overflow-hidden">
            <CodeBlock lang="ts" code={`const theme = 'oklch';`} />
          </div>
        </div>
      </div>

      <!-- CitationChip ── 1×1 · a source marker -->
      <div class={cell} data-specimen="CitationChip">
        <a
          href={resolve('/blocks/components/citation-chip')}
          class={cellLink}
          aria-label="CitationChip docs"
        ></a>
        <div class={inner} inert>
          {@render heading('CitationChip')}
          <div class={demo}>
            <span class="text-text-secondary inline-flex items-center gap-1 text-sm">
              tokens <CitationChip source={citationDemo} index={1} />
            </span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <div class="mt-14 text-center">
    <p class="text-text-tertiary text-sm leading-relaxed">
      Zero external dependencies. Every component supports
      <code class="bg-surface-elevated rounded-modify px-1.5 py-0.5 font-mono text-xs"
        >unstyled</code
      >,
      <code class="bg-surface-elevated rounded-modify px-1.5 py-0.5 font-mono text-xs"
        >slotClasses</code
      >, and
      <code class="bg-surface-elevated rounded-modify px-1.5 py-0.5 font-mono text-xs">mint</code>
      micro-interactions. AI-native with the urbicon CLI and per-component
      <code class="bg-surface-elevated rounded-modify px-1.5 py-0.5 font-mono text-xs"
        >llms.txt</code
      >.
    </p>
  </div>
</div>
