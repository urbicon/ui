<script lang="ts">
  import {
    bindViewToUrl,
    updateUrlSearchParams,
    useUrlArrayParam
  } from '@urbicon-ui/sveltekit-utils/url.svelte';
  import { createTableView, Table } from '@urbicon-ui/table';
  import { onMount, tick } from 'svelte';
  import { fade } from 'svelte/transition';
  import { asset, resolve } from '$app/paths';
  import LateTable from './LateTable.svelte';

  let { name, loaded }: { name: string; loaded: string } = $props();

  const view = createTableView();
  bindViewToUrl(view);

  const [tags, setTags] = useUrlArrayParam('tag', { initial: [] });
  const rows = ['Ada', 'Grace', 'Hedy'].map((person, id) => ({ id, person }));

  let late = $state(false);
  function openLate() {
    late = true;
    updateUrlSearchParams({ late_q: 'ada' });
  }

  async function addAll() {
    for (const tag of ['noir', 'silent', 'war', 'western']) {
      setTags((current) => [...current, tag]);
      await tick();
    }
  }

  let hydrated = $state(false);
  onMount(() => {
    hydrated = true;
  });
</script>

<div
  class="flex flex-col gap-4 p-6"
  data-hydrated={hydrated || undefined}
  out:fade={{ duration: name === 'one' ? 400 : 0 }}
>
  <h1>URL state, page {name}</h1>
  <div class="flex gap-4">
    {#each ['noir', 'silent', 'war'] as tag (tag)}
      <button type="button" onclick={() => setTags((current) => [...current, tag])}
        >Add {tag}</button
      >
    {/each}
    <button type="button" onclick={addAll}>All tags</button>
    <button type="button" onclick={() => updateUrlSearchParams({ status: 'open' })}
      >Open only</button
    >
    <button type="button" onclick={() => updateUrlSearchParams({ q: 'ada' })}>Search for Ada</button
    >
    <button type="button" onclick={openLate}>Open the late table</button>
    <a href={resolve('/test-fixtures/url-state/two?tab=2')}>Page two</a>
    <a href={resolve('/test-fixtures/url-state/two?fast')}>Page two, fast</a>
    <a href={resolve('/test-fixtures/url-state/one')}>Start over</a>
    <a href={resolve('/test-fixtures/url-state/one?q=grace')}>Search for Grace</a>
    <a href="#table">To the table</a>
    <a href={asset('/robots.txt')}>Export</a>
  </div>
  <output data-testid="tags">{tags().join(' ')}</output>
  <output data-testid="loaded">{loaded}</output>
  <input aria-label="Search" bind:value={view.search} />
  {#if late}<LateTable />{/if}
  <div id="table">
    <Table items={rows} columns={[{ accessor: 'person', title: 'Name' }]} {view} />
  </div>
</div>
