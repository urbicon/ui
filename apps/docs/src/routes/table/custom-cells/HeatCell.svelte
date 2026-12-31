<script lang="ts">
  let { item, max = 20 }: { item: { projects: number }; max?: number } = $props();

  // 0 is red, `max` is green.
  const hue = $derived(Math.min(item.projects / max, 1) * 142);
</script>

<div
  class="mx-auto w-12 rounded-lg py-2 text-center text-xs font-bold tabular-nums"
  style="background: oklch(0.92 0.06 {hue}); color: oklch(0.35 0.12 {hue})"
>
  {item.projects}
</div>
