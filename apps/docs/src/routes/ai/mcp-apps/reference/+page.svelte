<script lang="ts">
  import GuideProse from '#lib/GuideProse.svelte';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { SITE_URL } from '#lib/seo.js';
  import { resolve } from '$app/paths';

  let { data } = $props();

  // The README links the walkthrough as `./docs/WALKTHROUGH.md` (the shipped copy) and
  // the site absolutely, because npmjs resolves no relative link; both are the
  // walkthrough route here.
  function rewriteLink(href: string): string {
    const walkthrough = /^(?:\.\/)?docs\/WALKTHROUGH\.md(#.*)?$/.exec(href);
    if (walkthrough) return `${resolve('/ai/mcp-apps/walkthrough')}${walkthrough[1] ?? ''}`;
    return href.startsWith(`${SITE_URL}/`) ? href.slice(SITE_URL.length) : href;
  }
</script>

<SeoMeta
  title="MCP App reference"
  description="The @urbicon-ui/mcp-app reference: the view catalog, the JSON-RPC dispatcher, startView and the bridge, buildViews, wireProblem and the test host."
/>

<div class="mx-auto w-full max-w-3xl px-6 py-16">
  <p class="text-text-tertiary font-mono text-xs tracking-[0.2em] uppercase">
    // AI & DX · MCP Apps
  </p>
  <h1 class="text-text-primary mt-5 text-4xl font-bold tracking-tight">
    MCP App reference<span class="text-primary">|</span>
  </h1>
  <p class="text-text-secondary mt-4 text-sm leading-relaxed">
    Every subpath of <code class="text-text-primary">@urbicon-ui/mcp-app</code> with its options.
    This page renders the package's <code class="text-text-primary">README.md</code>, the same file
    npm shows and <code class="text-text-primary">urbicon guide mcp-app</code> prints for coding agents.
  </p>

  <GuideProse content={data.content} headings={data.headings} {rewriteLink} />
</div>
