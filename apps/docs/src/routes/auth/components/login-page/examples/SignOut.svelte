<!-- src/lib/SignOut.svelte -->
<script lang="ts">
  import { csrfFetch } from '@urbicon-ui/auth';
  import { Button } from '@urbicon-ui/blocks';

  async function signOut() {
    const res = await csrfFetch('/api/auth/logout', { method: 'POST' });
    if (res.ok) location.assign('/auth/login');
  }
</script>

<Button variant="ghost" onclick={signOut}>Sign out</Button>
