<script lang="ts">
  // E2E fixture for `column.width` (e2e/table-column-width.spec.ts): what a
  // declared width does to a column whose content is longer than it, in the
  // auto table layout, where a cell's `width` alone is a preference the
  // content outvotes.
  //
  // One table per case, each in a box of a fixed pixel width, because every
  // answer here depends on how much room there is: a box wider than the
  // columns, one that is narrower than their sum, one that leaves a surplus.
  import {
    type Column,
    CustomCell,
    LinkCell,
    Table,
    TableColumns,
    UserAvatar
  } from '@urbicon-ui/table';

  type Row = {
    id: number;
    note: string;
    tail: string;
    fits: string;
    amount: number;
    name: string;
    email: string;
    url: string;
  };

  const LONG = 'A long description that never wraps. '.repeat(20).trim();

  const longRow: Row = {
    id: 1,
    note: LONG,
    tail: `${LONG} The kappa comes late. ${LONG}`,
    fits: 'Fits its column',
    amount: 1234567.89,
    name: 'Alexandra Konstantinopoulou-Featherstonehaugh',
    email: 'alexandra.konstantinopoulou-featherstonehaugh@example.com',
    url: 'https://example.com/a/rather/long/path/that/goes/on/and/on/index.html'
  };
  let late = $state(false);

  const rows: Row[] = [longRow, { ...longRow, id: 2, note: 'Short note' }];
  const manyRows: Row[] = Array.from({ length: 200 }, (_, i) => ({ ...longRow, id: i }));

  const text = (accessor: 'note' | 'tail' | 'fits', width?: string, minWidth?: string) =>
    ({ accessor, title: accessor, width, minWidth }) satisfies Column<Row>;
  const amount = { accessor: 'amount', title: 'Amount' } satisfies Column<Row>;
  /** The same column several times over: `id` keeps the copies apart. */
  const copies = (count: number, column: Column<Row>): Column<Row>[] =>
    Array.from({ length: count }, (_, i) => ({ ...column, id: `c${i}` }) as Column<Row>);

  const builtInCells: Column<Row>[] = [
    { id: 'user', title: 'User', width: '10rem', component: UserAvatar },
    {
      id: 'link',
      title: 'Link',
      width: '10rem',
      component: LinkCell,
      componentProps: (row) => ({ href: row.url, text: row.url })
    },
    {
      id: 'custom',
      title: 'Custom',
      width: '10rem',
      component: CustomCell,
      componentProps: () => ({ content: (row: Row) => row.note })
    }
  ];

  type Case = {
    id: string;
    box: number;
    columns: Column<Row>[];
    dir?: 'rtl';
    virtualized?: boolean;
    size?: 'sm' | 'md' | 'lg';
    sort?: string;
    groupBy?: string;
    search?: string;
    /** Padding other than the table's own, through `slotClasses.cell`. */
    cellClass?: string;
  };

  const WIDTHS = [
    '320px',
    '20rem',
    '30ch',
    'calc(10rem + 80px)',
    'min(20rem, 60vw)',
    'clamp(10rem, 40vw, 20rem)',
    'var(--fixture-width)',
    // Not a length on its own: a percentage leaves the column to its content.
    '30%',
    'min(20rem, 30%)'
  ];

  const cases: Case[] = [
    { id: 'long', box: 1000, columns: [text('note', '20rem'), amount] },
    { id: 'long-rtl', box: 1000, dir: 'rtl', columns: [text('note', '20rem'), amount] },
    {
      id: 'long-padded',
      box: 1000,
      cellClass: 'px-10',
      columns: [text('note', '20rem'), amount]
    },
    {
      id: 'long-virtualized',
      box: 1000,
      virtualized: true,
      columns: [text('note', '20rem'), amount]
    },
    { id: 'long-grouped', box: 1000, groupBy: 'fits', columns: [text('note', '20rem'), amount] },
    { id: 'long-search', box: 1000, search: 'never', columns: [text('note', '20rem'), amount] },
    { id: 'hit', box: 1000, search: 'kappa', columns: [text('tail', '10rem'), amount] },
    {
      id: 'hit-rtl',
      box: 1000,
      dir: 'rtl',
      search: 'kappa',
      columns: [text('tail', '10rem'), amount]
    },
    {
      id: 'hit-virtualized',
      box: 1000,
      virtualized: true,
      search: 'kappa',
      columns: [text('tail', '10rem'), amount]
    },
    { id: 'hit-shown-late', box: 1000, search: 'kappa', columns: [text('tail', '10rem'), amount] },
    { id: 'fits-narrow', box: 400, columns: copies(4, text('fits', '20rem')) },
    {
      id: 'surplus',
      box: 1200,
      columns: [text('note', '8rem'), ...copies(2, text('fits', '8rem'))]
    },
    { id: 'min-above-width', box: 1000, columns: [text('note', '100px', '200px'), amount] },
    { id: 'no-width', box: 1000, columns: [text('note'), amount] },
    {
      id: 'header',
      box: 1000,
      columns: [
        { ...text('note', '8rem'), title: 'A title longer than the width', sortable: true },
        amount
      ]
    },
    {
      id: 'own-content',
      box: 1000,
      columns: [
        text('note', '20rem'),
        TableColumns.actions<Row>('Actions', {
          width: '4rem',
          onView: () => {},
          onEdit: () => {},
          onDelete: () => {}
        }),
        { id: 'snippet', title: 'Snippet', width: '4rem', cell: ownCell },
        amount
      ]
    },
    {
      id: 'beside-a-cell',
      box: 1000,
      columns: [
        { id: 'text', title: 'Text', width: '4rem', cell: linkAndText },
        { id: 'late', title: 'Late', width: '4rem', cell: linkAndLateButton },
        amount
      ]
    },
    // As wide as its three columns ask for, so none of them gets a surplus.
    { id: 'cells', box: 480, columns: builtInCells },
    {
      id: 'avatar-vertical',
      box: 1000,
      columns: [
        {
          id: 'user',
          title: 'User',
          width: '10rem',
          component: UserAvatar,
          componentProps: () => ({ layout: 'vertical' })
        },
        amount
      ]
    },
    { id: 'cells-virtualized', box: 1200, virtualized: true, columns: builtInCells },
    // No column of a virtualized table grows for its title. The columns that
    // stand there with the width of their factory, the sortable one sorted.
    ...(['sm', 'md', 'lg'] as const).map((size) => ({
      id: `factory-${size}`,
      box: 1000,
      virtualized: true,
      size,
      sort: 'fits',
      columns: [TableColumns.status<Row>('fits'), TableColumns.copy<Row>('note'), amount]
    })),
    ...WIDTHS.map((width, i) => ({
      id: `width-${i}`,
      box: 1000,
      columns: [text('note', width), amount]
    }))
  ];
