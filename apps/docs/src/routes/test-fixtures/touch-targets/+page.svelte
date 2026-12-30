<script lang="ts">
  // Playwright fixture for e2e/touch-targets.spec.ts: every control that floors its height at
  // `--blocks-touch-target-min` on a coarse pointer, at each of its sizes. Not part of the docs nav.
  import {
    Button,
    ButtonGroup,
    buttonVariants,
    CloseIcon,
    CopyButton,
    Input,
    Pagination,
    SegmentGroup,
    SegmentItem
  } from '@urbicon-ui/blocks';
  import { type Column, Table, TableColumns } from '@urbicon-ui/table';

  interface Row {
    id: number;
    name: string;
  }
  const rows: Row[] = [1, 2, 3, 4].map((id) => ({ id, name: `Row ${id}` }));
  const columns: Column<Row>[] = [
    { accessor: 'name', title: 'Name' },
    TableColumns.actions<Row>('Actions', {
      extraActions: [
        { label: 'Remove', icon: CloseIcon, onClick: () => {}, show: ({ id }) => id % 2 === 0 }
      ]
    })
  ];

  const buttonSizes = ['2xs', 'xs', 'sm', 'md', 'lg', 'xl'] as const;
  const segmentSizes = ['sm', 'md', 'lg'] as const;
</script>

<div class="bg-surface-base min-h-screen space-y-6 p-4" data-testid="touch-targets">
  <section class="flex flex-wrap items-center gap-2" data-group="button">
    {#each buttonSizes as size (size)}
      <Button {size}>{size}</Button>
    {/each}
  </section>

  <section class="flex flex-wrap items-center gap-2" data-group="copy-button">
    {#each buttonSizes as size (size)}
      <CopyButton {size} variant="outlined" value="copied" />
    {/each}
  </section>

  {#each segmentSizes as size (size)}
    {#each ['default', 'text'] as const as variant (variant)}
      <section data-group="segment-{size}-{variant}">
        <SegmentGroup {size} {variant} value="a" ariaLabel="{size} {variant}">
          <SegmentItem value="a">One</SegmentItem>
          <SegmentItem value="b">Two</SegmentItem>
        </SegmentGroup>
      </section>
    {/each}
  {/each}

  <section data-group="button-group">
    <ButtonGroup size="sm" ariaLabel="Alignment">
      <Button value="left">Left</Button>
      <Button value="right">Right</Button>
    </ButtonGroup>
  </section>

  {#each segmentSizes as size (size)}
    <section data-group="pagination-{size}">
      <Pagination currentPage={4} totalPages={20} {size} />
    </section>
  {/each}

  <section data-group="link">
    <a href="#top" class={buttonVariants({ size: 'sm' }).base()}>Top of page</a>
  </section>

  <section class="flex items-end gap-2" data-group="row">
    <Input label="Name" />
    <Button data-testid="beside-input">Save</Button>
  </section>

  <!-- An action in every second row. The virtualizer takes one row's height for all. -->
  {#each segmentSizes as size (size)}
    <section data-testid="action-rows-{size}">
      <Table items={rows} {columns} {size} cardsBelow="24rem" />
    </section>
  {/each}

  <!-- A height of the consumer's own, above the floor and below it, and the
       token for everything in an area. -->
  <section class="flex items-center gap-2" data-group="own-height">
    <Button size="xs" class="min-h-14">Taller</Button>
    <Button size="xs" class="min-h-0">Class</Button>
    <span style="--blocks-touch-target-min: 0px">
      <Button size="xs">Token</Button>
    </span>
  </section>

  <!-- A flex column shorter than its buttons: they keep the height of their label. -->
  <section class="flex h-16 flex-col" data-group="short-column">
    <Button>One</Button>
    <Button>Two</Button>
    <Button>Three</Button>
  </section>

  <!-- A row narrower than its button: the label keeps its width. -->
  <section class="flex w-56 items-center justify-between gap-2" data-group="narrow-row">
    <span class="text-sm">Two nights, one guest, breakfast included</span>
    <Button intent="primary">Book these nights</Button>
  </section>
</div>
