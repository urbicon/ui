<!-- src/routes/account/+page.svelte -->
<script lang="ts">
  import { AccountSettings } from '@urbicon-ui/auth';
  import { goto, refreshAll } from '$app/navigation';

  // In +page.server.ts:
  // export const load = ({ locals }) => ({ user: locals.user });
  let { data } = $props();
</script>

<AccountSettings
  user={data.user}
  onProfileUpdated={() => refreshAll()}
  onDeleted={() => goto('/', { refreshAll: true })}
/>
