<!-- src/routes/admin/invitations/+page.svelte -->
<script lang="ts">
  import { InvitationManager } from '@urbicon-ui/auth';

  const roles = [
    // The form preselects the first one
    { value: 'USER', label: 'User' },
    { value: 'ADMIN', label: 'Admin' }
  ];
</script>

<InvitationManager {roles} />
