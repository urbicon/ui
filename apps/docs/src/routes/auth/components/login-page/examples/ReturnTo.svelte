<!-- src/routes/auth/login/+page.svelte -->
<script lang="ts">
  import { LoginPage, sanitizeRedirect } from '@urbicon-ui/auth';
  import { page } from '$app/state';

  function returnToPage() {
    const wanted = page.url.searchParams.get('redirectTo');
    // Anyone can write this address into a link, so only paths of your
    // own app are let through. For everything else it is '/'.
    location.assign(sanitizeRedirect(wanted, '/'));
  }
</script>

<LoginPage onSuccess={returnToPage} />
