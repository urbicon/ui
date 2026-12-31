<!-- urbicon-ignore raw-tailwind-color — the Customization demo paints the trigger with
     `slotClasses.button`: it keeps the button's shape and behaviour, and only the
     violet→fuchsia gradient, its hover shift and the violet glow under it are raw — a two-hue
     brand gradient the intent palette has no equivalent for. Every other section on this page
     stays under the rule. -->
<script lang="ts">
  import { Kbd, ThemeSwitcher, Toggle } from '@urbicon-ui/blocks';
  import { CodeExample, Section } from '@urbicon-ui/docs';
</script>

<Section marker id="examples" title="Examples">
  <div class="space-y-8">
    <CodeExample
      title="Cycle vs. toggle"
      description="Default cycles light → dark → system. Pass strategy='toggle' to flip between light and dark only."
      isolate
      previewClass="flex items-center gap-4"
    >
      <ThemeSwitcher />
      <ThemeSwitcher strategy="toggle" />
    </CodeExample>

    <CodeExample title="Variants and sizes" isolate previewClass="flex items-center gap-4">
      <ThemeSwitcher variant="ghost" size="sm" />
      <ThemeSwitcher variant="outlined" size="md" />
      <ThemeSwitcher variant="filled" size="lg" />
    </CodeExample>

    <CodeExample
      title="In a settings panel"
      description="An outlined trigger inline with related appearance preferences."
      isolate
      previewClass="flex justify-center max-w-md w-full mx-auto"
    >
      <div
        class="bg-surface-elevated border-border-subtle w-full overflow-hidden rounded-2xl border"
      >
        <div class="border-border-subtle border-b px-5 py-3">
          <h3 class="text-text-primary text-sm font-semibold">Appearance</h3>
        </div>
        <div class="divide-border-subtle divide-y">
          <div class="flex items-center justify-between px-5 py-3">
            <p class="text-text-primary text-sm font-medium">Color theme</p>
            <ThemeSwitcher variant="outlined" size="sm" />
          </div>
          <div class="flex items-center justify-between px-5 py-3">
            <p class="text-text-primary text-sm font-medium">Reduce motion</p>
            <Toggle size="sm" intent="primary" />
          </div>
        </div>
      </div>
    </CodeExample>
  </div>
</Section>

<Section marker id="first-paint" title="No flash on load">
  <div class="space-y-4">
    <p class="text-text-secondary text-sm">
      A prerendered or server-rendered page does not know the reader's choice, so it can show the
      wrong theme for a moment. This script in the <code class="text-text-primary"
        >&lt;head&gt;</code
      >
      of
      <code class="text-text-primary">app.html</code> sets it before the first paint. If you pass a
      <code class="text-text-primary">storageKey</code>, use the same key in the script.
    </p>
    <CodeExample
      title="In app.html"
      code={`<` +
        `script>
  (() => {
    var d = document.documentElement;
    // Storage is not guaranteed usable: reading it throws where it is switched
    // off (a hardened profile, an embedded webview), and an unguarded read
    // aborts the rest of this head script.
    var read = (k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    };
    // Only explicit choices set a class; system mode leaves
    // color-scheme: light dark to follow the OS via light-dark().
    var t = read('urbicon-theme');
    if (t === 'dark') d.classList.add('dark');
    else if (t === 'light') d.classList.add('light');
  })();
<` +
        `/script>`}
      language="html"
      preview={false}
    />
  </div>
</Section>

<Section marker id="customization" title="Customization">
  <CodeExample
    title="Branded trigger"
    description="Override the button and icon slots for a gradient brand look."
    isolate
    previewClass="flex items-center gap-4"
  >
    <ThemeSwitcher
      slotClasses={{
        button:
          'bg-linear-to-r from-violet-500 to-fuchsia-500 text-neutral-0 hover:from-violet-600 hover:to-fuchsia-600 shadow-md shadow-violet-500/20',
        icon: 'h-5 w-5'
      }}
    />
  </CodeExample>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <div class="border-border-subtle bg-surface-elevated rounded-2xl border p-6">
    <p class="text-text-secondary text-sm leading-relaxed">
      The trigger carries a dynamic
      <code class="text-text-primary">aria-label</code> and
      <code class="text-text-primary">title</code> that name the active theme ("Light mode" / "Dark
      mode" / "System theme"). Focusable via
      <Kbd keys="Tab" />, activated with
      <Kbd keys="Enter" />
      /
      <Kbd keys="Space" />; uses
      <code class="text-text-primary">focus-visible:</code> for keyboard-only rings. In system mode
      the theme follows the OS through
      <code class="text-text-primary">color-scheme: light dark</code>, so
      <code class="text-text-primary">prefers-color-scheme</code> changes take effect on their own.
    </p>
  </div>
</Section>
