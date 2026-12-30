<script lang="ts">
  // Playwright fixture for e2e/dialog-placement.spec.ts: one open Dialog, its size,
  // placement and amount of content from the query string. Not part of the docs nav.
  import { Button, Dialog, type DialogPlacement, type DialogSize } from '@urbicon-ui/blocks';
  import { page } from '$app/state';

  // Tailwind reads the classes the spec passes from here: pt-10 sm:pt-10.
  const param = (name: string) => page.url.searchParams.get(name);
  const lines = $derived(Array.from({ length: Number(param('lines') ?? 1) }, (_, i) => i + 1));
</script>

<Dialog
  open
  title="Placement"
  size={(param('size') ?? 'md') as DialogSize}
  placement={(param('placement') ?? 'center') as DialogPlacement}
  slotClasses={{ dialog: param('dialogClass') ?? '' }}
  transitionDuration={0}
  data-testid="dialog"
>
  {#each lines as line (line)}
    <p>Line {line}</p>
  {/each}
  {#snippet footer()}
    <Button data-testid="footer-button">Save</Button>
  {/snippet}
</Dialog>
