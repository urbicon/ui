<!-- src/routes/account/+page.svelte -->
<script lang="ts">
  import { TwoFactorManager } from '@urbicon-ui/auth';
  import { QRCode } from '@urbicon-ui/blocks';
  import { refreshAll } from '$app/navigation';

  // In +page.server.ts:
  // export const load = ({ locals }) => ({ user: locals.user });
  let { data } = $props();
</script>

<TwoFactorManager user={data.user} onEnabled={refreshAll} onDisabled={refreshAll}>
  {#snippet qr({ uri })}
    <QRCode value={uri} size={200} frame="card" />
  {/snippet}
</TwoFactorManager>
