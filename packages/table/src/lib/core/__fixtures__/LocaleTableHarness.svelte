<!--
  Test fixture: the table harness inside an `<I18nProvider>`. What the table takes
  from the language — the order of text, the numbers of the summary row — reaches it
  through context, which `mount(TableHarness)` alone cannot supply. Kept out of the
  published package by package.json `files` (`!dist/**/__fixtures__/**`).
-->
<script lang="ts">
  import { I18nProvider, type Locale } from '@urbicon-ui/i18n';
  import TableHarness from './TableHarness.svelte';

  let {
    locale,
    ...tableProps
  }: {
    locale: Locale;
    [tableProp: string]: unknown;
  } = $props();
</script>

<I18nProvider {locale}>
  <TableHarness {...tableProps} />
</I18nProvider>
