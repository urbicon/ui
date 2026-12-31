<!--
  Preview-only version of Basic.svelte. The listener opens a stream on mount and
  takes no `fetcher`, so it cannot run on a site without a server: a button
  calls what the page passes as `onNotification`.
-->
<script lang="ts">
  import type { NotificationListenerProps } from '@urbicon-ui/auth';
  import { Button, Toaster, toaster } from '@urbicon-ui/blocks';
  import { demoNotification } from '#lib/demo/auth-demo-fetch.js';

  const onNotification: NotificationListenerProps['onNotification'] = (n) => toaster.info(n.title);
</script>

<Button
  variant="outlined"
  intent="neutral"
  onclick={() => onNotification(demoNotification({ title: 'Order 1042 has shipped' }))}
>
  Ship an order
</Button>

<Toaster />
