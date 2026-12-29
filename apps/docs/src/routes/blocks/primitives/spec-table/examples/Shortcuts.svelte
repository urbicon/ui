<script lang="ts">
  import { Kbd, SpecTable } from '@urbicon-ui/blocks';
</script>

<SpecTable caption="In the list of messages" class="w-full max-w-md">
  <thead>
    <tr><th>Key</th><th>What it does</th></tr>
  </thead>
  <tbody>
    <tr><th><Kbd keys="J" /></th><td>Goes to the next message</td></tr>
    <tr><th><Kbd keys="E" /></th><td>Archives the message and goes on</td></tr>
    <tr><th><Kbd keys={['⇧', 'E']} /></th><td>Archives every message of the sender</td></tr>
  </tbody>
</SpecTable>