</script>

{#snippet ownCell(row: Row)}
  <span class="whitespace-nowrap" data-testid="own-cell">{row.name}</span>
{/snippet}

<!-- The link ends in an ellipsis at a column's width, what stands beside it does not. -->
{#snippet linkAndText(row: Row)}<LinkCell item={row} href={row.url} text="Open" />
  {row.email}{/snippet}

{#snippet linkAndLateButton(row: Row)}
  <LinkCell item={row} href={row.url} text="Open" />
  {#if late}<button type="button" class="w-60">Undo the last change</button>{/if}
{/snippet}

<svelte:head>
  <title>Column width fixture</title>
</svelte:head>

<div class="bg-surface-base p-8" style="--fixture-width: 20rem" data-testid="column-width-fixtures">
  <h1 class="text-text-primary mb-6 text-xl font-bold">Column width fixtures</h1>
  <button type="button" onclick={() => (late = !late)} data-testid="toggle-late">Late button</button
  >
  {#each cases as c (c.id)}
    <section
      class="mb-8"
      style="width: {c.box}px"
      dir={c.dir}
      hidden={c.id === 'hit-shown-late' && !late}
      data-testid="case-{c.id}"
      data-declared-width={c.columns[0]?.width}
    >
      <h2 class="text-text-primary mb-2 text-sm font-semibold">{c.id}</h2>
      <Table
        items={c.virtualized ? manyRows : rows}
        columns={c.columns}
        cardsBelow="24rem"
        virtualized={c.virtualized}
        size={c.size}
        virtualHeight="200px"
        enableSmartFilter={c.id === 'hit'}
        viewDefaults={{
          groupBy: c.groupBy,
          search: c.search,
          sort: c.sort ? { column: c.sort, direction: 'asc' } : undefined
        }}
        slotClasses={c.cellClass ? { cell: c.cellClass } : undefined}
        ariaLabel="{c.id} table"
      />
    </section>
  {/each}
</div>
