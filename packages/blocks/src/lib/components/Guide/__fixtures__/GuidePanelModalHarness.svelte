<script lang="ts">
  // Test-only page for a GuidePanel next to modal surfaces: a marker and a field in a Dialog or
  // Drawer, a second Dialog over it, one opened from inside the article, and a neighbour on
  // either side of the panel. Under __fixtures__/ so it is excluded from the published package
  // and never collected as a test file. Not exported from the barrel.
  import Dialog from '#lib/primitives/Dialog/Dialog.svelte';
  import Drawer from '#lib/primitives/Drawer/Drawer.svelte';
  import type { GuideController } from '#lib/utils/index.js';
  import GuideArticle from '../GuideArticle.svelte';
  import GuideMarker from '../GuideMarker.svelte';
  import GuidePanel from '../GuidePanel.svelte';
  import GuideProvider from '../GuideProvider.svelte';
  import type { GuidePanelProps } from '../index';

  let {
    controller,
    surface = 'Dialog',
    panelInSurface = false,
    transitionDuration = 0,
    panelProps = {}
  }: {
    controller: GuideController;
    surface?: 'Dialog' | 'Drawer';
    /** Render the panel in the content of `surface` rather than on the page. */
    panelInSurface?: boolean;
    /** Of `surface`. */
    transitionDuration?: number;
    panelProps?: Partial<GuidePanelProps>;
  } = $props();

  type Part = 'first' | 'second' | 'inArticle';
  let shown = $state.raw({ first: false, second: false, inArticle: false });
  let mounted = $state.raw({ surface: true, panel: true });

  export function setOpen(part: Part, open: boolean) {
    shown = { ...shown, [part]: open };
  }
  export function getOpen(part: Part) {
    return shown[part];
  }
  export function setMounted(part: 'surface' | 'panel', value: boolean) {
    mounted = { ...mounted, [part]: value };
  }
</script>

{#snippet body()}
  <input data-testid="field" />
  <GuideMarker article="a" label="Help" />
  {#if panelInSurface}
    {@render panel()}
  {/if}
{/snippet}

{#snippet panel()}
  <GuidePanel searchable {...panelProps}>
    {#snippet footer()}Footer{/snippet}
    <GuideArticle id="a" title="Article A">
      <button type="button" data-testid="in-article">In article</button>
      <Dialog
        bind:open={() => shown.inArticle, (open) => setOpen('inArticle', open)}
        title="From the article"
        transitionDuration={0}
        data-testid="in-article-dialog"
      >
        <button type="button">Inner</button>
      </Dialog>
    </GuideArticle>
  </GuidePanel>
{/snippet}

<GuideProvider {controller}>
  <button type="button" data-testid="page-button">Page</button>
  {#if mounted.surface}
    {#if surface === 'Dialog'}
      <Dialog
        bind:open={() => shown.first, (open) => setOpen('first', open)}
        title="First"
        {transitionDuration}
        data-testid="first"
        children={body}
      />
    {:else}
      <Drawer
        bind:open={() => shown.first, (open) => setOpen('first', open)}
        title="First"
        {transitionDuration}
        data-testid="first"
        children={body}
      />
    {/if}
  {/if}
  <Dialog
    bind:open={() => shown.second, (open) => setOpen('second', open)}
    title="Second"
    transitionDuration={0}
    data-testid="second"
  >
    <button type="button">In second</button>
  </Dialog>

  <div data-testid="home">
    <i></i>
    {#if mounted.panel && !panelInSurface}
      {@render panel()}
    {/if}
    <b></b>
  </div>
</GuideProvider>
