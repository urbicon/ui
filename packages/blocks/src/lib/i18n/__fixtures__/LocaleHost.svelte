<script lang="ts">
  // Test-only: mounts any component under a locale, as `<I18nProvider>` does.
  import type { Locale } from '@urbicon-ui/i18n';
  import { provideI18n } from '@urbicon-ui/i18n';
  import type { Component } from 'svelte';

  let {
    locale,
    component: Hosted,
    props
  }: {
    locale: Locale;
    component: Component<any>;
    props: Record<string, unknown>;
  } = $props();

  // svelte-ignore state_referenced_locally
  provideI18n(locale);
</script>

<Hosted {...props} />
