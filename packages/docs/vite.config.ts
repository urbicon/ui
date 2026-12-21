import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Inline noop adapter — this package is published as a library, never
// deployed as a SvelteKit app. SvelteKit only runs `adapt()` on `vite
// build`, never on `svelte-kit sync`, so the implementation can be a
// stub. Avoids the `@sveltejs/adapter-auto` devDep entirely.
const noopAdapter = () => ({ name: 'noop', adapt() {} });

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: noopAdapter(),
      compilerOptions: {
        // Runes mode for this package's components, so legacy syntax fails to compile here.
        // It does not ship: a consumer compiles dist/ with its own options.
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true
      }
    })
  ]
});
