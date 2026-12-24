import { describe, expect, it } from 'vitest';
import { lintDesign } from './linter.js';

/** ruleIds present in a lint of `code`. */
function ruleIds(code: string): string[] {
  return lintDesign(code).findings.map((f) => f.ruleId);
}
function apiFindings(code: string) {
  return lintDesign(code).findings.filter((f) => f.ruleId === 'api-hallucination');
}

describe('api-hallucination', () => {
  it('flags a foreign prop name and suggests the real one', () => {
    const f = apiFindings('<Button tone="primary">Go</Button>');
    expect(f).toHaveLength(1);
    expect(f[0]!.severity).toBe('warning');
    expect(f[0]!.kind).toBe('deterministic'); // scores against correctness, not craft
    expect(f[0]!.match).toBe('tone');
    expect(f[0]!.fix).toContain('intent');
    expect(f[0]!.line).toBe(1);
  });

  it('flags the shadcn `variant="outline"` spelling', () => {
    const f = apiFindings('<Button variant="outline">Go</Button>');
    expect(f).toHaveLength(1);
    expect(f[0]!.match).toBe('variant="outline"');
    expect(f[0]!.fix).toContain('outlined');
  });

  it('catches a foreign boolean prop and a shorthand prop', () => {
    expect(apiFindings('<Button isLoading>Go</Button>')[0]?.fix).toContain('loading');
    expect(apiFindings('<Button {isDisabled} />')[0]?.fix).toContain('disabled');
  });

  it('does NOT flag a valid per-component value (variant="solid" is real on Tab)', () => {
    // The proof that the value map is global-safe-only: `solid` is a real Tab variant,
    // so it must never be flagged. (Per-component validation is deferred to the catalog.)
    expect(apiFindings('<Tab variant="solid">x</Tab>')).toEqual([]);
  });

  it('does not flag valid Urbicon usage', () => {
    expect(
      apiFindings('<Button intent="primary" variant="outlined" size="md">Go</Button>')
    ).toEqual([]);
  });

  it('only fires on Urbicon components, not raw HTML or third-party components', () => {
    expect(apiFindings('<div tone="x">y</div>')).toEqual([]);
    expect(apiFindings('<MyButton tone="x">y</MyButton>')).toEqual([]);
  });

  it('only flags value confusions on string literals, not expressions', () => {
    // `variant={outline}` passes a JS variable named `outline` — not the bad literal.
    expect(apiFindings('<Button variant={outline}>x</Button>')).toEqual([]);
  });

  it('ignores a tag inside a string: rendered text, a condition, a script', () => {
    expect(apiFindings(`<p>{"<Button tone='x' variant='outline'>"}</p>`)).toEqual([]);
    expect(apiFindings(`{#if code === '<Button tone="x">'}<p>y</p>{/if}`)).toEqual([]);
    expect(apiFindings(`<script>const code = '<Button tone="x">';</script>`)).toEqual([]);
    expect(lintDesign(`const code = '<Button tone="x">';`, { mode: 'code' }).findings).toEqual([]);
    // The control: the same tag next to such a string.
    expect(apiFindings(`<p>{"<Button>"}</p><Button tone="x">y</Button>`)).toHaveLength(1);
  });

  it('goes by the import: an alias is ours, a namesake from elsewhere is not', () => {
    const from = (clause: string, tag: string) =>
      apiFindings(`<script>${clause}</script><${tag} tone="x" />`).length;
    expect(from("import { Button } from '@urbicon-ui/blocks';", 'Button')).toBe(1);
    expect(from("import { Button as B } from '@urbicon-ui/blocks';", 'B')).toBe(1);
    expect(from("import * as UI from '@urbicon-ui/blocks';", 'UI.Button')).toBe(1);
    expect(from("import Button from './Button.svelte';", 'Button')).toBe(0);
    expect(from("import { Button } from 'other-ui';", 'Button')).toBe(0);
  });

  it('ignores usages inside comments (masked before the scan)', () => {
    expect(ruleIds('<!-- <Button tone="x">y</Button> -->')).not.toContain('api-hallucination');
  });

  it('deducts from the correctness axis', () => {
    const report = lintDesign('<Button tone="primary">Go</Button>');
    expect(report.scores.correctness).toBeLessThan(100);
  });
});

function ariaFindings(code: string) {
  return lintDesign(code).findings.filter((f) => f.ruleId === 'icon-button-no-label');
}

describe('icon-button-no-label', () => {
  it('flags an icon-only button with no accessible name', () => {
    const f = ariaFindings('<button><SearchIcon /></button>');
    expect(f).toHaveLength(1);
    expect(f[0]!.severity).toBe('warning');
    expect(f[0]!.kind).toBe('deterministic');
    expect(f[0]!.fix).toContain('aria-label');
  });

  it('flags an icon-only Urbicon <Button> too', () => {
    expect(ariaFindings('<Button><Icon name="x" /></Button>')).toHaveLength(1);
  });

  it('does not flag when an accessible name is present', () => {
    expect(ariaFindings('<button aria-label="Search"><SearchIcon /></button>')).toEqual([]);
    expect(ariaFindings('<button title="Search"><svg /></button>')).toEqual([]);
  });

  it('does not flag when visible or sr-only text labels the control', () => {
    expect(ariaFindings('<button><SearchIcon /> Search</button>')).toEqual([]);
    expect(
      ariaFindings('<button><span class="sr-only">Search</span><SearchIcon /></button>')
    ).toEqual([]);
  });

  it('skips when a dynamic child or a spread might carry the name', () => {
    expect(ariaFindings('<button><Icon />{label}</button>')).toEqual([]); // {…} could be the label
    expect(ariaFindings('<Button {...rest}><Icon /></Button>')).toEqual([]); // spread may add aria-label
  });

  it('does not flag a button with text but no icon, or a non-button icon holder', () => {
    expect(ariaFindings('<button>Save</button>')).toEqual([]);
    expect(ariaFindings('<div><SearchIcon /></div>')).toEqual([]);
  });

  it('ignores an empty aria-label (still no accessible name)', () => {
    expect(ariaFindings('<button aria-label=""><SearchIcon /></button>')).toHaveLength(1);
  });
});
