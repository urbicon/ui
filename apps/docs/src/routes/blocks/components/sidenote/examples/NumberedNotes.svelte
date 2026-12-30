<script lang="ts">
  import { Link, Sidenote } from '@urbicon-ui/blocks';
</script>

<!-- From 56rem on, the notes stand beside the text. The column keeps 16rem free for them. -->
<div class="@container/sidenotes w-full">
  <article class="max-w-[50ch] space-y-4 @4xl/sidenotes:me-64">
    <p>
      Water leaves the tap at the pressure of the tower, not of the pump<Sidenote index={1}
        >Ten metres of height make about one bar.</Sidenote
      >. The tank holds enough for a day, so nobody notices when the power fails for an hour.
    </p>
    <p>
      The pump fills it at night<Sidenote index={2}
        >Power is cheaper then. See <Link href="https://example.com/tariffs">the tariffs</Link
        >.</Sidenote
      >, when demand is low.
    </p>
  </article>
</div>
