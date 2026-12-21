import { describe, expect, it } from 'vitest';
import { extractChildMarkup } from './extract-markup';

/**
 * The inputs are the shapes that actually occur in `apps/docs` — a wrapper div
 * around the component, a spread plus static attributes, nested snippets, a
 * self-closing tag — rather than invented minimal cases. Each `describe`
 * names the playground it was taken from. A test that names none pins the
 * scanner instead: the JavaScript forms a declaration tag or an expression can
 * take, whether or not a playground uses them yet.
 */

/** `declarations` become top-level `const`s in the fake playground's script. */
function playground(children: string, declarations: string[] = []): string {
  const script = declarations.map((name) => `  const ${name} = 1;`).join('\n');
  return `<script lang="ts">
${script}
</script>

<PlaygroundConfigurator componentName="X">
  {#snippet children(values)}
${children}
  {/snippet}
</PlaygroundConfigurator>
`;
}

describe('extractChildMarkup', () => {
  it('returns nothing for a self-closing tag (PinInput)', () => {
    const source = playground('    <PinInput {...values} />');
    expect(extractChildMarkup(source, 'PinInput')).toEqual({ markup: null, unresolved: [] });
  });

  it('reaches through a layout wrapper (Collapsible)', () => {
    const source = playground(`    <div class="w-full max-w-lg">
      <Collapsible variant={values.variant} title="What are design tokens?">
        <p class="text-text-secondary text-sm">
          Design tokens are named values.
        </p>
      </Collapsible>
    </div>`);
    const { markup, unresolved } = extractChildMarkup(source, 'Collapsible');
    expect(unresolved).toEqual([]);
    // De-indented to column 0, and the wrapper div is gone — it is docs
    // scaffolding, not part of using the component.
    expect(markup).toBe(
      '<p class="text-text-secondary text-sm">\n  Design tokens are named values.\n</p>'
    );
  });

  it('keeps sibling children whole (SegmentGroup)', () => {
    const source = playground(`    <SegmentGroup {...values} value="list" ariaLabel="View mode">
      <SegmentItem value="list">List</SegmentItem>
      <SegmentItem value="grid">Grid</SegmentItem>
    </SegmentGroup>`);
    expect(extractChildMarkup(source, 'SegmentGroup').markup).toBe(
      '<SegmentItem value="list">List</SegmentItem>\n<SegmentItem value="grid">Grid</SegmentItem>'
    );
  });

  it('keeps named snippets, which is the content no data declaration can express (Card)', () => {
    const source = playground(`    <Card variant={values.variant}>
      {#snippet header()}
        <div class="font-semibold">Card Title</div>
      {/snippet}
      <div class="text-sm">Cards group related content.</div>
      {#snippet footer()}
        <Button variant="ghost">Cancel</Button>
      {/snippet}
    </Card>`);
    const { markup, unresolved } = extractChildMarkup(source, 'Card');
    expect(unresolved).toEqual([]);
    expect(markup).toContain('{#snippet header()}');
    expect(markup).toContain('{#snippet footer()}');
    expect(markup).toContain('Cards group related content.');
  });

  it('does not stop at a nested tag of the same name', () => {
    const source = playground(`    <Sidebar open={values.open}>
      <Sidebar nested>inner</Sidebar>
      <span>after the nested one</span>
    </Sidebar>`);
    expect(extractChildMarkup(source, 'Sidebar').markup).toContain('after the nested one');
  });

  it('is not fooled by a self-closing tag of the same name inside', () => {
    const source = playground(`    <Toolbar>
      <Toolbar.Divider />
      <span>still inside</span>
    </Toolbar>`);
    expect(extractChildMarkup(source, 'Toolbar').markup).toContain('still inside');
  });

  it('survives a `>` inside an attribute string', () => {
    const source = playground(`    <Alert title="5 > 3" intent={values.intent}>
      <span>body</span>
    </Alert>`);
    expect(extractChildMarkup(source, 'Alert').markup).toBe('<span>body</span>');
  });

  describe('unresolved references', () => {
    it('flags a script const the snippet would not declare', () => {
      const source = playground(
        `    <Chat>
        <ChatMessageList messages={playgroundMessages} />
      </Chat>`,
        ['playgroundMessages']
      );
      expect(extractChildMarkup(source, 'Chat').unresolved).toEqual(['playgroundMessages']);
    });

    it('accepts it once codeSetup declares it', () => {
      const source = playground(
        `    <Chat>
        <ChatMessageList messages={playgroundMessages} />
      </Chat>`,
        ['playgroundMessages']
      );
      expect(extractChildMarkup(source, 'Chat', ['playgroundMessages']).unresolved).toEqual([]);
    });

    it('flags the snippet parameter — the copied snippet has no `values`', () => {
      // The generated opening tag turns the control values into props; markup
      // that reads `values` itself refers to a name the copy never declares.
      const source = playground(`    <Button>
        {values.children}
      </Button>`);
      expect(extractChildMarkup(source, 'Button').unresolved).toEqual(['values']);
    });

    it('flags a destructured snippet parameter', () => {
      const source = `<PlaygroundConfigurator componentName="X">
  {#snippet children({ title })}
    <Alert>
      {title}
    </Alert>
  {/snippet}
</PlaygroundConfigurator>`;
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['title']);
    });

    // The `ignores …` cases below are false alarms for an identifier scan: it
    // has to special-case syntax, locals and the standard library, and still
    // gets `x`/`y`/`v`/`i` wrong. Checking against the playground's own
    // declarations makes each one a non-question.
    it('ignores block bindings and property names', () => {
      const source = playground(
        `    <List>
        {#each items as item}
          <span>{item.label}</span>
        {/each}
      </List>`,
        ['items']
      );
      expect(extractChildMarkup(source, 'List').unresolved).toEqual(['items']);
    });

    it('ignores arrow parameters and object keys (ChartFrame)', () => {
      const source = playground(
        `    <ChartFrame>
        {#snippet children({ innerWidth, innerHeight })}
          {const pts = $derived(demo.map((v, i) => ({ x: i * innerWidth, y: v * innerHeight })))}
          {#each pts as p (p.x)}
            <circle cx={p.x} cy={p.y} />
          {/each}
        {/snippet}
      </ChartFrame>`,
        ['demo']
      );
      // Only `demo` comes from the script — `v`, `i`, `x`, `y`, `pts`, `p` and
      // the snippet params do not.
      expect(extractChildMarkup(source, 'ChartFrame').unresolved).toEqual(['demo']);
    });

    it('ignores globals and named snippets', () => {
      const source = playground(`    <Card>
        {#snippet header()}
          <span>{Math.max(1, 2)}</span>
        {/snippet}
      </Card>`);
      expect(extractChildMarkup(source, 'Card').unresolved).toEqual([]);
    });

    it('flags a declaration tag bound above the tag (Alert)', () => {
      // In scope for the markup, but outside what gets extracted — a copied
      // snippet has it exactly as little as a script const.
      const source =
        playground(`    {const { title, children: description, ...props } = $derived(values)}
    <div class="w-full max-w-lg">
      <Alert {...props} {title}>
        {description}
      </Alert>
    </div>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['description']);
    });

    it('flags a {let} binding above the tag like a {const}', () => {
      const source = playground(`    {let open = $state(true)}
    <Alert>
      {open ? 'open' : 'closed'}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['open']);
    });

    it('does not count a const inside an expression as a markup binding', () => {
      const source = playground(`    <button onclick={() => { const label = 1; }}>reset</button>
    <Alert>
      <span>{label}</span>
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual([]);
    });

    it('does not flag a declaration tag bound inside the markup', () => {
      const source = playground(`    <Alert>
      {const label = $derived('x')}
      <span>{label}</span>
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual([]);
    });

    it('flags every declarator of a declaration tag, not just the first', () => {
      const source = playground(`    {const a = $derived(1), b = $derived(2)}
    <Alert>
      {b}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['b']);
    });

    it('reads past a comment between declarators', () => {
      const source = playground(`    {const a = $derived(1), // the first
      b = $derived(2)}
    <Alert>
      {b}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['b']);
    });

    it('flags the names after a destructuring default', () => {
      const source = playground(`    {const { a = 1, b } = $derived(values)}
    <Alert>
      {b}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['b']);
    });

    it('flags a rest element of a destructuring', () => {
      const source = playground(`    {const { title, ...props } = $derived(values)}
    <Alert {title}>
      {props.children}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['props']);
    });

    it('flags the bound name, not its type annotation', () => {
      const source = playground(`    {const count: number = $derived(1)}
    {const byId: Map<string, number> = $derived(new Map())}
    <Alert>
      {count} of {byId.size}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['byId', 'count']);
    });

    it('flags a declaration without an initializer', () => {
      const source = playground(`    {let label;}
    <Alert>
      {label}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['label']);
    });

    // A brace inside a string is text. Counted as code, it leaves the scanner
    // one level deep for the rest of the body, and no later tag is read.
    it.each([["{'{'}"], ['{"{"}'], ['{`{`}'], ["{`${'{'}`}"]])(
      'reads the tags after a brace inside a string: %s',
      (expression) => {
        const source = playground(`    <p title=${expression}></p>
    {const label = $derived(1)}
    <Alert>
      {label}
    </Alert>`);
        expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['label']);
      }
    );

    it('reads the references after a brace inside a string in the markup', () => {
      const source = playground(
        `    <Chat>
        <p title={'{'}></p>
        <ChatMessageList messages={playgroundMessages} />
      </Chat>`,
        ['playgroundMessages']
      );
      expect(extractChildMarkup(source, 'Chat').unresolved).toEqual(['playgroundMessages']);
    });

    it('does not let an apostrophe in a comment open a string', () => {
      const source = playground(`    <p title={/* don't */ 'x'}></p>
    {const label = $derived(1)}
    <Alert>
      {label}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual(['label']);
    });

    it('does not count a declaration tag inside an HTML comment', () => {
      const source = playground(`    <!-- {const ghost = $derived(1)} -->
    <Alert>
      {ghost}
    </Alert>`);
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual([]);
    });

    it('ignores a declaration name that only appears inside a string', () => {
      const source = playground(
        `    <Alert title="the demo value">
        <span>plain text mentioning demo</span>
      </Alert>`,
        ['demo']
      );
      expect(extractChildMarkup(source, 'Alert').unresolved).toEqual([]);
    });
  });

  it('returns nothing when the component is absent or the children are blank', () => {
    expect(extractChildMarkup(playground('    <Other />'), 'Missing').markup).toBeNull();
    expect(extractChildMarkup(playground('    <Card>\n\n    </Card>'), 'Card').markup).toBeNull();
  });
});
