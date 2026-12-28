<script lang="ts">
  import UrlStateFixture from '../UrlStateFixture.svelte';

  let { data } = $props();
</script>

<UrlStateFixture name="two" loaded={data.loaded} />
