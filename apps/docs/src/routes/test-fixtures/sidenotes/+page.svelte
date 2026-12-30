<script lang="ts">
  // Playwright fixture for e2e/sidenote.spec.ts: two markers side by side and a term, in a
  // text with room for a margin on a wide page. Not part of the docs nav.
  import { Sidenote } from '@urbicon-ui/blocks';
</script>

<div class="@container/sidenotes p-4">
  <article class="max-w-[50ch] @4xl/sidenotes:me-64" data-testid="text">
    <p>
      The pump runs at night<Sidenote index={1} data-testid="first">The first note.</Sidenote
      ><Sidenote index={2} data-testid="second">The second note.</Sidenote>, when demand is low.
    </p>
    <p class="mt-4">
      Air bubbles cause <Sidenote term="cavitation" data-testid="term">The third note.</Sidenote> in the
      pump.
    </p>
  </article>
</div>
