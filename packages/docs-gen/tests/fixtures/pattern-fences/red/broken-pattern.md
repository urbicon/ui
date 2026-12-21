# Broken Pattern

A fence naming a component the library does not export, under an option Svelte
has deprecated.

```svelte
<svelte:options immutable />

<script lang="ts">
  import { NotAComponent } from '@urbicon-ui/blocks';
</script>

<NotAComponent />
```
