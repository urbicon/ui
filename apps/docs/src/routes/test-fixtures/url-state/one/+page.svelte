<script lang="ts">
  import UrlStateFixture from '../UrlStateFixture.svelte';

  let { data } = $props();
</script>

<UrlStateFixture name="one" loaded={data.loaded} />
