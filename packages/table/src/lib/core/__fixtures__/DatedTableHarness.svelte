<!--
  Test fixture: people with a picture and a date. The columns are built in here, because
  their cells are components: the server build of this file needs the server build of the
  cells, and a test cannot hand both builds the same column. Kept out of the published
  package by package.json `files` (`!dist/**/__fixtures__/**`).
-->
<script lang="ts">
  import { TableColumns } from '#lib/factories/index.js';
  import type { Column } from '#lib/types/tableTypes.js';
  import type { TableViewDefaults } from '#lib/view/view.svelte.js';
  import Table from '../table/Table.svelte';

  type Person = { id: number; name: string; avatar: string; at: Date | string };

  let {
    items,
    timezone,
    plain = false,
    viewDefaults
  }: {
    items: Person[];
    timezone?: string;
    /** A date column without a date cell, which names no time zone. */
    plain?: boolean;
    viewDefaults?: TableViewDefaults;
  } = $props();

  // svelte-ignore state_referenced_locally
  const columns: Column<Person>[] = [
    TableColumns.userAvatar<Person>('name', 'Name'),
    plain
      ? { accessor: (row) => row.at, id: 'at', title: 'At', dataType: 'date' }
      : TableColumns.date<Person>('at', 'At', { timezone })
  ];
</script>

<Table {items} {columns} {viewDefaults} ariaLabel="People" />
