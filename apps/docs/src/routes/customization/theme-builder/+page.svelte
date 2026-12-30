<script lang="ts">
  import {
    Alert,
    Avatar,
    Badge,
    Button,
    Card,
    Checkbox,
    Separator,
    Toggle
  } from '@urbicon-ui/blocks';
  import {
    createTheme,
    oklch,
    type RampName,
    rampStops,
    themeCss
  } from '@urbicon-ui/design-engine/theme';
  import { DocsLayout as DocsPageLayout } from '@urbicon-ui/docs';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { baseRadiusScale, previewVars } from '#lib/theme-preview.js';
  import { resolve } from '$app/paths';

  // The theme itself (which stops, how light, which collisions) is worked out by the
  // engine, the same call `urbicon theme` prints. This page adds controls, a preview
  // and the radius scale. A value that is undefined follows the accent ("Auto").
  let brandHue = $state(240);
  let brandChroma = $state(0.15);
  let ownLightness = $state<number>();
  let ownSecondaryHue = $state<number>();
  let secondaryChroma = $state(0.12);
  let ownChassisHue = $state<number>();
  let chassisTint = $state(1);
  let radius = $state('md');
  let copied = $state(false);

  const theme = $derived(
    createTheme({
      hue: brandHue,
      chroma: brandChroma,
      lightness: ownLightness,
      secondaryHue: ownSecondaryHue,
      secondaryChroma,
      chassisHue: ownChassisHue,
      chassisTint
    })
  );
  const brandLightness = $derived(theme.seeds.primary[0]);
  const secondaryHue = $derived(theme.seeds.secondary[2]);
  const chassisHue = $derived(theme.seeds.neutral[2]);

  // A stop the theme sets itself wins over the one its 500 would derive.
  const ownStops = $derived(new Map(theme.tokens));
  const swatches = (ramp: RampName) =>
    rampStops(ramp, theme.seeds[ramp as keyof typeof theme.seeds]).map(({ stop, lch }) => ({
      stop,
      color: ownStops.get(`--color-${ramp}-${stop}`) ?? oklch(lch)
    }));

  const radiusOptions = [
    { value: 'none', label: 'None', scale: 0 },
    { value: 'sm', label: 'Tight', scale: 0.5 },
    { value: 'md', label: 'Default', scale: 1 },
    { value: 'lg', label: 'Rounded', scale: 2 },
    { value: 'xl', label: 'Extra', scale: 3 },
    { value: 'full', label: 'Pill', scale: -1 }
  ];

  // Read out of foundation.css, not retyped: this page's output IS the
  // consumer's override block, so a scale that has quietly stopped being a
  // multiple of the library's is the one defect it must not ship.
  const baseRadii = baseRadiusScale();

  const activeRadiusOption = $derived.by(() => {
    const option = radiusOptions.find((o) => o.value === radius);
    if (!option) throw new Error(`theme-builder: no radius option "${radius}"`);
    return option;
  });

  const radiusVars = $derived.by(() => {
    const opt = activeRadiusOption;
    if (opt.scale === 1) return {};
    const vars: Record<string, string> = {};
    for (const [name, base] of Object.entries(baseRadii)) {
      vars[`--radius-${name}`] =
        opt.scale === -1 ? '9999px' : `${(base * opt.scale).toFixed(3)}rem`;
    }
    return vars;
  });

  // What to suggest for the commit tier, which is a literal and does NOT follow
  // the scale. It has to track the preset: a fixed value recommends re-rounding
  // under "None" and squaring under "Pill" — the opposite of what was picked
  // both times. Under Pill there is nothing to suggest at all, because the
  // commit tier is already what the preset asks for.
  const commitSuggestion = $derived.by(() => {
    const opt = activeRadiusOption;
    if (opt.scale === -1) return null;
    return opt.scale === 0 ? '0' : `${((baseRadii.lg ?? 0.5) * opt.scale).toFixed(3)}rem`;
  });

  const radiusLines = $derived.by(() => {
    const scale = Object.entries(radiusVars);
    if (scale.length === 0) return [];
    return [
      `/* Border radius: ${activeRadiusOption.label}. The modify, contain and bridge`,
      `   tiers read this scale, so they follow it. */`,
      ...scale.map(([name, value]) => `${name}: ${value};`),
      ``,
      ...(commitSuggestion === null
        ? [
            `/* --radius-commit is a 9999px literal, so the commit tier`,
            `   (Button, Badge, Checkbox) already matches this preset. */`
          ]
        : [
            `/* --radius-commit is a literal pill and does NOT follow the`,
            `   scale. Uncomment to bring the commit tier (Button, Badge,`,
            `   Checkbox) into line with ${activeRadiusOption.label}. */`,
            `/* --radius-commit: ${commitSuggestion}; */`
          ]),
      `/* --radius-control (the radio dot) is deliberately not offered`,
      `   here: it was split off the pill so squaring your buttons keeps`,
      `   the radio a circle, which is the only thing telling it from a`,
      `   checkbox. Override it on purpose or not at all. */`
    ];
  });

  const cssOutput = $derived(themeCss(theme, radiusLines));

  // The chassis goes into the preview even where the file leaves it out: the docs'
  // own neutrals are warm cream, and the exhibit has to show the library's.
  const previewStyle = $derived(
    previewVars([
      ...theme.tokens,
      ['--color-neutral-500', oklch(theme.seeds.neutral)],
      ...theme.root,
      ...Object.entries(radiusVars)
    ])
  );

  async function copyCSS() {
    await navigator.clipboard.writeText(cssOutput);
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
</script>

{#snippet auto(on: boolean, set: (on: boolean) => void)}
  <button
    type="button"
    aria-pressed={on}
    class="rounded-modify text-3xs border px-2 py-0.5 font-medium transition-colors {on
      ? 'border-primary bg-primary-subtle text-primary'
      : 'border-border-subtle text-text-tertiary hover:border-border-default'}"
    onclick={() => set(!on)}
  >
    Auto
  </button>
{/snippet}

<!-- urbicon-ignore inline-style card-monotony — this page generates OKLCH
     values and has to apply them, which is the whole point of a theme builder;
     a token would show the current theme, not the one being built. The five
     cards are tool panels of equal standing. -->

<!--
  No `<Section>` on this page, deliberately. Its headings label the panels of a
  tool — colour pickers, a live preview, a CSS output panel — laid out in a grid beside their own
  controls, not the parts of a document read top to bottom. `Section` brings a
  header block and document spacing that would fight that layout, and a table of
  contents linking into grid columns helps nobody. The five prose pages under
  /customization use `Section`; these two are the exception, with a reason.
-->

<SeoMeta
  title="Theme Builder"
  description="Visual OKLCH-based theme builder for Urbicon UI. Pick your brand color and generate a complete design token palette."
/>

<DocsPageLayout
  title="Theme Builder"
  description="Pick your brand color and generate a matched palette: accent plus a neutral chassis, so surfaces, text and borders share its temperature. Uses OKLCH for consistent contrast across all shades."
  maxWidth="2xl"
  breadcrumbs={[{ label: 'Customization', href: resolve('/customization') }]}
>
  <div class="grid grid-cols-1 gap-8 xl:grid-cols-5">
    <!-- Controls -->
    <div class="xl:col-span-2">
      <Card class="border-border-subtle sticky top-8 shadow-[var(--blocks-shadow-md)]">
        <div class="space-y-6 p-6">
          <h2 class="text-text-primary text-lg font-semibold">Brand Color</h2>

          <!-- Hue Slider -->
          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="hue-slider" class="text-text-primary text-sm font-medium">Hue</label>
              <span class="text-text-tertiary font-mono text-xs">{brandHue}°</span>
            </div>
            <input
              id="hue-slider"
              type="range"
              min="0"
              max="360"
              step="1"
              bind:value={brandHue}
              class="h-3 w-full cursor-pointer appearance-none rounded-full"
              style="background: linear-gradient(to right, oklch(0.6 0.15 0), oklch(0.6 0.15 30), oklch(0.6 0.15 60), oklch(0.6 0.15 90), oklch(0.6 0.15 120), oklch(0.6 0.15 150), oklch(0.6 0.15 180), oklch(0.6 0.15 210), oklch(0.6 0.15 240), oklch(0.6 0.15 270), oklch(0.6 0.15 300), oklch(0.6 0.15 330), oklch(0.6 0.15 360))"
            />
          </div>

          <!-- Chroma Slider -->
          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="chroma-slider" class="text-text-primary text-sm font-medium"
                >Chroma (Saturation)</label
              >
              <span class="text-text-tertiary font-mono text-xs">{brandChroma.toFixed(2)}</span>
            </div>
            <input
              id="chroma-slider"
              type="range"
              min="0.01"
              max="0.3"
              step="0.01"
              bind:value={brandChroma}
              class="h-3 w-full cursor-pointer appearance-none rounded-full"
              style="background: linear-gradient(to right, oklch(0.58 0.01 {brandHue}), oklch(0.58 0.15 {brandHue}), oklch(0.58 0.3 {brandHue}))"
            />
          </div>

          <!-- Lightness Slider -->
          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="lightness-slider" class="text-text-primary text-sm font-medium"
                >Lightness</label
              >
              <div class="flex items-center gap-2">
                <span class="text-text-tertiary font-mono text-xs">{brandLightness.toFixed(2)}</span
                >
                {@render auto(ownLightness === undefined, (on) => {
                  ownLightness = on ? undefined : brandLightness;
                })}
              </div>
            </div>
            <input
              id="lightness-slider"
              type="range"
              min="0.3"
              max="0.75"
              step="0.01"
              bind:value={() => brandLightness, (value) => (ownLightness = value)}
              disabled={ownLightness === undefined}
              class="h-3 w-full cursor-pointer appearance-none rounded-full disabled:opacity-50"
              style="background: linear-gradient(to right, oklch(0.3 {brandChroma} {brandHue}), oklch(0.5 {brandChroma} {brandHue}), oklch(0.75 {brandChroma} {brandHue}))"
            />
          </div>

          <Separator />

          <h2 class="text-text-primary text-lg font-semibold">Secondary Color</h2>

          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="secondary-hue-slider" class="text-text-primary text-sm font-medium"
                >Hue</label
              >
              <div class="flex items-center gap-2">
                <span class="text-text-tertiary font-mono text-xs">{secondaryHue}°</span>
                {@render auto(ownSecondaryHue === undefined, (on) => {
                  ownSecondaryHue = on ? undefined : secondaryHue;
                })}
              </div>
            </div>
            <input
              id="secondary-hue-slider"
              type="range"
              min="0"
              max="360"
              step="1"
              bind:value={() => secondaryHue, (value) => (ownSecondaryHue = value)}
              disabled={ownSecondaryHue === undefined}
              class="h-3 w-full cursor-pointer appearance-none rounded-full disabled:opacity-50"
              style="background: linear-gradient(to right, oklch(0.55 0.12 0), oklch(0.55 0.12 60), oklch(0.55 0.12 120), oklch(0.55 0.12 180), oklch(0.55 0.12 240), oklch(0.55 0.12 300), oklch(0.55 0.12 360))"
            />
          </div>

          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="secondary-chroma-slider" class="text-text-primary text-sm font-medium"
                >Chroma</label
              >
              <span class="text-text-tertiary font-mono text-xs">{secondaryChroma.toFixed(2)}</span>
            </div>
            <input
              id="secondary-chroma-slider"
              type="range"
              min="0.01"
              max="0.25"
              step="0.01"
              bind:value={secondaryChroma}
              class="h-3 w-full cursor-pointer appearance-none rounded-full"
              style="background: linear-gradient(to right, oklch(0.55 0.01 {secondaryHue}), oklch(0.55 0.12 {secondaryHue}), oklch(0.55 0.25 {secondaryHue}))"
            />
          </div>

          <div>
            <h3 class="text-text-primary mb-2 text-sm font-medium">Secondary Palette</h3>
            <div class="flex gap-1">
              {#each swatches('secondary') as { stop, color } (stop)}
                <div class="min-w-0 flex-1">
                  <div
                    class="rounded-modify mb-1 aspect-square w-full"
                    style="background: {color}"
                    title="{stop}: {color}"
                  ></div>
                  <div class="text-text-quaternary text-center font-mono text-[9px]">{stop}</div>
                </div>
              {/each}
            </div>
          </div>

          <Separator />

          <h2 class="text-text-primary text-lg font-semibold">Chassis (Neutral)</h2>
          <p class="text-text-tertiary -mt-3 text-xs leading-relaxed">
            The tint behind surfaces, text and borders. Match it to your accent so the whole UI
            shares one temperature instead of a fixed cool grey.
          </p>

          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="chassis-hue-slider" class="text-text-primary text-sm font-medium"
                >Hue</label
              >
              <div class="flex items-center gap-2">
                <span class="text-text-tertiary font-mono text-xs">{chassisHue}°</span>
                {@render auto(ownChassisHue === undefined, (on) => {
                  ownChassisHue = on ? undefined : chassisHue;
                })}
              </div>
            </div>
            <input
              id="chassis-hue-slider"
              type="range"
              min="0"
              max="360"
              step="1"
              bind:value={() => chassisHue, (value) => (ownChassisHue = value)}
              disabled={ownChassisHue === undefined}
              class="h-3 w-full cursor-pointer appearance-none rounded-full disabled:opacity-50"
              style="background: linear-gradient(to right, oklch(0.7 0.05 0), oklch(0.7 0.05 60), oklch(0.7 0.05 120), oklch(0.7 0.05 180), oklch(0.7 0.05 240), oklch(0.7 0.05 300), oklch(0.7 0.05 360))"
            />
          </div>

          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="chassis-tint-slider" class="text-text-primary text-sm font-medium"
                >Tint strength</label
              >
              <span class="text-text-tertiary font-mono text-xs"
                >{chassisTint === 0 ? 'Grayscale' : `${chassisTint.toFixed(2)}×`}</span
              >
            </div>
            <input
              id="chassis-tint-slider"
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              bind:value={chassisTint}
              class="h-3 w-full cursor-pointer appearance-none rounded-full"
              style="background: linear-gradient(to right, oklch(0.7 0 0), oklch(0.7 0.03 {chassisHue}), oklch(0.7 0.06 {chassisHue}))"
            />
          </div>

          <div>
            <h3 class="text-text-primary mb-2 text-sm font-medium">Chassis Palette</h3>
            <div class="flex gap-1">
              {#each swatches('neutral') as { stop, color } (stop)}
                <div class="min-w-0 flex-1">
                  <div
                    class="rounded-modify border-border-subtle mb-1 aspect-square w-full border"
                    style="background: {color}"
                    title="{stop}: {color}"
                  ></div>
                  <div class="text-text-quaternary text-center font-mono text-[8px]">{stop}</div>
                </div>
              {/each}
            </div>
          </div>

          <Separator />

          <!-- Border Radius -->
          <div>
            <span class="text-text-primary mb-2 block text-sm font-medium">Border Radius</span>
            <div class="flex flex-wrap gap-2">
              {#each radiusOptions as opt (opt.value)}
                <button
                  type="button"
                  class="rounded-modify border px-3 py-1.5 text-xs font-medium transition-colors {radius ===
                  opt.value
                    ? 'border-primary bg-primary-subtle text-primary'
                    : 'border-border-subtle text-text-tertiary hover:border-border-default hover:text-text-secondary'}"
                  onclick={() => (radius = opt.value)}
                >
                  {opt.label}
                </button>
              {/each}
            </div>
            <p class="text-text-tertiary mt-2 text-xs leading-relaxed">
              This moves the base scale, which the
              <code class="text-text-primary">modify</code>,
              <code class="text-text-primary">contain</code> and
              <code class="text-text-primary">bridge</code> tiers read from — so fields, panels and
              the middle tier (Menu panels, chat bubbles) all follow. Pill-tier components (Button,
              Badge) keep their pill:
              <code class="text-text-primary">--radius-commit</code>
              is a literal, so set it yourself to square them. The radio dot has its own literal and stays
              a circle either way — see
              <a href={resolve('/customization/tier-system')}>Radius Tiers</a>.
            </p>
          </div>

          <Separator />

          <!-- Generated Palette -->
          <div>
            <h3 class="text-text-primary mb-3 text-sm font-medium">Generated Palette</h3>
            <div class="flex gap-1">
              {#each swatches('primary') as { stop, color } (stop)}
                <div class="min-w-0 flex-1">
                  <div
                    class="rounded-modify mb-1 aspect-square w-full"
                    style="background: {color}"
                    title="{stop}: {color}"
                  ></div>
                  <div class="text-text-quaternary text-center font-mono text-[9px]">{stop}</div>
                </div>
              {/each}
            </div>
          </div>

          <Separator />

          <!-- Quick Presets -->
          <div>
            <h3 class="text-text-primary mb-3 text-sm font-medium">Presets</h3>
            <div class="grid grid-cols-4 gap-2">
              {#each [{ name: 'Blue', h: 240, c: 0.15 }, { name: 'Purple', h: 280, c: 0.15 }, { name: 'Green', h: 140, c: 0.15 }, { name: 'Red', h: 25, c: 0.18 }, { name: 'Orange', h: 50, c: 0.18 }, { name: 'Teal', h: 180, c: 0.12 }, { name: 'Pink', h: 340, c: 0.18 }, { name: 'Indigo', h: 260, c: 0.18 }] as preset (preset.name)}
                <button
                  type="button"
                  class="border-border-subtle hover:border-border-default rounded-contain flex flex-col items-center gap-1 border p-2 transition-colors hover:shadow-[var(--blocks-shadow-sm)]"
                  onclick={() => {
                    brandHue = preset.h;
                    brandChroma = preset.c;
                    ownLightness = undefined;
                    ownSecondaryHue = undefined;
                  }}
                >
                  <div
                    class="h-6 w-6 rounded-full"
                    style="background: oklch(0.6 {preset.c} {preset.h})"
                  ></div>
                  <span class="text-text-tertiary text-3xs">{preset.name}</span>
                </button>
              {/each}
            </div>
          </div>
        </div>
      </Card>
    </div>

    <!-- Preview + Output -->
    <div class="space-y-8 xl:col-span-3">
      {#if theme.collisions.length > 0}
        <Alert intent="warning" variant="soft" title="Intent collision">
          <p class="leading-relaxed">
            {#each theme.collisions as c (c.role + c.intent)}
              <span class="block">
                <strong class="capitalize">{c.role}</strong> sits {c.distance}° from
                <strong>{c.intent}</strong>
                (hue {c.intentHue}). A
                <code class="text-xs">{c.intent}</code> state will read as your accent, not as a status.
              </span>
            {/each}
          </p>
          <p class="mt-2 leading-relaxed">
            Fix it in your theme file: set the 500 stop of the colliding ramp 15–25° away and keep
            its lightness and chroma; the other stops follow.
            <a
              href={`${resolve('/customization/themes')}#create`}
              class="text-warning-emphasis underline">forest.css</a
            >
            does this for both
            <code class="text-xs">success</code> and <code class="text-xs">warning</code>. The
            builder flags it rather than "fixing" it, because which color moves is your call.
          </p>
        </Alert>
      {/if}

      <!-- Live Component Preview -->
      <div>
        <h2 class="text-text-primary mb-4 text-lg font-semibold">Live Preview</h2>
        <Card class="border-border-subtle shadow-[var(--blocks-shadow-md)]">
          <div class="space-y-6 p-6" style={previewStyle}>
            <!-- Buttons -->
            <div>
              <h3 class="text-text-tertiary mb-3 text-sm font-medium">Buttons</h3>
              <div class="flex flex-wrap gap-3">
                <Button intent="primary" variant="filled">Primary</Button>
                <Button intent="secondary" variant="filled">Secondary</Button>
                <Button intent="primary" variant="outlined">Outlined</Button>
                <Button intent="primary" variant="ghost">Ghost</Button>
              </div>
            </div>

            <Separator />

            <!-- Badges -->
            <div>
              <h3 class="text-text-tertiary mb-3 text-sm font-medium">Badges</h3>
              <div class="flex flex-wrap gap-2">
                <Badge intent="primary" variant="filled">Primary</Badge>
                <Badge intent="secondary" variant="filled">Secondary</Badge>
                <Badge intent="primary" variant="soft">Soft</Badge>
                <Badge intent="secondary" variant="soft">Soft</Badge>
              </div>
            </div>

            <Separator />

            <!-- Form Elements -->
            <div>
              <h3 class="text-text-tertiary mb-3 text-sm font-medium">Form Elements</h3>
              <div class="flex flex-wrap items-center gap-4">
                <Checkbox label="Checkbox" checked intent="primary" />
                <Toggle checked intent="primary" />
              </div>
            </div>

            <Separator />

            <!-- Card with Avatar -->
            <div>
              <h3 class="text-text-tertiary mb-3 text-sm font-medium">Composition</h3>
              <Card class="border-border-subtle">
                <div class="flex items-center gap-4 p-4">
                  <Avatar name="Theme Builder" size="lg" />
                  <div class="flex-1">
                    <p class="text-text-primary font-medium">Your Custom Theme</p>
                    <p class="text-text-tertiary text-sm">
                      Hue {brandHue}° · Chroma {brandChroma.toFixed(2)}
                    </p>
                  </div>
                  <Button intent="primary" size="sm">Apply</Button>
                </div>
              </Card>
            </div>

            <Separator />

            <!-- Alert -->
            <Alert intent="primary" variant="soft" size="sm">
              Soft fills like this one read the 50/900 stops of your generated ramp.
            </Alert>
          </div>
        </Card>
      </div>

      <!-- CSS Output -->
      <div>
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-text-primary text-lg font-semibold">CSS Output</h2>
          <Button
            size="sm"
            variant="outlined"
            intent={copied ? 'success' : 'neutral'}
            onclick={copyCSS}
          >
            {copied ? 'Copied!' : 'Copy CSS'}
          </Button>
        </div>
        <Card class="border-border-subtle shadow-[var(--blocks-shadow-md)]">
          <pre
            class="text-text-secondary overflow-x-auto p-6 font-mono text-sm leading-relaxed"><code
              >{cssOutput}</code
            ></pre>
        </Card>
      </div>

      <!-- Usage Instructions -->
      <div>
        <h2 class="text-text-primary mb-4 text-lg font-semibold">How to Use</h2>
        <Card class="border-border-subtle">
          <ol class="text-text-secondary space-y-4 p-6 text-sm">
            <li class="flex gap-3">
              <span
                class="bg-primary-subtle text-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                >1</span
              >
              <div class="min-w-0">
                <p class="text-text-primary font-medium">Adjust the sliders</p>
                <p>
                  Pick the hue and chroma of your brand. Lightness on Auto takes the step at which
                  the label on a filled button keeps 4.5:1 in both modes; set it yourself and that
                  check is yours too. Coming from a hex value? Start from the preset nearest your
                  brand, then nudge the hue until the 500 swatch matches. In a terminal,
                  <code class="bg-surface-subtle rounded-modify px-1.5 py-0.5 text-xs"
                    >bunx urbicon theme {brandHue}</code
                  > prints a theme for this hue.
                </p>
              </div>
            </li>
            <li class="flex gap-3">
              <span
                class="bg-primary-subtle text-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                >2</span
              >
              <div class="min-w-0">
                <p class="text-text-primary font-medium">Copy the CSS output</p>
                <p>
                  Click "Copy CSS" and save it as
                  <code class="bg-surface-subtle rounded-modify px-1.5 py-0.5 text-xs"
                    >my-theme.css</code
                  >, or paste it at the end of app.css, below the imports.
                </p>
              </div>
            </li>
            <li class="flex gap-3">
              <span
                class="bg-primary-subtle text-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                >3</span
              >
              <div class="min-w-0">
                <p class="text-text-primary font-medium">Import it after the base styles</p>
                <p>
                  In app.css:
                  <code class="bg-surface-subtle rounded-modify px-1.5 py-0.5 text-xs"
                    >@import '@urbicon-ui/blocks/style/index.css';</code
                  >
                  then
                  <code class="bg-surface-subtle rounded-modify px-1.5 py-0.5 text-xs"
                    >@import './my-theme.css';</code
                  >. The
                  <code class="bg-surface-subtle rounded-modify px-1.5 py-0.5 text-xs">@theme</code> block
                  needs Tailwind 4; it merges into the library tokens. If the builder flagged an intent
                  collision above, move that color before shipping.
                </p>
              </div>
            </li>
          </ol>
        </Card>
      </div>
    </div>
  </div>
</DocsPageLayout>
