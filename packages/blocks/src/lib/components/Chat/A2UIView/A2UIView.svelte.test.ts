// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as attacks from './__fixtures__/hostile/attacks';
import A2UIView from './A2UIView.svelte';
import { A2UI_ISSUE_CODES, type A2uiActionEvent, type A2uiValidationIssue } from './a2ui.types';
import { basicA2uiCatalog } from './a2ui-basic-catalog';
import { A2UI_MAX_DATA_DEPTH } from './a2ui-data';
import { A2UI_CATALOG_ID, A2UI_UPSTREAM_BASIC_CATALOG_ID } from './a2ui-registry';
import { validateA2uiPayload } from './a2ui-validate';
import type { A2UIViewProps } from './index';
import { urbiconA2uiCatalog } from './urbicon/a2ui-urbicon-catalog';
import { URBICON_A2UI_CATALOG_ID, urbiconA2uiCatalogSpec } from './urbicon/a2ui-urbicon-registry';

// DOM/interaction tests for the A2UI renderer. The processor + validator +
// pointer engines have their own node suites (a2ui-*.test.ts); here we assert
// what reaches the DOM: catalog → real primitives, spec-exact actions, live
// two-way binding, the incremental-vs-rebuild path, fault chips + validation
// reporting, streaming placeholders, and the URL policy on images. House stack:
// Svelte's own mount/unmount (not @testing-library/svelte), @testing-library/dom
// queries, no jest-dom. Reactive-prop tests mutate a `$state` object inside
// flushSync — never spread it (spreading severs the proxy).

const V = '1.0';
type Envelope = Record<string, unknown>;

function surface(id = 's'): Envelope {
  return { version: V, createSurface: { surfaceId: id, catalogId: A2UI_CATALOG_ID } };
}
function comps(components: unknown[], id = 's'): Envelope {
  return { version: V, updateComponents: { surfaceId: id, components } };
}
function data(value: unknown, id = 's'): Envelope {
  return { version: V, updateDataModel: { surfaceId: id, value } };
}

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(initial: A2UIViewProps) {
  const props = $state(initial);
  const instance = mount(A2UIView, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
  return props;
}

describe('A2UIView — catalog rendering + actions', () => {
  it('renders a real Button and dispatches a spec-exact action with a resolved binding', async () => {
    const user = userEvent.setup();
    const actions: A2uiActionEvent[] = [];
    render({
      payload: [
        surface(),
        data({ name: 'Ada' }),
        comps([
          { id: 'root', component: 'Column', children: ['title', 'who', 'go'] },
          { id: 'title', component: 'Text', text: '## Hello' },
          { id: 'who', component: 'Text', text: { '@path': '/name' } },
          {
            id: 'go',
            component: 'Button',
            variant: 'primary',
            child: 'go_label',
            action: { event: { name: 'submit', context: { who: { '@path': '/name' } } } }
          },
          { id: 'go_label', component: 'Text', text: 'Go' }
        ])
      ],
      onAction: (actionEvent) => actions.push(actionEvent)
    });

    // The Markdown heading + the data-bound Text both render.
    expect(document.querySelector('h2')?.textContent).toBe('Hello');
    expect(document.body.textContent).toContain('Ada');

    const button = screen.getByRole('button', { name: /Go/ });
    await user.click(button);
    flushSync();

    expect(actions).toHaveLength(1);
    const event = actions[0];
    expect(event.name).toBe('submit');
    expect(event.surfaceId).toBe('s');
    expect(event.sourceComponentId).toBe('go');
    // context binding resolved against the model in scope.
    expect(event.context).toEqual({ who: 'Ada' });
    expect(event.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
    // Without sendDataModel the action carries only what `context` declares.
    expect(event.dataModel).toBeUndefined();
  });

  // The protocol gives the agent no way to observe typing — only an action
  // reaches it. `sendDataModel` is what keeps that one round-trip informative.
  describe('sendDataModel', () => {
    const sendingSurface = (): Envelope => ({
      version: V,
      createSurface: { surfaceId: 's', catalogId: A2UI_CATALOG_ID, sendDataModel: true }
    });
    const form = (): unknown[] => [
      { id: 'root', component: 'Column', children: ['field', 'go'] },
      { id: 'field', component: 'TextField', label: 'Name', value: { '@path': '/name' } },
      {
        id: 'go',
        component: 'Button',
        child: 'go_label',
        action: { event: { name: 'submit', context: {} } }
      },
      { id: 'go_label', component: 'Text', text: 'Go' }
    ];

    it('attaches the whole data model to a dispatched action', async () => {
      const user = userEvent.setup();
      const actions: A2uiActionEvent[] = [];
      render({
        payload: [sendingSurface(), data({ name: 'Ada', agreed: true }), comps(form())],
        onAction: (actionEvent) => actions.push(actionEvent)
      });

      await user.click(screen.getByRole('button', { name: /Go/ }));
      flushSync();

      // `context` is empty, yet the agent still learns what the user entered.
      expect(actions[0].context).toEqual({});
      expect(actions[0].dataModel).toEqual({ name: 'Ada', agreed: true });
    });

    it('sends the state at click time, not at render time', async () => {
      const user = userEvent.setup();
      const actions: A2uiActionEvent[] = [];
      render({
        payload: [sendingSurface(), data({ name: '' }), comps(form())],
        onAction: (actionEvent) => actions.push(actionEvent)
      });

      await user.type(screen.getByLabelText('Name'), 'Grace');
      await user.click(screen.getByRole('button', { name: /Go/ }));
      flushSync();

      expect(actions[0].dataModel).toEqual({ name: 'Grace' });
    });

    it('reports nothing about the spec property', () => {
      const reported: A2uiValidationIssue[][] = [];
      render({
        payload: [sendingSurface(), comps([{ id: 'root', component: 'Text', text: 'hi' }])],
        onValidationError: (issues) => reported.push(issues)
      });

      expect(reported).toEqual([]);
    });
  });

  // An agent that fetches a list mid-conversation (free slots, search hits)
  // writes it into the data model and binds `options` to it — otherwise it would
  // have to rewrite the component for every result.
  describe('options bound to the data model', () => {
    const picker = (options: unknown) =>
      comps([
        {
          id: 'root',
          component: 'ChoicePicker',
          label: 'Time',
          value: { '@path': '/time' },
          options
        }
      ]);

    it('renders the options a { "@path" } binding resolves to', () => {
      render({
        payload: [
          surface(),
          data({
            time: [],
            slots: [
              { label: '09:00', value: '9' },
              { label: '13:45', value: '13' }
            ]
          }),
          picker({ '@path': '/slots' })
        ]
      });

      expect(document.body.textContent).toContain('09:00');
      expect(document.body.textContent).toContain('13:45');
    });

    it('picks up options that arrive in a later envelope', () => {
      const props = render({
        payload: [surface(), data({ time: [] }), picker({ '@path': '/slots' })]
      });

      expect(document.body.textContent).not.toContain('16:00');

      // The patch the agent sends after fetching — same surface, new data.
      props.payload = [
        ...(props.payload as unknown[]),
        data({ time: [], slots: [{ label: '16:00', value: '16' }] })
      ];
      flushSync();

      expect(document.body.textContent).toContain('16:00');
    });

    it('reports a binding that resolves to something other than an option list', () => {
      const reported: A2uiValidationIssue[][] = [];
      render({
        payload: [surface(), data({ slots: 'not-a-list' }), picker({ '@path': '/slots' })],
        onValidationError: (issues) => reported.push(issues)
      });

      const issue = reported.flat().find((i) => i.code === A2UI_ISSUE_CODES.OPTIONS_NOT_A_LIST);
      expect(issue?.severity).toBe('warning');
      expect(issue?.message).toContain('/slots');
    });

    it('stays silent while the bound data has not arrived yet', () => {
      const reported: A2uiValidationIssue[][] = [];
      render({
        payload: [surface(), data({ time: [] }), picker({ '@path': '/slots' })],
        onValidationError: (issues) => reported.push(issues)
      });

      expect(reported.flat().some((i) => i.code === A2UI_ISSUE_CODES.OPTIONS_NOT_A_LIST)).toBe(
        false
      );
    });

    it('still rejects a literal that is not an option array', () => {
      const reported: A2uiValidationIssue[][] = [];
      render({
        payload: [surface(), picker('nope')],
        onValidationError: (issues) => reported.push(issues)
      });

      expect(
        reported
          .flat()
          .some((i) => i.code === A2UI_ISSUE_CODES.TYPE_MISMATCH && i.severity === 'error')
      ).toBe(true);
    });
  });

  it('renders Text body markdown through StreamingMarkdown', () => {
    render({
      payload: [surface(), comps([{ id: 'root', component: 'Text', text: 'A **bold** claim' }])]
    });
    const strong = document.querySelector('strong');
    expect(strong?.textContent).toBe('bold');
    expect(document.body.textContent).toContain('A bold claim');
  });
});

// The consent gate the Basic-catalog prop set cannot express: Button.disabled is
// Urbicon's, and `not` is the only way to say "disabled UNTIL agreed".
describe('A2UIView — consent gate and surface requirements (Urbicon catalog)', () => {
  const urbiconSurface = (id = 's'): Envelope => ({
    version: V,
    createSurface: { surfaceId: id, catalogId: URBICON_A2UI_CATALOG_ID }
  });
  const agreedGate = { '@call': 'not', args: { value: { '@path': '/agreed' } } };
  const consentForm = (withCheckbox: boolean, disabled: unknown = agreedGate): unknown[] => [
    {
      id: 'root',
      component: 'Column',
      children: withCheckbox ? ['agree', 'book'] : ['book']
    },
    ...(withCheckbox
      ? [
          {
            id: 'agree',
            component: 'Checkbox',
            label: 'I accept the cancellation policy',
            value: { '@path': '/agreed' }
          }
        ]
      : []),
    {
      id: 'book',
      component: 'Button',
      child: 'bookLabel',
      action: { event: { name: 'book' } },
      disabled
    },
    { id: 'bookLabel', component: 'Text', text: 'Book' }
  ];

  it('keeps the Button disabled until the consent checkbox is ticked', async () => {
    const user = userEvent.setup();
    const actions: A2uiActionEvent[] = [];
    const reported: A2uiValidationIssue[][] = [];
    render({
      catalogs: [urbiconA2uiCatalog],
      // `/agreed` is never initialised: an unset path counts as false.
      payload: [urbiconSurface(), comps(consentForm(true))],
      onAction: (actionEvent) => actions.push(actionEvent),
      onValidationError: (issues) => reported.push(issues)
    });
    const book = () => screen.getByRole('button', { name: /Book/ }) as HTMLButtonElement;
    const consent = screen.getByLabelText('I accept the cancellation policy');

    expect(book().disabled).toBe(true);
    await user.click(book());
    expect(actions).toHaveLength(0);

    await user.click(consent);
    flushSync();
    expect(book().disabled).toBe(false);
    await user.click(book());
    expect(actions.map((a) => a.name)).toEqual(['book']);

    await user.click(consent);
    flushSync();
    expect(book().disabled).toBe(true);
    // A well-formed gate is no issue at all.
    expect(reported.flat()).toEqual([]);
  });

  it('keeps the Button disabled when its gate cannot be evaluated, and says why', async () => {
    const user = userEvent.setup();
    const reported: A2uiValidationIssue[][] = [];
    // Upstream's own button-gating example nests `required` inside `and`.
    const upstreamShaped = {
      '@call': 'not',
      args: {
        value: {
          '@call': 'and',
          args: {
            values: [
              { '@call': 'required', args: { value: { '@path': '/name' } } },
              { '@path': '/agreed' }
            ]
          }
        }
      }
    };
    render({
      catalogs: [urbiconA2uiCatalog],
      payload: [urbiconSurface(), comps(consentForm(true, upstreamShaped))],
      onValidationError: (issues) => reported.push(issues)
    });
    const book = () => screen.getByRole('button', { name: /Book/ }) as HTMLButtonElement;

    expect(book().disabled).toBe(true);
    await user.click(screen.getByLabelText('I accept the cancellation policy'));
    flushSync();
    expect(book().disabled).toBe(true);
    expect(reported.flat()).toEqual([
      expect.objectContaining({ severity: 'error', code: A2UI_ISSUE_CODES.TYPE_MISMATCH })
    ]);
  });

  // A2UI 1.0 says what a DynamicBoolean counts as: JavaScript truthiness would
  // disable on "yes" and on "false".
  it('reads a plainly bound disabled as the protocol coerces a boolean', () => {
    for (const [held, disabled] of [
      [true, true],
      ['true', true],
      [1, true],
      ['yes', false],
      ['false', false],
      [0, false],
      [false, false],
      [undefined, false]
    ] as const) {
      render({
        catalogs: [urbiconA2uiCatalog],
        payload: [
          urbiconSurface(),
          data({ locked: held }),
          comps(consentForm(false, { '@path': '/locked' }))
        ]
      });
      expect((screen.getByRole('button', { name: /Book/ }) as HTMLButtonElement).disabled).toBe(
        disabled
      );
      dispose?.();
      dispose = undefined;
      document.body.replaceChildren();
    }
  });

  describe('gated the upstream way, with checks', () => {
    /** The consent form with `book` gated by `button` (checks, disabled, or both) instead. */
    const checkedForm = (button: Record<string, unknown>): unknown[] =>
      consentForm(true).map((entry) => {
        const { disabled: _gate, ...rest } = entry as Record<string, unknown>;
        return rest.id === 'book' ? { ...rest, ...button } : entry;
      });
    const book = () => screen.getByRole('button', { name: /Book/ }) as HTMLButtonElement;
    const consent = () => screen.getByLabelText('I accept the cancellation policy');

    it('keeps the Button disabled until every check passes', async () => {
      const user = userEvent.setup();
      const actions: A2uiActionEvent[] = [];
      const reported: A2uiValidationIssue[][] = [];
      render({
        catalogs: [urbiconA2uiCatalog],
        payload: [
          urbiconSurface(),
          comps(
            checkedForm({
              '@checks': [{ condition: { '@path': '/agreed' }, message: 'Accept the policy' }]
            })
          )
        ],
        onAction: (actionEvent) => actions.push(actionEvent),
        onValidationError: (issues) => reported.push(issues)
      });

      expect(book().disabled).toBe(true);
      await user.click(consent());
      flushSync();
      expect(book().disabled).toBe(false);
      await user.click(book());
      expect(actions.map((a) => a.name)).toEqual(['book']);
      await user.click(consent());
      flushSync();
      expect(book().disabled).toBe(true);
      expect(reported.flat()).toEqual([]);
    });

    // A condition may resolve to a boolean or to a validation result.
    it('passes a check on a condition that counts as true', () => {
      for (const [agreed, disabled] of [
        [true, false],
        ['true', false],
        [1, false],
        [{ valid: true }, false],
        ['yes', true],
        [0, true],
        [{ valid: false, message: 'Card expired' }, true]
      ] as const) {
        render({
          catalogs: [urbiconA2uiCatalog],
          payload: [
            urbiconSurface(),
            data({ agreed }),
            comps(
              checkedForm({
                '@checks': [{ condition: { '@path': '/agreed' }, message: 'Accept the policy' }]
              })
            )
          ]
        });
        expect(book().disabled, `agreed ${JSON.stringify(agreed)}`).toBe(disabled);
        dispose?.();
        dispose = undefined;
        document.body.replaceChildren();
      }
    });

    it("holds upstream's own example closed, and says why", async () => {
      const user = userEvent.setup();
      const reported: A2uiValidationIssue[][] = [];
      const required = { '@call': 'required', args: { value: { '@path': '/agreed' } } };
      render({
        catalogs: [urbiconA2uiCatalog],
        payload: [
          urbiconSurface(),
          comps(
            checkedForm({
              '@checks': [
                {
                  condition: {
                    '@call': 'and',
                    args: { values: [required, { '@path': '/agreed' }] }
                  },
                  message: 'You must accept the terms'
                }
              ]
            })
          )
        ],
        onValidationError: (issues) => reported.push(issues)
      });

      await user.click(consent());
      flushSync();
      expect(book().disabled).toBe(true);
      expect(reported.flat()).toEqual([
        expect.objectContaining({ severity: 'error', code: A2UI_ISSUE_CODES.TYPE_MISMATCH })
      ]);
    });

    it('reads a relative condition against its own template item', () => {
      render({
        catalogs: [urbiconA2uiCatalog],
        payload: [
          urbiconSurface(),
          data({ rows: [{ ok: true }, { ok: false }, { ok: 'true' }] }),
          comps([
            { id: 'root', component: 'List', children: { componentId: 'row', path: '/rows' } },
            {
              id: 'row',
              component: 'Button',
              child: 'rowLabel',
              action: { event: { name: 'pick' } },
              '@checks': [{ condition: { '@path': 'ok' }, message: 'Not available' }]
            },
            { id: 'rowLabel', component: 'Text', text: 'Pick' }
          ])
        ]
      });
      const rows = screen.getAllByRole('button', { name: 'Pick' }) as HTMLButtonElement[];
      expect(rows.map((button) => button.disabled)).toEqual([false, true, false]);
    });

    it('disables while either disabled or checks asks for it', async () => {
      const user = userEvent.setup();
      for (const [locked, ticked, expected] of [
        [true, true, true],
        [false, false, true],
        [false, true, false]
      ] as const) {
        render({
          catalogs: [urbiconA2uiCatalog],
          payload: [
            urbiconSurface(),
            data({ locked }),
            comps(
              checkedForm({
                disabled: { '@path': '/locked' },
                '@checks': [{ condition: { '@path': '/agreed' }, message: 'Accept the policy' }]
              })
            )
          ]
        });
        if (ticked) await user.click(consent());
        flushSync();
        expect(book().disabled, `locked ${locked}, ticked ${ticked}`).toBe(expected);
        dispose?.();
        dispose = undefined;
        document.body.replaceChildren();
      }
    });
  });

  it('reports a consent box the agent cannot hold on the catalog it picked, as one relayed error', () => {
    // Exactly the documented wiring; the agent names upstream's Basic catalog id,
    // which resolves to the Basic subset — where no Urbicon `Checkbox` exists.
    const reports: A2uiValidationIssue[][] = [];
    const props = render({
      catalogs: [urbiconA2uiCatalog],
      surfaceRequirements: {
        booking: [{ component: 'Checkbox', path: '/agreed', description: 'consent' }]
      },
      streaming: true,
      payload: [
        {
          version: V,
          createSurface: {
            surfaceId: 'booking',
            catalogId: A2UI_UPSTREAM_BASIC_CATALOG_ID
          }
        },
        comps(
          [
            { id: 'root', component: 'Column', children: ['note'] },
            { id: 'note', component: 'Text', text: 'Three nights in Cala' }
          ],
          'booking'
        )
      ],
      onValidationError: (issues) => reports.push(issues)
    });
    flushSync(() => {
      props.streaming = false;
    });
    flushSync();

    const errors = (reports.at(-1) ?? []).filter((i) => i.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      code: A2UI_ISSUE_CODES.MISSING_REQUIRED_COMPONENT,
      surfaceId: 'booking'
    });
    expect(errors[0].message).toContain(`"@catalogId": "${URBICON_A2UI_CATALOG_ID}"`);
    expect(reports.flat().some((i) => i.code === A2UI_ISSUE_CODES.INVALID_REQUIREMENT)).toBe(false);
  });

  it('reports a missing required checkbox once the surface settles, and none when present', () => {
    const surfaceRequirements = {
      s: [{ component: 'Checkbox', path: '/agreed', description: 'consent' }]
    };
    const missing = (batches: A2uiValidationIssue[][]) =>
      batches.flat().filter((i) => i.code === A2UI_ISSUE_CODES.MISSING_REQUIRED_COMPONENT);

    const reports: A2uiValidationIssue[][] = [];
    const props = render({
      catalogs: [urbiconA2uiCatalog],
      surfaceRequirements,
      payload: [urbiconSurface(), comps(consentForm(false))],
      streaming: true,
      onValidationError: (issues) => reports.push(issues)
    });
    // Mid-stream the checkbox may simply not have arrived yet.
    expect(missing(reports)).toEqual([]);

    flushSync(() => {
      props.streaming = false;
    });
    flushSync();
    expect(missing(reports)).toHaveLength(1);
    expect(missing(reports)[0]).toMatchObject({ severity: 'error', surfaceId: 's' });
    // Reported through the issue channel only — the surface still renders.
    expect(screen.getByRole('button', { name: /Book/ })).toBeTruthy();

    dispose?.();
    document.body.replaceChildren();
    const presentReports: A2uiValidationIssue[][] = [];
    render({
      catalogs: [urbiconA2uiCatalog],
      surfaceRequirements,
      payload: [urbiconSurface(), comps(consentForm(true))],
      onValidationError: (issues) => presentReports.push(issues)
    });
    // Present: nothing to report, so the issue-free render stays silent.
    expect(presentReports).toEqual([]);
  });

  // What the prop's JSDoc states: the object is read once, at mount.
  it('ignores surfaceRequirements passed after mount, even on a rebuild', () => {
    const one = { s: [{ component: 'Checkbox' }] };
    const two = { s: [{ component: 'Checkbox' }, { component: 'Slider' }] };
    const reports: A2uiValidationIssue[][] = [];
    const missing = () =>
      reports.at(-1)?.filter((i) => i.code === A2UI_ISSUE_CODES.MISSING_REQUIRED_COMPONENT);
    // Control: mounted with both entries, the view reports both.
    render({
      catalogs: [urbiconA2uiCatalog],
      surfaceRequirements: two,
      payload: [urbiconSurface(), comps(consentForm(false))],
      onValidationError: (issues) => reports.push(issues)
    });
    expect(missing()).toHaveLength(2);
    dispose?.();
    document.body.replaceChildren();

    const props = render({
      catalogs: [urbiconA2uiCatalog],
      surfaceRequirements: one,
      payload: [urbiconSurface(), comps(consentForm(false))],
      onValidationError: (issues) => reports.push(issues)
    });
    expect(missing()).toHaveLength(1);
    flushSync(() => {
      props.surfaceRequirements = two;
    });
    // A payload that does not extend the last one rebuilds the processor; the
    // Markdown in a plain Text adds a warning, so the rebuild reports anew.
    const before = reports.length;
    flushSync(() => {
      props.payload = [
        urbiconSurface(),
        comps([...consentForm(false), { id: 'note', component: 'Text', text: '**rebuilt**' }])
      ];
    });
    expect(reports.length).toBeGreaterThan(before);
    expect(reports.at(-1)?.some((i) => i.code === A2UI_ISSUE_CODES.MARKDOWN_IN_TEXT)).toBe(true);
    expect(missing()).toHaveLength(1);
  });

  it('misses a box once the user hides the container around it, as the server does', async () => {
    const user = userEvent.setup();
    const surfaceRequirements = { s: [{ component: 'Checkbox', path: '/agreed' }] };
    const payload = [
      urbiconSurface(),
      comps([
        { id: 'root', component: 'Column', children: ['hide', 'box'] },
        { id: 'hide', component: 'Checkbox', label: 'Hide', value: { '@path': '/hide' } },
        {
          id: 'box',
          component: 'Column',
          children: ['agree'],
          '@accessibility': { hidden: { '@path': '/hide' } }
        },
        { id: 'agree', component: 'Checkbox', label: 'I agree', value: { '@path': '/agreed' } }
      ])
    ];
    let reported: A2uiValidationIssue[] = [];
    render({
      catalogs: [urbiconA2uiCatalog],
      surfaceRequirements,
      payload,
      onValidationError: (issues) => {
        reported = issues;
      }
    });
    expect(reported).toEqual([]);

    await user.click(screen.getByRole('checkbox', { name: 'Hide' }));
    flushSync();
    const server = validateA2uiPayload([...payload, data({ hide: true })], {
      catalogs: [urbiconA2uiCatalogSpec],
      surfaceRequirements
    });
    expect(server.map((i) => i.code)).toEqual([A2UI_ISSUE_CODES.MISSING_REQUIRED_COMPONENT]);
    expect(reported).toEqual(server);
  });
});

describe('A2UIView — two-way binding', () => {
  it('writes typing into the model so a bound label updates live', async () => {
    const user = userEvent.setup();
    render({
      payload: [
        surface(),
        data({ name: '' }),
        comps([
          { id: 'root', component: 'Column', children: ['field', 'echo'] },
          { id: 'field', component: 'TextField', label: 'Name', value: { '@path': '/name' } },
          { id: 'echo', component: 'Text', text: { '@path': '/name' } }
        ])
      ]
    });

    const input = document.querySelector('input[type="text"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    await user.type(input, 'Ada');
    flushSync();

    expect(input.value).toBe('Ada');
    // The echo Text (markdown, not an <input>) reflects the same path live —
    // 'Ada' in textContent can only come from the echo.
    expect(document.body.textContent).toContain('Ada');
  });

  // A2UI's conformance case for a list of strings: `""` is the item itself.
  it('shows and edits each item of a template over strings through the empty path', async () => {
    const user = userEvent.setup();
    render({
      payload: [
        surface(),
        data({ tags: ['urgent', 'home'] }),
        comps([
          { id: 'root', component: 'Column', children: ['list', 'echo'] },
          { id: 'list', component: 'List', children: { componentId: 'tag', path: '/tags' } },
          { id: 'tag', component: 'TextField', label: 'Tag', value: { '@path': '' } },
          { id: 'echo', component: 'Text', text: { '@path': '/tags/1' } }
        ])
      ]
    });
    const inputs = [...document.querySelectorAll('input[type="text"]')] as HTMLInputElement[];
    expect(inputs.map((input) => input.value)).toEqual(['urgent', 'home']);
    await user.type(inputs[1], 'work');
    flushSync();
    expect(document.body.textContent).toContain('homework');
  });

  it('preserves an edit across an incremental envelope append (referential prefix)', async () => {
    const user = userEvent.setup();
    const props = render({
      payload: [
        surface(),
        data({ name: '' }),
        comps([
          { id: 'root', component: 'Column', children: ['field'] },
          { id: 'field', component: 'TextField', label: 'Name', value: { '@path': '/name' } }
        ])
      ]
    });

    const input = document.querySelector('input[type="text"]') as HTMLInputElement;
    await user.type(input, 'Ada');
    flushSync();
    expect(input.value).toBe('Ada');

    // Append keeps the first three envelopes by reference → incremental apply,
    // the data-model edit survives, and the new node renders.
    flushSync(() => {
      props.payload = [
        ...(props.payload as unknown[]),
        comps([
          { id: 'root', component: 'Column', children: ['field', 'extra'] },
          { id: 'extra', component: 'Text', text: 'Appended' }
        ])
      ];
    });
    flushSync();

    expect((document.querySelector('input[type="text"]') as HTMLInputElement).value).toBe('Ada');
    expect(document.body.textContent).toContain('Appended');
  });

  it('rebuilds (discarding edits) when the payload prefix is not referentially identical', async () => {
    const user = userEvent.setup();
    const props = render({
      payload: [
        surface(),
        data({ name: '' }),
        comps([
          { id: 'root', component: 'Column', children: ['field'] },
          { id: 'field', component: 'TextField', label: 'Name', value: { '@path': '/name' } }
        ])
      ]
    });

    const input = document.querySelector('input[type="text"]') as HTMLInputElement;
    await user.type(input, 'Ada');
    flushSync();
    expect(input.value).toBe('Ada');

    // Brand-new array of fresh envelope objects → full rebuild, model reset.
    flushSync(() => {
      props.payload = [
        surface(),
        data({ name: '' }),
        comps([
          { id: 'root', component: 'Column', children: ['field'] },
          { id: 'field', component: 'TextField', label: 'Name', value: { '@path': '/name' } }
        ])
      ];
    });
    flushSync();

    expect((document.querySelector('input[type="text"]') as HTMLInputElement).value).toBe('');
  });
});

describe('A2UIView — ChoicePicker', () => {
  it('renders mutuallyExclusive as radios and writes a single-element array on select', async () => {
    const user = userEvent.setup();
    render({
      payload: [
        surface(),
        data({ choice: ['a'] }),
        comps([
          {
            id: 'root',
            component: 'ChoicePicker',
            variant: 'mutuallyExclusive',
            value: { '@path': '/choice' },
            options: [
              { label: 'Apple', value: 'a' },
              { label: 'Banana', value: 'b' }
            ]
          }
        ])
      ]
    });

    const radios = document.querySelectorAll('input[type="radio"]');
    expect(radios.length).toBe(2);
    const apple = screen.getByLabelText('Apple') as HTMLInputElement;
    const banana = screen.getByLabelText('Banana') as HTMLInputElement;
    expect(apple.checked).toBe(true);

    await user.click(banana);
    flushSync();
    expect(banana.checked).toBe(true);
    expect(apple.checked).toBe(false);
  });

  it('renders multipleSelection as checkboxes and toggles the model array', async () => {
    const user = userEvent.setup();
    render({
      payload: [
        surface(),
        data({ choice: ['a'] }),
        comps([
          {
            id: 'root',
            component: 'ChoicePicker',
            variant: 'multipleSelection',
            value: { '@path': '/choice' },
            options: [
              { label: 'Apple', value: 'a' },
              { label: 'Banana', value: 'b' }
            ]
          }
        ])
      ]
    });

    const checkboxes = document.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes.length).toBe(2);
    const apple = screen.getByLabelText('Apple') as HTMLInputElement;
    const banana = screen.getByLabelText('Banana') as HTMLInputElement;
    expect(apple.checked).toBe(true);
    expect(banana.checked).toBe(false);

    await user.click(banana);
    flushSync();
    expect(banana.checked).toBe(true);
    expect(apple.checked).toBe(true);
  });
});

describe('A2UIView — images (URL policy)', () => {
  it.each([['https://evil.example/x.png'], ['/\\evil.example/x.png']])(
    'blocks an external image by default and shows the description chip: %s',
    (url) => {
      render({
        payload: [surface(), comps([{ id: 'root', component: 'Image', url, description: 'A cat' }])]
      });
      expect(document.querySelector('img')).toBeNull();
      expect(document.body.textContent).toContain('Image blocked');
      expect(document.body.textContent).toContain('A cat');
    }
  );

  it('renders an allowlisted image as an <img>', () => {
    render({
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Image',
            url: 'https://good.example/x.png',
            description: 'A cat'
          }
        ])
      ],
      urlPolicy: { allowedImagePrefixes: ['https://good.example/'] }
    });
    const img = document.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('https://good.example/x.png');
    expect(img?.getAttribute('alt')).toBe('A cat');
  });
});

describe('A2UIView — validation surfacing', () => {
  it('renders a fault chip and reports an issue for an unsupported component', () => {
    const reported: A2uiValidationIssue[][] = [];
    render({
      payload: [
        surface(),
        comps([
          { id: 'root', component: 'Column', children: ['m'] },
          { id: 'm', component: 'Modal', trigger: 'x', content: 'y' }
        ])
      ],
      onValidationError: (issues) => reported.push(issues)
    });

    expect(document.body.textContent).toContain('Unsupported component');
    expect(document.body.textContent).toContain('Modal');
    expect(reported.flat().some((i) => i.code === A2UI_ISSUE_CODES.UNSUPPORTED_COMPONENT)).toBe(
      true
    );
  });

  it('shows a placeholder for a dangling ref while streaming and a fault once settled', () => {
    const reported: A2uiValidationIssue[][] = [];
    const props = render({
      payload: [surface(), comps([{ id: 'root', component: 'Column', children: ['missing'] }])],
      streaming: true,
      onValidationError: (issues) => reported.push(issues)
    });

    // Streaming: the not-yet-defined reference renders a placeholder, not a fault.
    expect(screen.getByText('Loading UI')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Unsupported component');

    flushSync(() => {
      props.streaming = false;
    });
    flushSync();

    // Settled: the dangling reference becomes a visible fault + a reported error
    // (the first, streaming, report carried it as a warning).
    expect(document.body.textContent).toContain('Unsupported component');
    expect(
      reported
        .flat()
        .some((i) => i.code === A2UI_ISSUE_CODES.DANGLING_REF && i.severity === 'error')
    ).toBe(true);
  });

  it('shows a skeleton while streaming before the surface has a root, then the fault chip', () => {
    // The model emits createSurface fast but the (large) updateComponents last —
    // the wait must be visible, not blank.
    const props = render({ payload: [surface()], streaming: true });

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText('Loading UI')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Invalid UI payload');

    flushSync(() => {
      props.streaming = false;
    });
    flushSync();

    // Settled without a root: the skeleton yields to the fault chip.
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.body.textContent).toContain('Invalid UI payload');
  });

  it('shows a skeleton while streaming an empty payload and nothing once settled', () => {
    // The fence just opened — no envelope has completed yet.
    const props = render({ payload: [], streaming: true });
    expect(screen.getByRole('status')).toBeTruthy();

    flushSync(() => {
      props.streaming = false;
    });
    flushSync();

    // An empty settled payload renders nothing (no skeleton, no fault).
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.body.textContent).not.toContain('Invalid UI payload');
  });
});

describe('A2UIView — hardening (review regressions)', () => {
  it('does not crash on duplicate ChoicePicker option values (dedupes + warns)', () => {
    const reported: A2uiValidationIssue[][] = [];
    // A duplicate option.value used to throw Svelte's `each_key_duplicate` at
    // mount, breaking the "untrusted payload never throws" contract.
    expect(() =>
      render({
        payload: [
          surface(),
          data({ c: [] }),
          comps([
            {
              id: 'root',
              component: 'ChoicePicker',
              value: { '@path': '/c' },
              options: [
                { label: 'A', value: 'x' },
                { label: 'B', value: 'x' }
              ]
            }
          ])
        ],
        onValidationError: (issues) => reported.push(issues)
      })
    ).not.toThrow();
    expect(document.querySelectorAll('input[type="radio"]').length).toBe(1);
    expect(reported.flat().some((i) => i.code === A2UI_ISSUE_CODES.DUPLICATE_OPTION)).toBe(true);
  });

  it('gives a labelled Column role="group" so aria-label is valid', () => {
    render({
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Column',
            '@accessibility': { label: 'Booking form' },
            children: ['t']
          },
          { id: 't', component: 'Text', text: 'Hi' }
        ])
      ]
    });
    const group = screen.getByRole('group', { name: 'Booking form' });
    expect(group.tagName).toBe('DIV');
  });

  it('discards a typed literal input value on a full rebuild (generation remount)', async () => {
    const user = userEvent.setup();
    const props = render({
      payload: [
        surface(),
        comps([{ id: 'root', component: 'TextField', label: 'Name', value: 'A' }])
      ]
    });
    const input = document.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('A');
    await user.clear(input);
    await user.type(input, 'hello');
    flushSync();
    expect((document.querySelector('input') as HTMLInputElement).value).toBe('hello');

    // Fresh (non-referential) payload with a new literal → full rebuild remounts
    // the node, the local fallback resets, and the new literal wins.
    flushSync(() => {
      props.payload = [
        surface(),
        comps([{ id: 'root', component: 'TextField', label: 'Name', value: 'B' }])
      ];
    });
    flushSync();
    expect((document.querySelector('input') as HTMLInputElement).value).toBe('B');
  });

  it('keeps nothing typed when a surface is deleted and created again', async () => {
    const user = userEvent.setup();
    const field = (value: string) =>
      comps([{ id: 'root', component: 'TextField', label: 'Name', value }]);
    const props = render({ payload: [surface(), field('A')] });
    await user.type(document.querySelector('input') as HTMLInputElement, 'bc');
    expect(document.querySelector('input')?.value).toBe('Abc');

    const before = props.payload as unknown[];
    flushSync(() => {
      props.payload = [
        ...before,
        { version: '1.0', deleteSurface: { surfaceId: 's' } },
        surface(),
        field('Z')
      ];
    });
    expect(document.querySelector('input')?.value).toBe('Z');
  });

  it('opens a policy-allowed openUrl action and no-ops a blocked one', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    render({
      payload: [
        surface(),
        comps([
          { id: 'root', component: 'Column', children: ['ok', 'bad'] },
          {
            id: 'ok',
            component: 'Button',
            child: 'okl',
            action: { functionCall: { '@call': 'openUrl', args: { url: 'https://ok.example/' } } }
          },
          { id: 'okl', component: 'Text', text: 'Open' },
          {
            id: 'bad',
            component: 'Button',
            child: 'badl',
            action: { functionCall: { '@call': 'openUrl', args: { url: 'javascript:alert(1)' } } }
          },
          { id: 'badl', component: 'Text', text: 'Evil' }
        ])
      ],
      urlPolicy: { allowedLinkProtocols: ['https:'] }
    });
    await user.click(screen.getByRole('button', { name: /Open/ }));
    await user.click(screen.getByRole('button', { name: /Evil/ }));
    flushSync();
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith('https://ok.example/', '_blank', 'noopener,noreferrer');
    openSpy.mockRestore();
  });

  it('disables a button for an unsupported functionCall and adds an sr-only note', () => {
    render({
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Button',
            child: 'l',
            action: { functionCall: { '@call': 'doThing' } }
          },
          { id: 'l', component: 'Text', text: 'Do' }
        ])
      ]
    });
    const button = screen.getByRole('button', { name: /Do/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(document.body.textContent).toContain('This action is not supported');
  });
});

describe('A2UIView — DateTimeInput', () => {
  const dtSurface = (props: Record<string, unknown>, model: Record<string, unknown>) => [
    surface(),
    data(model),
    comps([
      { id: 'root', component: 'Column', children: ['dt', 'echo'] },
      { id: 'dt', component: 'DateTimeInput', value: { '@path': '/when' }, ...props },
      { id: 'echo', component: 'Text', text: { '@path': '/when' } }
    ])
  ];

  it('renders a DatePicker in date mode and writes a picked day back as YYYY-MM-DD', async () => {
    const user = userEvent.setup();
    render({ payload: dtSurface({ label: 'Date', enableDate: true }, { when: '2026-08-12' }) });

    // Bound value round-trips into the echo Text node.
    expect(document.body.textContent).toContain('2026-08-12');
    expect(screen.queryAllByRole('spinbutton', { hidden: true })).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    flushSync();
    const day = document.querySelector<HTMLElement>('[data-date="2026-08-20"]');
    expect(day).toBeTruthy();
    await user.click(day as HTMLElement);
    flushSync();
    expect(document.body.textContent).toContain('2026-08-20');
  });

  it('renders date + time in datetime mode and combines both into one ISO string', async () => {
    const user = userEvent.setup();
    render({
      payload: dtSurface(
        { label: 'Due', enableDate: true, enableTime: true },
        { when: '2026-08-12T14:30' }
      )
    });

    // Both halves are on screen: calendar trigger + time segments.
    expect(screen.getByRole('button', { name: 'Open calendar' })).toBeTruthy();
    expect(screen.getAllByRole('spinbutton').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    flushSync();
    await user.click(document.querySelector('[data-date="2026-08-15"]') as HTMLElement);
    flushSync();
    // The picked date merges with the untouched time part.
    expect(document.body.textContent).toContain('2026-08-15T14:30');
  });

  it('renders a TimeInput in time mode and writes typed segments back as HH:MM', async () => {
    const user = userEvent.setup();
    render({ payload: dtSurface({ label: 'Time', enableTime: true }, { when: '' }) });

    const segments = screen.getAllByRole('spinbutton');
    expect(segments.length).toBeGreaterThan(0);
    (segments[0] as HTMLElement).focus();
    await user.keyboard('0930');
    flushSync();
    expect(document.body.textContent).toContain('09:30');
  });

  // The model has one "no time" value: a half-typed time writes "" and comes
  // back as an empty value, which must not wipe the digits typed so far.
  it('keeps a half-typed time through the model round trip', async () => {
    const user = userEvent.setup();
    render({ payload: dtSurface({ label: 'Time', enableTime: true }, { when: '' }) });
    const [hourSeg, minuteSeg] = screen.getAllByRole('spinbutton') as HTMLInputElement[];

    hourSeg.focus();
    await user.keyboard('1');
    flushSync();
    expect(hourSeg.value).toBe('1');
    await user.keyboard('0');
    flushSync();
    expect([hourSeg.value, minuteSeg.value]).toEqual(['10', '']);
    await user.keyboard('45');
    flushSync();
    expect(document.body.textContent).toContain('10:45');
  });

  it('keeps the other segments when one segment of a bound time is cleared', async () => {
    const user = userEvent.setup();
    render({ payload: dtSurface({ label: 'Time', enableTime: true }, { when: '09:30' }) });
    const [hourSeg, minuteSeg] = screen.getAllByRole('spinbutton') as HTMLInputElement[];

    minuteSeg.focus();
    await user.keyboard('{Backspace}');
    flushSync();
    // The model now holds "" — the echo is empty — and the hour survives it.
    expect(document.body.textContent).not.toContain('09:30');
    expect([hourSeg.value, minuteSeg.value]).toEqual(['09', '']);
    await user.keyboard('15');
    flushSync();
    expect(document.body.textContent).toContain('09:15');
  });

  it('strips a timezone suffix for display instead of shifting the time', () => {
    render({
      payload: dtSurface(
        { label: 'Due', enableDate: true, enableTime: true },
        { when: '2026-08-12T17:00:00Z' }
      )
    });
    // Timezone-naive by design: 17:00Z renders as 17 hours literal.
    const values = screen
      .getAllByRole('spinbutton')
      .map((el) => el.getAttribute('aria-valuenow') ?? el.textContent);
    expect(values.join(':')).toContain('17');
  });

  it('reports DATETIME_NO_MODE but still renders a date input when both flags are missing', () => {
    const reported: A2uiValidationIssue[][] = [];
    render({
      payload: dtSurface({ label: 'When' }, { when: '' }),
      onValidationError: (issues) => reported.push(issues)
    });
    expect(screen.getByRole('button', { name: 'Open calendar' })).toBeTruthy();
    expect(reported.flat().some((i) => i.code === A2UI_ISSUE_CODES.DATETIME_NO_MODE)).toBe(true);
  });

  it('routes accessibility.label to the date field name (no aria-label on a generic div)', () => {
    // DatePicker's rest props land on its role-less root div (AT-ignored); only
    // a reference it forwards reaches the field.
    render({
      payload: [
        surface(),
        data({ when: '' }),
        comps([
          {
            id: 'root',
            component: 'DateTimeInput',
            value: { '@path': '/when' },
            enableDate: true,
            '@accessibility': { label: 'Appointment date' }
          }
        ])
      ]
    });
    expect(screen.getByRole('textbox', { name: /Appointment date/ })).toBeTruthy();
    // The name must NOT sit as aria-label on a role-less div (aria-prohibited-attr).
    expect(document.querySelector('div[aria-label="Appointment date"]:not([role])')).toBeNull();
  });

  it('never throws on hostile DateTimeInput payloads', () => {
    const hostile = [
      { value: { nested: { deep: true } }, enableDate: true },
      { value: 12345, enableTime: true },
      { value: { '@path': '/when' }, enableDate: true, min: 'garbage', max: '9999-99-99' },
      {
        value: { '@path': '/when' },
        enableDate: true,
        enableTime: true,
        label: { '@path': '/missing' }
      }
    ];
    for (const props of hostile) {
      expect(() => {
        render({ payload: dtSurface(props, { when: 'not-a-date' }) });
        dispose?.();
        dispose = undefined;
      }).not.toThrow();
      document.body.replaceChildren();
    }
  });
});

describe('A2UIView — Tabs', () => {
  it('renders one tab per item with the first panel active', () => {
    const issues: A2uiValidationIssue[] = [];
    render({
      onValidationError: (next) => issues.push(...next),
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [
              { title: 'Details', child: 'p1' },
              { title: 'History', child: 'p2' }
            ]
          },
          { id: 'p1', component: 'Text', text: 'PANEL-ONE' },
          { id: 'p2', component: 'Text', text: 'PANEL-TWO' }
        ])
      ]
    });
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Details', 'History']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('tabpanel').textContent).toContain('PANEL-ONE');
  });

  it('switches the visible panel on click (selection is client-local)', async () => {
    const user = userEvent.setup();
    render({
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [
              { title: 'First', child: 'p1' },
              { title: 'Second', child: 'p2' }
            ]
          },
          { id: 'p1', component: 'Text', text: 'PANEL-ONE' },
          { id: 'p2', component: 'Text', text: 'PANEL-TWO' }
        ])
      ]
    });
    await user.click(screen.getByRole('tab', { name: 'Second' }));
    flushSync();
    const panel = screen.getByRole('tabpanel');
    expect(panel.textContent).toContain('PANEL-TWO');
    expect(panel.textContent).not.toContain('PANEL-ONE');
    expect(screen.getByRole('tab', { name: 'Second' }).getAttribute('aria-selected')).toBe('true');
  });

  it('resolves a { "@path" } binding in a tab title', () => {
    render({
      payload: [
        surface(),
        data({ who: 'Ada' }),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [{ title: { '@path': '/who' }, child: 'p1' }]
          },
          { id: 'p1', component: 'Text', text: 'body' }
        ])
      ]
    });
    expect(screen.getByRole('tab', { name: 'Ada' })).toBeTruthy();
  });

  it('keeps titles aligned with panels when an earlier item cycles', async () => {
    const user = userEvent.setup();
    render({
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [
              { title: 'Alpha', child: 'root' }, // cyclic → dropped from node.children
              { title: 'Beta', child: 'pb' },
              { title: 'Gamma', child: 'pc' }
            ]
          },
          { id: 'pb', component: 'Text', text: 'PANEL-BETA' },
          { id: 'pc', component: 'Text', text: 'PANEL-GAMMA' }
        ])
      ]
    });
    // All three titles render — only the cyclic item's panel is empty.
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    const beta = screen.getByRole('tab', { name: 'Beta' });
    await user.click(beta);
    flushSync();
    // Beta's panel must be PANEL-BETA, not shifted to PANEL-GAMMA by a positional zip.
    const panelId = beta.getAttribute('aria-controls');
    const panel = panelId ? document.getElementById(panelId) : null;
    expect(panel?.textContent).toContain('PANEL-BETA');
    expect(panel?.textContent).not.toContain('PANEL-GAMMA');
  });

  it('emits unique tab/panel ids when two items name the same child', () => {
    render({
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [
              { title: 'One', child: 'shared' },
              { title: 'Two', child: 'shared' }
            ]
          },
          { id: 'shared', component: 'Text', text: 'panel' }
        ])
      ]
    });
    const ids = screen.getAllByRole('tab').map((t) => t.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  // Two parents referencing ONE Tabs id is a diamond, not a cycle — the graph
  // check passes it with zero issues and the node is built twice. Render-node
  // keys are only unique among SIBLINGS (`a2ui-render.ts` builds them without
  // the parent key), so identity for DOM ids must come from the component
  // instance, never from the payload or the render key.
  it('emits unique ids when two parents share one Tabs child (diamond)', () => {
    const issues: A2uiValidationIssue[] = [];
    render({
      onValidationError: (next) => issues.push(...next),
      payload: [
        surface(),
        comps([
          { id: 'root', component: 'Row', children: ['c1', 'c2'] },
          { id: 'c1', component: 'Column', children: ['tb'] },
          { id: 'c2', component: 'Column', children: ['tb'] },
          {
            id: 'tb',
            component: 'Tabs',
            tabs: [
              { title: 'A', child: 'b1' },
              { title: 'B', child: 'b2' }
            ]
          },
          { id: 'b1', component: 'Text', text: 'BODY-A' },
          { id: 'b2', component: 'Text', text: 'BODY-B' }
        ])
      ]
    });
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(4);
    expect(new Set(tabs.map((t) => t.id)).size).toBe(4);

    const panelIds = Array.from(document.querySelectorAll('[role="tabpanel"]')).map((p) => p.id);
    expect(panelIds).toHaveLength(4);
    expect(new Set(panelIds).size).toBe(4);

    // Each tab must point at exactly ONE existing panel — with colliding ids the
    // second strip's aria-controls resolves to the first strip's panel.
    for (const tab of tabs) {
      const controls = tab.getAttribute('aria-controls') ?? '';
      expect(panelIds.filter((id) => id === controls)).toHaveLength(1);
    }
  });

  // An id that is no identifier is reported and still rendered, so a payload id
  // may carry whitespace. Whitespace in an `aria-controls` value makes it an
  // IDREF *list*, silently severing the tab↔panel relation for AT.
  it('emits whitespace-free ids when a payload id contains spaces', () => {
    const issues: A2uiValidationIssue[] = [];
    render({
      onValidationError: (next) => issues.push(...next),
      payload: [
        surface(),
        comps([
          { id: 'root', component: 'Column', children: ['my tab'] },
          { id: 'my tab', component: 'Tabs', tabs: [{ title: 'A', child: 'b1' }] },
          { id: 'b1', component: 'Text', text: 'BODY' }
        ])
      ]
    });
    expect(issues.filter((i) => i.severity === 'error').map((i) => i.code)).toEqual([
      A2UI_ISSUE_CODES.INVALID_ID
    ]);

    const tab = screen.getByRole('tab');
    expect(tab.id).not.toMatch(/\s/);
    const controls = tab.getAttribute('aria-controls') ?? '';
    expect(controls).not.toMatch(/\s/);
    expect(document.getElementById(controls)).not.toBeNull();
  });

  // A plain <div> is role=generic, which forbids aria-label (axe
  // aria-prohibited-attr) — same rule the Column/Row/Card branches follow.
  // Tab retargets aria-label onto its inner role="tablist" (#135), so the
  // name lands on the tablist itself — no role="group" wrapper needed.
  it('names the tablist itself from a labelled Tabs, with no bare aria-label div', () => {
    render({
      payload: [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            '@accessibility': { label: 'Booking steps' },
            tabs: [{ title: 'A', child: 'b1' }]
          },
          { id: 'b1', component: 'Text', text: 'BODY' }
        ])
      ]
    });
    expect(screen.getByRole('tablist', { name: 'Booking steps' })).toBeTruthy();
    expect(document.querySelector('div[aria-label="Booking steps"]:not([role])')).toBeNull();
  });

  it('warns (not errors) on an empty tabs array and renders no tablist', () => {
    const issues: A2uiValidationIssue[] = [];
    render({
      onValidationError: (next) => issues.push(...next),
      payload: [surface(), comps([{ id: 'root', component: 'Tabs', tabs: [] }])]
    });
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(issues.some((i) => i.code === A2UI_ISSUE_CODES.TABS_EMPTY)).toBe(true);
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    // An empty `role="tablist"` violates aria-required-children — render nothing.
    expect(document.querySelector('[role="tablist"]')).toBeNull();
  });

  it('rejects the whole prop when an item uses `label` instead of the spec `title`', () => {
    const issues: A2uiValidationIssue[] = [];
    render({
      onValidationError: (next) => issues.push(...next),
      payload: [
        surface(),
        comps([
          { id: 'root', component: 'Tabs', tabs: [{ label: 'Wrong', child: 'p1' }] },
          { id: 'p1', component: 'Text', text: 'body' }
        ])
      ]
    });
    expect(issues.some((i) => i.code === A2UI_ISSUE_CODES.TYPE_MISMATCH)).toBe(true);
    // `tabs` is required, so dropping it makes the component a visible fault.
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  // Every payload-driven keyed {#each} is an each_key_duplicate surface, and a
  // Tabs strip renders TWO of them (triggers + panels) plus two DOM id spaces.
  // Mount AND unmount must survive any shape the model can emit.
  describe('never throws on adversarial Tabs payloads', () => {
    const attacks: Record<string, unknown[]> = {
      'duplicate titles': [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [
              { title: 'Same', child: 'p1' },
              { title: 'Same', child: 'p2' }
            ]
          },
          { id: 'p1', component: 'Text', text: 'one' },
          { id: 'p2', component: 'Text', text: 'two' }
        ])
      ],
      'two items on the same child id': [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [
              { title: 'A', child: 'shared' },
              { title: 'B', child: 'shared' }
            ]
          },
          { id: 'shared', component: 'Text', text: 'panel' }
        ])
      ],
      'child references an ancestor (cycle)': [
        surface(),
        comps([{ id: 'root', component: 'Tabs', tabs: [{ title: 'Loop', child: 'root' }] }])
      ],
      'child references the Tabs itself via a wrapper': [
        surface(),
        comps([
          { id: 'root', component: 'Column', children: ['tabs'] },
          { id: 'tabs', component: 'Tabs', tabs: [{ title: 'Up', child: 'root' }] }
        ])
      ],
      'empty tabs array': [surface(), comps([{ id: 'root', component: 'Tabs', tabs: [] }])],
      'dangling child id': [
        surface(),
        comps([{ id: 'root', component: 'Tabs', tabs: [{ title: 'Ghost', child: 'nope' }] }])
      ],
      'malformed items (non-object, missing child, non-string title)': [
        surface(),
        comps([
          {
            id: 'root',
            component: 'Tabs',
            tabs: [null, 42, { title: 'ok' }, { child: 'p1' }, { title: { deep: {} }, child: 'p1' }]
          },
          { id: 'p1', component: 'Text', text: 'body' }
        ])
      ],
      'tabs is not an array': [
        surface(),
        comps([{ id: 'root', component: 'Tabs', tabs: { title: 'x', child: 'p1' } }])
      ],
      'title binds to a missing data path': [
        surface(),
        data({}),
        comps([
          { id: 'root', component: 'Tabs', tabs: [{ title: { '@path': '/gone' }, child: 'p1' }] },
          { id: 'p1', component: 'Text', text: 'body' }
        ])
      ],
      'nested Tabs inside a Tabs panel': [
        surface(),
        comps([
          { id: 'root', component: 'Tabs', tabs: [{ title: 'Outer', child: 'inner' }] },
          { id: 'inner', component: 'Tabs', tabs: [{ title: 'Inner', child: 'leaf' }] },
          { id: 'leaf', component: 'Text', text: 'deep' }
        ])
      ]
    };

    for (const [name, payload] of Object.entries(attacks)) {
      it(`survives: ${name}`, () => {
        expect(() => {
          render({ payload });
          flushSync();
          dispose?.();
          dispose = undefined;
        }).not.toThrow();
      });
    }
  });

  it('falls back to the first tab when an update shrinks the list under the selection', async () => {
    const user = userEvent.setup();
    const tabsOf = (titles: string[]) => ({
      id: 'root',
      component: 'Tabs',
      tabs: titles.map((title, i) => ({ title, child: `p${i}` }))
    });
    const props = render({
      payload: [
        surface(),
        comps([
          tabsOf(['A', 'B', 'C']),
          { id: 'p0', component: 'Text', text: 'PANEL-A' },
          { id: 'p1', component: 'Text', text: 'PANEL-B' },
          { id: 'p2', component: 'Text', text: 'PANEL-C' }
        ])
      ]
    });

    await user.click(screen.getByRole('tab', { name: 'C' }));
    flushSync();
    expect(screen.getByRole('tabpanel').textContent).toContain('PANEL-C');

    // A later updateComponents replaces `root` with a shorter list — the stored
    // selection now points at a tab that no longer exists. The strip must fall
    // back to the first tab, never leave the panel area blank.
    flushSync(() => {
      props.payload = [...(props.payload as unknown[]), comps([tabsOf(['A'])])];
    });
    flushSync();

    expect(screen.getAllByRole('tab')).toHaveLength(1);
    expect(screen.getByRole('tab', { name: 'A' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toContain('PANEL-A');

    // Clicking the tab that shows chooses it, so C does not take over once it is back.
    await user.click(screen.getByRole('tab', { name: 'A' }));
    flushSync(() => {
      props.payload = [...(props.payload as unknown[]), comps([tabsOf(['A', 'B', 'C'])])];
    });
    expect(screen.getByRole('tab', { name: 'A' }).getAttribute('aria-selected')).toBe('true');
  });
});

// #134, renderer half. The processor suite asserts these payloads become issues;
// the issue's actual claim was that "the entire view dies" — a DOM-level
// statement no node test can make. These mount the real view.
describe('A2UIView — inherited-member lookups never take the view down', () => {
  it('keeps the surviving nodes when a component names a prototype member', () => {
    render({
      payload: [
        surface(),
        comps([
          { id: 'root', component: 'Column', children: ['ok', 'evil'] },
          { id: 'ok', component: 'Text', text: 'SURVIVES' },
          { id: 'evil', component: 'toString' }
        ])
      ]
    });

    // The point of the issue: one bad node must not cost the whole surface.
    expect(document.body.textContent).toContain('SURVIVES');
  });

  it('falls back to the fallback glyph for an icon name bound through {path}', () => {
    // The one string on this path the validator never inspects: a `{path}`
    // binding resolves at RENDER time, so the icon map is indexed with whatever
    // the data model holds. `icons['toString']` used to resolve an inherited
    // function — truthy, so `|| fallbackIcon` was skipped and a non-component
    // was handed to Svelte.
    render({
      payload: [
        surface(),
        data({ glyph: 'toString' }),
        comps([
          { id: 'root', component: 'Column', children: ['i'] },
          { id: 'i', component: 'Icon', name: { '@path': '/glyph' } }
        ])
      ]
    });

    expect(document.body.querySelector('svg')).not.toBe(null);
  });

  it('survives every hostile fixture with a mounted view, not just a processor', () => {
    for (const [name, fixture] of Object.entries(attacks)) {
      if (!Array.isArray(fixture)) continue;
      expect(() => {
        render({ payload: fixture });
        dispose?.();
        dispose = undefined;
        document.body.replaceChildren();
      }, name).not.toThrow();
    }
  });
});

describe('A2UIView — A2UI 1.0', () => {
  const issuesOf = (reports: A2uiValidationIssue[][]) => reports.at(-1) ?? [];

  it('renders a surface one createSurface carries whole, bound to its own data model', () => {
    const reports: A2uiValidationIssue[][] = [];
    render({
      payload: [
        {
          version: V,
          createSurface: {
            surfaceId: 's',
            catalogId: A2UI_CATALOG_ID,
            dataModel: { name: 'Ada' },
            components: [{ id: 'root', component: 'Text', text: { '@path': '/name' } }]
          }
        }
      ],
      onValidationError: (issues) => reports.push(issues)
    });
    expect(document.body.textContent).toContain('Ada');
    expect(reports).toEqual([]);
  });

  it('reads a pre-1.0 { path } as a literal, so it binds nothing', () => {
    const reports: A2uiValidationIssue[][] = [];
    render({
      payload: [
        surface(),
        data({ name: 'Ada' }),
        comps([{ id: 'root', component: 'Text', text: { path: '/name' } }])
      ],
      onValidationError: (issues) => reports.push(issues)
    });
    expect(document.body.textContent).not.toContain('Ada');
    expect(issuesOf(reports).map((i) => i.code)).toContain(A2UI_ISSUE_CODES.TYPE_MISMATCH);
  });

  it('numbers template items with @index', () => {
    render({
      payload: [
        surface(),
        data({ rows: [{}, {}, {}] }),
        comps([
          { id: 'root', component: 'List', children: { componentId: 'row', path: '/rows' } },
          { id: 'row', component: 'Text', text: { '@call': '@index', args: { offset: 1 } } }
        ])
      ]
    });
    const items = [...document.querySelectorAll('li')].map((li) => li.textContent?.trim());
    expect(items).toEqual(['1', '2', '3']);
  });

  it('removes a key the agent writes null to, live', () => {
    const props = render({
      payload: [
        surface(),
        data({ note: 'Sold out' }),
        comps([{ id: 'root', component: 'Text', text: { '@path': '/note' } }])
      ]
    });
    expect(document.body.textContent).toContain('Sold out');
    flushSync(() => {
      props.payload = [
        ...(props.payload as unknown[]),
        { version: V, updateDataModel: { surfaceId: 's', path: '/note', value: null } }
      ];
    });
    flushSync();
    expect(document.body.textContent).not.toContain('Sold out');
  });

  describe('@accessibility', () => {
    const labelled = (accessibility: unknown, extra: Record<string, unknown> = {}) => [
      surface(),
      data({ name: 'Send it', gone: true, ...extra }),
      comps([
        {
          id: 'root',
          component: 'Button',
          child: 'label',
          action: { event: { name: 'go' } },
          '@accessibility': accessibility
        },
        { id: 'label', component: 'Text', text: 'Go' }
      ])
    ];

    it('names the component from a bound label, over its visible text', () => {
      render({ payload: labelled({ label: { '@path': '/name' } }) });
      expect(screen.getByRole('button', { name: 'Send it' })).toBeTruthy();
    });

    // The name is dom-accessibility-api's (through getByRole); its 0.5 line reads
    // `aria-describedby` but not `aria-description`, so the description is
    // computed here, in accname's order: an `aria-describedby` that points at an
    // element wins, and `aria-description` counts only without one.
    const descriptionOf = (element: Element) => {
      const referenced = (element.getAttribute('aria-describedby') ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .flatMap((id) => document.getElementById(id) ?? []);
      return referenced.length > 0
        ? referenced.map((node) => node.textContent ?? '').join(' ')
        : (element.getAttribute('aria-description') ?? '');
    };
    /** The text a sighted user can see: every text node outside a `hidden` element. */
    const visibleText = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const out: string[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.parentElement?.closest('[hidden]')) out.push(node.textContent ?? '');
      }
      return out.join(' ');
    };
    /** The hidden elements an `aria-labelledby` or `aria-describedby` points at. */
    const hiddenReferences = () => {
      const ids = [...document.querySelectorAll('[aria-labelledby], [aria-describedby]')].flatMap(
        (element) =>
          `${element.getAttribute('aria-labelledby') ?? ''} ${element.getAttribute('aria-describedby') ?? ''}`
            .split(/\s+/)
            .filter(Boolean)
      );
      return [...new Set(ids)].flatMap((id) => {
        const element = document.getElementById(id);
        return element?.hidden ? [element] : [];
      });
    };
    /**
     * The whitespace-only text nodes next to `element`, looking past the comment
     * anchors and empty text nodes Svelte leaves, which render nothing.
     */
    const blankTextBeside = (element: Element) =>
      (['previousSibling', 'nextSibling'] as const).flatMap((side) => {
        let sibling = element[side];
        while (
          sibling &&
          (sibling.nodeType === Node.COMMENT_NODE ||
            (sibling.nodeType === Node.TEXT_NODE && sibling.textContent === ''))
        ) {
          sibling = sibling[side];
        }
        return sibling?.nodeType === Node.TEXT_NODE && /^\s+$/.test(sibling.textContent ?? '')
          ? [sibling]
          : [];
      });
    const kid = { id: 'kid', component: 'Text', text: 'kid' };
    const go = { event: { name: 'go' } };
    const options = [
      { label: 'A', value: 'a' },
      { label: 'B', value: 'b' }
    ];
    // [case, component, the role that carries the name, its siblings]
    const named: Array<[string, Record<string, unknown>, string, unknown[]?]> = [
      ['Column', { component: 'Column', children: ['kid'] }, 'group', [kid]],
      ['List', { component: 'List', children: ['kid'] }, 'list', [kid]],
      ['Card', { component: 'Card', child: 'kid' }, 'group', [kid]],
      ['Tabs', { component: 'Tabs', tabs: [{ title: 'T1', child: 'kid' }] }, 'tablist', [kid]],
      ['Icon', { component: 'Icon', name: 'star' }, 'img'],
      [
        'Image',
        { component: 'Image', url: 'https://img.example/a.png', description: 'Alt' },
        'img'
      ],
      ['Button', { component: 'Button', child: 'kid', action: go }, 'button', [kid]],
      [
        'TextField',
        { component: 'TextField', label: 'Shown', value: { '@path': '/t' } },
        'textbox'
      ],
      ['CheckBox', { component: 'CheckBox', label: 'Shown', value: { '@path': '/c' } }, 'checkbox'],
      [
        'ChoicePicker, labelled',
        { component: 'ChoicePicker', label: 'Shown', options, value: { '@path': '/p' } },
        'radiogroup'
      ],
      [
        'ChoicePicker, unlabelled',
        { component: 'ChoicePicker', options, value: { '@path': '/p' } },
        'radiogroup'
      ],
      [
        'ChoicePicker multipleSelection',
        {
          component: 'ChoicePicker',
          label: 'Shown',
          options,
          value: { '@path': '/p' },
          variant: 'multipleSelection'
        },
        'group'
      ],
      [
        'Slider, labelled',
        { component: 'Slider', label: 'Shown', value: { '@path': '/n' }, max: 10 },
        'slider'
      ],
      ['Slider, unlabelled', { component: 'Slider', value: { '@path': '/n' }, max: 10 }, 'slider'],
      [
        'DateTimeInput date, labelled',
        { component: 'DateTimeInput', label: 'Shown', value: { '@path': '/d' }, enableDate: true },
        'textbox'
      ],
      [
        'DateTimeInput date, unlabelled',
        { component: 'DateTimeInput', value: { '@path': '/d' }, enableDate: true },
        'textbox'
      ],
      [
        'DateTimeInput date and time',
        {
          component: 'DateTimeInput',
          label: 'Shown',
          value: { '@path': '/d' },
          enableDate: true,
          enableTime: true
        },
        'group'
      ]
    ];

    it.each(named)(
      'names and describes the %s where focus lands, and never shows the label',
      (_case, component, role, siblings = []) => {
        render({
          urlPolicy: { allowedImagePrefixes: ['https://img.example/'] },
          payload: [
            surface(),
            comps([
              {
                id: 'root',
                ...component,
                '@accessibility': { label: 'Named', description: 'Described' }
              },
              ...siblings
            ])
          ]
        });
        const target = screen.getByRole(role, { name: 'Named' });
        expect(descriptionOf(target)).toBe('Described');
        expect(visibleText()).not.toContain('Named');
        if (component.label !== undefined) expect(visibleText()).toContain('Shown');
      }
    );

    // The label names the one group TimeInput draws around its segments; the
    // description reaches each segment, where TimeInput's own messages go.
    it.each([
      ['label and description', { label: 'Named', description: 'Described' }, 'Named'],
      ['description', { description: 'Described' }, 'Shown']
    ])(
      'names the group of a time field and describes its segments, given a %s',
      (_c, a11y, name) => {
        render({
          payload: [
            surface(),
            comps([
              {
                id: 'root',
                component: 'DateTimeInput',
                label: 'Shown',
                value: { '@path': '/d' },
                enableTime: true,
                '@accessibility': a11y
              }
            ])
          ]
        });
        const group = screen.getByRole('group');
        expect(screen.getByRole('group', { name })).toBe(group);
        const segments = screen.getAllByRole('spinbutton');
        expect(segments.length).toBeGreaterThan(1);
        for (const segment of segments) {
          expect(group.contains(segment)).toBe(true);
          expect(descriptionOf(segment)).toBe('Described');
        }
        expect(visibleText()).toContain('Shown');
        expect(visibleText()).not.toContain('Named');
      }
    );

    // An `aria-label` beside `alt=""` is a presentation-role conflict (axe).
    it.each([
      ['a label', { '@accessibility': { label: 'Named' } }, 'Named'],
      [
        'a label and a description',
        { description: 'Alt', '@accessibility': { label: 'Named' } },
        'Named'
      ],
      ['a description', { description: 'Alt' }, 'Alt'],
      ['neither', {}, '']
    ])('gives an Image with %s its name as alt text', (_c, props, alt) => {
      render({
        urlPolicy: { allowedImagePrefixes: ['https://img.example/'] },
        payload: [
          surface(),
          comps([{ id: 'root', component: 'Image', url: 'https://img.example/a.png', ...props }])
        ]
      });
      const image = document.querySelector('img') as HTMLImageElement;
      expect(image.getAttribute('alt')).toBe(alt);
      expect(image.hasAttribute('aria-label')).toBe(false);
    });

    // Inside a `white-space: pre-wrap` bubble, a whitespace text node beside the
    // hidden spans is an empty line in a block container such as a list item.
    it.each([
      ['Tabs', { component: 'Tabs', tabs: [{ title: 'T1', child: 'kid' }] }, [kid]],
      ['ChoicePicker', { component: 'ChoicePicker', options, value: { '@path': '/p' } }],
      ['Slider', { component: 'Slider', value: { '@path': '/n' }, max: 10 }],
      [
        'DateTimeInput date',
        { component: 'DateTimeInput', value: { '@path': '/d' }, enableDate: true }
      ],
      [
        'DateTimeInput time',
        { component: 'DateTimeInput', value: { '@path': '/d' }, enableTime: true }
      ]
    ] as Array<[string, Record<string, unknown>, unknown[]?]>)(
      'leaves no whitespace beside the hidden references of a %s',
      (_case, component, siblings = []) => {
        render({
          payload: [
            surface(),
            comps([
              { id: 'root', component: 'List', children: ['field'] },
              {
                id: 'field',
                ...component,
                '@accessibility': { label: 'Named', description: 'Described' }
              },
              ...siblings
            ])
          ]
        });
        const references = hiddenReferences();
        expect(references).toHaveLength(2);
        for (const reference of references) {
          expect(blankTextBeside(reference)).toEqual([]);
        }
      }
    );

    it('maps description and live to their ARIA attributes', () => {
      render({ payload: labelled({ description: 'Sends the form', live: 'polite' }) });
      const button = screen.getByRole('button');
      expect(button.getAttribute('aria-description')).toBe('Sends the form');
      expect(button.getAttribute('aria-live')).toBe('polite');
    });

    // jsdom implements no `inert`, so the attribute is what is measured here.
    it('hides the whole component, label and control, behind one inert wrapper', () => {
      render({
        payload: [
          surface(),
          comps([
            { id: 'root', component: 'Column', children: ['field', 'send'] },
            {
              id: 'field',
              component: 'TextField',
              label: 'Visible label',
              value: 'x',
              '@accessibility': { hidden: true }
            },
            { id: 'send', component: 'Button', child: 'label', action: { event: { name: 'go' } } },
            { id: 'label', component: 'Text', text: 'Go', '@accessibility': { hidden: true } }
          ])
        ]
      });
      const input = document.querySelector('input') as HTMLInputElement;
      const wrapper = input.closest('[aria-hidden="true"]') as HTMLElement;
      expect(wrapper.tagName).toBe('DIV');
      expect(wrapper.hasAttribute('inert')).toBe(true);
      expect(wrapper.style.display).toBe('contents');
      expect(wrapper.textContent).toContain('Visible label');
      expect(input.hasAttribute('aria-hidden')).toBe(false);
      // Inside a Button a div would be invalid HTML.
      const label = screen.getByRole('button', { hidden: true }).querySelector('[inert]');
      expect(label?.tagName).toBe('SPAN');
      expect(label?.textContent).toBe('Go');
    });

    it('keeps the wrapper and the control while a bound hidden changes', () => {
      const props = render({
        payload: [
          surface(),
          data({ gone: false }),
          comps([
            {
              id: 'root',
              component: 'TextField',
              label: 'Name',
              value: 'x',
              '@accessibility': { hidden: { '@path': '/gone' } }
            }
          ])
        ]
      });
      const input = document.querySelector('input') as HTMLInputElement;
      const wrapper = input.parentElement?.closest('[style="display: contents;"]') as HTMLElement;
      expect(wrapper.hasAttribute('inert')).toBe(false);
      expect(wrapper.hasAttribute('aria-hidden')).toBe(false);
      flushSync(() => {
        props.payload = [
          ...(props.payload as unknown[]),
          { version: V, updateDataModel: { surfaceId: 's', path: '/gone', value: 'true' } }
        ];
      });
      flushSync();
      expect(document.querySelector('input')).toBe(input);
      expect(wrapper.hasAttribute('inert')).toBe(true);
      expect(wrapper.getAttribute('aria-hidden')).toBe('true');
    });

    it('adds no wrapper to a component that declares no hidden', () => {
      render({ payload: labelled({ description: 'Sends the form' }) });
      expect(document.querySelector('[style*="contents"]')).toBeNull();
    });

    it('leaves a component alone where the keys are absent or resolve to nothing', () => {
      render({
        payload: labelled({ hidden: { '@path': '/unset' }, label: { '@path': '/unset' } })
      });
      const button = screen.getByRole('button', { name: 'Go' });
      for (const attribute of ['aria-label', 'aria-description', 'aria-live', 'aria-hidden']) {
        expect(button.hasAttribute(attribute), attribute).toBe(false);
      }
    });

    it('reaches a component without a role to name, such as a Text', () => {
      render({
        payload: [
          surface(),
          comps([
            {
              id: 'root',
              component: 'Text',
              text: 'Saved',
              variant: 'caption',
              '@accessibility': { live: 'assertive', description: 'Status' }
            }
          ])
        ]
      });
      const status = document.querySelector('[aria-live="assertive"]');
      expect(status?.textContent).toBe('Saved');
      expect(status?.getAttribute('aria-description')).toBe('Status');
    });

    it('keeps an unlabelled Icon decorative, and hides a labelled one on request', () => {
      const icon = (accessibility: unknown) =>
        render({
          payload: [
            surface(),
            comps([
              { id: 'root', component: 'Icon', name: 'star', '@accessibility': accessibility }
            ])
          ]
        });
      icon({ label: 'Favourite' });
      expect(screen.getByRole('img', { name: 'Favourite' }).hasAttribute('aria-hidden')).toBe(
        false
      );
      dispose?.();
      document.body.replaceChildren();
      icon({ label: 'Favourite', hidden: true });
      expect(
        document.querySelector('[aria-label="Favourite"]')?.closest('[inert][aria-hidden="true"]')
      ).not.toBeNull();
    });
  });

  describe('action.event.userMessage', () => {
    const click = async (userMessage: unknown) => {
      const user = userEvent.setup();
      const actions: A2uiActionEvent[] = [];
      render({
        payload: [
          surface(),
          data({ nights: 2, summary: 'Booked two nights' }),
          comps([
            {
              id: 'root',
              component: 'Button',
              child: 'label',
              action: {
                event: userMessage === undefined ? { name: 'book' } : { name: 'book', userMessage }
              }
            },
            { id: 'label', component: 'Text', text: 'Book' }
          ])
        ],
        onAction: (event) => actions.push(event)
      });
      await user.click(screen.getByRole('button', { name: 'Book' }));
      dispose?.();
      dispose = undefined;
      document.body.replaceChildren();
      return actions[0];
    };

    it('travels with the action, literal or resolved at click time', async () => {
      expect((await click('Booked')).userMessage).toBe('Booked');
      expect((await click({ '@path': '/summary' })).userMessage).toBe('Booked two nights');
    });

    it('is left out where the action has none or it resolves to no string', async () => {
      expect('userMessage' in (await click(undefined))).toBe(false);
      expect('userMessage' in (await click({ '@path': '/nights' }))).toBe(false);
      expect('userMessage' in (await click({ '@path': '/unset' }))).toBe(false);
    });
  });

  it('shows a TextField placeholder, literal or bound', () => {
    render({
      payload: [
        surface(),
        data({ hint: 'name@example.com' }),
        comps([
          { id: 'root', component: 'Column', children: ['a', 'b'] },
          {
            id: 'a',
            component: 'TextField',
            label: 'Name',
            value: { '@path': '/name' },
            placeholder: 'Ada Lovelace'
          },
          {
            id: 'b',
            component: 'TextField',
            label: 'Mail',
            value: { '@path': '/mail' },
            placeholder: { '@path': '/hint' },
            variant: 'longText'
          }
        ])
      ]
    });
    expect(screen.getByLabelText('Name').getAttribute('placeholder')).toBe('Ada Lovelace');
    expect(screen.getByLabelText('Mail').getAttribute('placeholder')).toBe('name@example.com');
  });

  it('snaps a Slider to the boundaries of its steps', async () => {
    const user = userEvent.setup();
    render({
      payload: [
        surface(),
        data({ level: 0 }),
        comps([
          { id: 'root', component: 'Column', children: ['level', 'out'] },
          { id: 'level', component: 'Slider', value: { '@path': '/level' }, max: 100, steps: 4 },
          { id: 'out', component: 'Text', text: { '@path': '/level' }, variant: 'caption' }
        ])
      ]
    });
    screen.getByRole('slider').focus();
    await user.keyboard('{ArrowRight}');
    flushSync();
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('25');
  });

  it('inlines a bound svgPath only once it passes the path grammar', () => {
    const icon = (path: string) => {
      render({
        payload: [
          surface(),
          data({ path }),
          comps([{ id: 'root', component: 'Icon', name: { svgPath: { '@path': '/path' } } }])
        ]
      });
      const d = document.querySelector('path')?.getAttribute('d');
      dispose?.();
      dispose = undefined;
      document.body.replaceChildren();
      return d;
    };
    expect(icon('M4 4L20 20')).toBe('M4 4L20 20');
    expect(icon('M4 4"/><script>alert(1)</script>')).not.toContain('script');
  });

  describe('mixed catalogs', () => {
    it('renders each component through the dispatcher of its own catalog', () => {
      const reports: A2uiValidationIssue[][] = [];
      render({
        catalogs: [urbiconA2uiCatalog],
        payload: [
          surface(),
          data({ pick: ['a'] }),
          comps([
            { id: 'root', component: 'Column', children: ['tag', 'choice', 'field'] },
            // Urbicon has the Badge, and Basic the ChoicePicker.
            { id: 'tag', component: 'Badge', text: 'New', '@catalogId': URBICON_A2UI_CATALOG_ID },
            {
              id: 'choice',
              component: 'ChoicePicker',
              value: { '@path': '/pick' },
              options: [
                { label: 'A', value: 'a' },
                { label: 'B', value: 'b' }
              ]
            },
            {
              id: 'field',
              component: 'Input',
              label: 'Mail',
              value: { '@path': '/mail' },
              error: 'Required',
              '@catalogId': URBICON_A2UI_CATALOG_ID
            }
          ])
        ],
        onValidationError: (issues) => reports.push(issues)
      });
      expect(reports).toEqual([]);
      expect(document.body.textContent).toContain('New');
      expect((screen.getByRole('radio', { name: 'A' }) as HTMLInputElement).checked).toBe(true);
      // `error` is an Urbicon Input prop the Basic TextField does not have.
      expect(document.body.textContent).toContain('Required');
      expect(document.body.textContent).not.toContain('Unsupported component');
    });

    it('switches back for the children of a foreign container', () => {
      render({
        catalogs: [urbiconA2uiCatalog],
        payload: [
          surface(),
          comps([
            {
              id: 'root',
              component: 'Section',
              title: 'Stay',
              child: 'when',
              '@catalogId': URBICON_A2UI_CATALOG_ID
            },
            // Basic's DateTimeInput, inside an Urbicon Section.
            {
              id: 'when',
              component: 'DateTimeInput',
              value: { '@path': '/when' },
              enableTime: true
            }
          ])
        ]
      });
      expect(document.querySelector('section')?.textContent).toContain('Stay');
      expect(document.body.textContent).not.toContain('Unsupported component');
      expect(document.querySelector('section input, section [role="spinbutton"]')).not.toBeNull();
    });

    it('draws a fault chip for a component whose catalog resolves to nothing', () => {
      const reports: A2uiValidationIssue[][] = [];
      render({
        payload: [
          { version: V, createSurface: { surfaceId: 's', catalogId: URBICON_A2UI_CATALOG_ID } },
          comps([
            { id: 'root', component: 'Column', children: ['a', 'b'] },
            { id: 'a', component: 'Text', text: 'unresolved' },
            { id: 'b', component: 'Text', text: 'resolved', '@catalogId': A2UI_CATALOG_ID }
          ])
        ],
        onValidationError: (issues) => reports.push(issues)
      });
      // The Urbicon catalog is not configured on this view, and nothing stands in for it.
      expect(issuesOf(reports).map((i) => i.code)).toEqual([A2UI_ISSUE_CODES.UNKNOWN_CATALOG]);
      expect(document.body.textContent).toContain('Unsupported component: Column');
      expect(document.body.textContent).not.toContain('unresolved');
    });
  });

  it('reports a callRendererFunction as refused, with the id of the call', () => {
    const reports: A2uiValidationIssue[][] = [];
    render({
      payload: [
        {
          version: V,
          callRendererFunction: {
            functionCallId: 'call_7',
            callFunction: { '@call': 'openUrl', catalogId: A2UI_CATALOG_ID, args: { url: 'x' } }
          }
        }
      ],
      onValidationError: (issues) => reports.push(issues)
    });
    expect(issuesOf(reports)).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: A2UI_ISSUE_CODES.INVALID_FUNCTION_CALL,
        functionCallId: 'call_7'
      })
    ]);
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  // The id is what a transport answers with, and nothing else of the issue
  // tells two such calls apart.
  it('reports again when a replaced payload refuses a call with another id', () => {
    const reports: A2uiValidationIssue[][] = [];
    const call = (functionCallId: string) => ({
      version: V,
      callRendererFunction: {
        functionCallId,
        callFunction: { '@call': 'openUrl', catalogId: A2UI_CATALOG_ID, args: { url: 'x' } }
      }
    });
    const props = render({
      payload: [call('call_1')],
      onValidationError: (issues) => reports.push(issues)
    });
    flushSync(() => {
      props.payload = [call('call_2')];
    });
    flushSync();
    expect(reports.map((issues) => issues.map((issue) => issue.functionCallId))).toEqual([
      ['call_1'],
      ['call_2']
    ]);
  });

  // Each node takes its own catalog's icon set, not the one of its parent:
  // `calendar` is an Urbicon name, which Basic draws as its fallback glyph.
  it.each([
    ['an Urbicon Icon inside a Basic Row', A2UI_CATALOG_ID, URBICON_A2UI_CATALOG_ID],
    ['a Basic Icon inside an Urbicon Row', URBICON_A2UI_CATALOG_ID, A2UI_CATALOG_ID]
  ])('draws %s from its own icon set', (_label, rowCatalog, iconCatalog) => {
    const draw = (catalogId: string, name: string) => {
      render({
        payload: [
          { version: V, createSurface: { surfaceId: 's', catalogId } },
          comps([{ id: 'root', component: 'Icon', name }])
        ],
        catalogs: [basicA2uiCatalog, urbiconA2uiCatalog]
      });
      const svg = document.querySelector('svg')?.innerHTML;
      dispose?.();
      document.body.replaceChildren();
      return svg;
    };
    const own = draw(iconCatalog, 'calendar');
    const mixed = (() => {
      render({
        payload: [
          { version: V, createSurface: { surfaceId: 's', catalogId: rowCatalog } },
          comps([
            { id: 'root', component: 'Row', children: ['icon'] },
            { id: 'icon', component: 'Icon', '@catalogId': iconCatalog, name: 'calendar' }
          ])
        ],
        catalogs: [basicA2uiCatalog, urbiconA2uiCatalog]
      });
      return document.querySelector('svg')?.innerHTML;
    })();
    expect(own).toBeTruthy();
    expect(mixed).toBe(own);
  });
});

// A user's edit takes the processor's write path, so a binding can no more nest
// the data model past its limit than a message can; and a gate whose binding a
// template scope takes past it stays closed.
describe('A2UIView — writes and gates at the data-model depth limit', () => {
  const segments = (count: number) => Array.from({ length: count }, () => 'a').join('/');
  const sendingForm = (field: Record<string, unknown>, dataModel: unknown): unknown[] => [
    {
      version: V,
      createSurface: {
        surfaceId: 's',
        catalogId: A2UI_CATALOG_ID,
        sendDataModel: true,
        dataModel
      }
    },
    comps([
      { id: 'root', component: 'Column', children: ['fields', 'go'] },
      field,
      { id: 'go', component: 'Button', child: 'go_label', action: { event: { name: 'submit' } } },
      { id: 'go_label', component: 'Text', text: 'Go' }
    ])
  ];
  const typeAndSend = async (label: string) => {
    const user = userEvent.setup();
    for (const input of screen.getAllByLabelText(label)) await user.type(input, 'x');
    await user.click(screen.getByRole('button', { name: /Go/ }));
    flushSync();
  };

  it.each([
    ['an absolute binding', 'Column', `/${segments(65)}`, { kept: true }],
    // The template scope `/items/0` adds two segments to the item's 63.
    ['a relative binding in a template item', 'List', segments(63), { items: [{}] }]
  ])(
    'writes nothing through %s that would nest the model too deep',
    async (_label, container, path, dataModel) => {
      const actions: A2uiActionEvent[] = [];
      const children = container === 'List' ? { componentId: 'field', path: '/items' } : ['field'];
      render({
        payload: [
          ...sendingForm(
            { id: 'field', component: 'TextField', label: 'Name', value: { '@path': path } },
            dataModel
          ),
          comps([{ id: 'fields', component: container, children }])
        ],
        onAction: (actionEvent) => actions.push(actionEvent)
      });
      await typeAndSend('Name');
      expect(actions[0].dataModel).toEqual(dataModel);
    }
  );

  it('takes typing into any item of a list the model does not hold yet, in any order', async () => {
    const actions: A2uiActionEvent[] = [];
    const guest = (index: number) => ({
      id: `guest_${index}`,
      component: 'TextField',
      label: `Guest ${index + 1}`,
      value: { '@path': `/guests/${index}/name` }
    });
    render({
      payload: [
        ...sendingForm(guest(0), {}),
        comps([guest(1), { id: 'fields', component: 'Column', children: ['guest_0', 'guest_1'] }])
      ],
      onAction: (actionEvent) => actions.push(actionEvent)
    });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Guest 2'), 'Bo');
    await user.type(screen.getByLabelText('Guest 1'), 'Al');
    await user.click(screen.getByRole('button', { name: /Go/ }));
    flushSync();
    expect(actions[0].dataModel).toEqual({ guests: [{ name: 'Al' }, { name: 'Bo' }] });
  });

  it('keeps what the agent wrote when a binding runs through it', async () => {
    const actions: A2uiActionEvent[] = [];
    const dataModel = { user: { name: 'Alice' } };
    render({
      payload: [
        ...sendingForm(
          {
            id: 'field',
            component: 'TextField',
            label: 'First',
            value: { '@path': '/user/name/first' }
          },
          dataModel
        ),
        comps([{ id: 'fields', component: 'Column', children: ['field'] }])
      ],
      onAction: (actionEvent) => actions.push(actionEvent)
    });
    await typeAndSend('First');
    expect(actions[0].dataModel).toEqual(dataModel);
  });

  it.each([
    ['bound directly', (binding: unknown) => binding],
    [
      'as an "or" operand',
      (binding: unknown) => ({ '@call': 'or', args: { values: [false, binding] } })
    ]
  ])(
    'holds a gate %s at its failsafe in a template item that refuses its binding',
    (_label, gate) => {
      const disabledFor = (count: number) => {
        render({
          catalogs: [urbiconA2uiCatalog],
          payload: [
            {
              version: V,
              createSurface: {
                surfaceId: 's',
                catalogId: URBICON_A2UI_CATALOG_ID,
                dataModel: { items: [{}] }
              }
            },
            comps([
              { id: 'root', component: 'Column', children: { componentId: 'row', path: '/items' } },
              {
                id: 'row',
                component: 'Button',
                child: 'row_label',
                action: { event: { name: 'go' } },
                disabled: gate({ '@path': segments(count) })
              },
              { id: 'row_label', component: 'Text', text: 'Go' }
            ])
          ]
        });
        const disabled = (screen.getByRole('button', { name: /Go/ }) as HTMLButtonElement).disabled;
        dispose?.();
        dispose = undefined;
        document.body.replaceChildren();
        return disabled;
      };
      // `/items/0` plus 62 segments is 64, an unset path the gate reads as false.
      expect(disabledFor(62)).toBe(false);
      expect(disabledFor(63)).toBe(true);
    }
  );
});

// A field writes only where the data model can take its write: while the model
// refuses its binding, the field is locked and reports why, and the message that
// fixes the model unlocks it again.
describe('A2UIView — a field the data model cannot take', () => {
  const at = (path: string, value: unknown): Envelope => ({
    version: V,
    updateDataModel: { surfaceId: 's', path, value }
  });
  const fieldForm = (field: Record<string, unknown>, dataModel: unknown): unknown[] => [
    {
      version: V,
      createSurface: { surfaceId: 's', catalogId: A2UI_CATALOG_ID, sendDataModel: true, dataModel }
    },
    comps([{ id: 'root', component: 'Column', children: [field.id] }, field])
  ];
  const locked = (element: Element) =>
    (element as HTMLInputElement).disabled === true ||
    element.getAttribute('aria-disabled') === 'true';
  const controls = (role: string) => screen.getAllByRole(role);
  const pointerErrors = (issues: readonly A2uiValidationIssue[] | undefined) =>
    (issues ?? []).filter((issue) => issue.code === A2UI_ISSUE_CODES.POINTER_ERROR);

  const options = [
    { label: 'One', value: 'one' },
    { label: 'Two', value: 'two' }
  ];
  it.each([
    [
      'a TextField whose pointer runs through a string',
      { component: 'TextField', label: 'First', value: { '@path': '/user/name/first' } },
      { user: { name: 'Alice' } },
      [],
      'textbox',
      at('/user/name', { first: '' })
    ],
    [
      'a TextField on a root a message replaced with a number',
      { component: 'TextField', label: 'Name', value: { '@path': '/name' } },
      { name: 'Alice' },
      [at('/', 7)],
      'textbox',
      at('/', { name: 'Alice' })
    ],
    [
      'a CheckBox',
      { component: 'CheckBox', label: 'News', value: { '@path': '/prefs/news' } },
      { prefs: 'x' },
      [],
      'checkbox',
      at('/prefs', {})
    ],
    [
      'a ChoicePicker',
      {
        component: 'ChoicePicker',
        variant: 'multipleSelection',
        label: 'Picks',
        options,
        value: { '@path': '/picks/sel' }
      },
      { picks: 'a' },
      [],
      'checkbox',
      at('/picks', {})
    ],
    [
      'a Slider',
      { component: 'Slider', label: 'Volume', max: 10, value: { '@path': '/vol/level' } },
      { vol: 3 },
      [],
      'slider',
      at('/vol', {})
    ],
    [
      'a time DateTimeInput',
      {
        component: 'DateTimeInput',
        label: 'Start',
        enableTime: true,
        value: { '@path': '/slot/start' }
      },
      { slot: 'x' },
      [],
      'spinbutton',
      at('/slot', {})
    ]
  ])(
    'locks %s while the model refuses its binding, and unlocks it once a message fixes the model',
    (_label, spec, dataModel, messages, role, fix) => {
      const reported: A2uiValidationIssue[][] = [];
      const payload = [...fieldForm({ id: 'field', ...spec }, dataModel), ...messages];
      const props = render({ payload, onValidationError: (issues) => reported.push(issues) });

      expect(controls(role).every(locked)).toBe(true);
      const errors = pointerErrors(reported.at(-1));
      expect(errors.map((issue) => [issue.severity, issue.surfaceId])).toEqual([['error', 's']]);
      expect(errors[0].message).toContain(`"${(spec.value as { '@path': string })['@path']}"`);
      // The server builds the same list from the same payload.
      expect(reported.at(-1)).toEqual(validateA2uiPayload(payload));

      flushSync(() => {
        props.payload = [...payload, fix];
      });
      expect(controls(role).some(locked)).toBe(false);
      expect(pointerErrors(reported.at(-1))).toEqual([]);
    }
  );

  it('locks only the template items whose scoped pointer the model refuses', () => {
    const reported: A2uiValidationIssue[][] = [];
    const payload = [
      {
        version: V,
        createSurface: {
          surfaceId: 's',
          catalogId: A2UI_CATALOG_ID,
          dataModel: { items: [{ name: 'a' }, 'b'] }
        }
      },
      comps([
        { id: 'root', component: 'List', children: { componentId: 'row', path: '/items' } },
        { id: 'row', component: 'TextField', label: 'Item', value: { '@path': 'name' } }
      ])
    ];
    const props = render({ payload, onValidationError: (issues) => reported.push(issues) });

    expect(controls('textbox').map(locked)).toEqual([false, true]);
    const errors = pointerErrors(reported.at(-1));
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('"/items/1/name"');
    expect(reported.at(-1)).toEqual(validateA2uiPayload(payload));

    flushSync(() => {
      props.payload = [...payload, at('/items/1', { name: 'b' })];
    });
    expect(controls('textbox').map(locked)).toEqual([false, false]);
    expect(pointerErrors(reported.at(-1))).toEqual([]);
  });

  it('counts the list slots a user edit pads against the surface, as a message’s', async () => {
    const reported: A2uiValidationIssue[][] = [];
    const field = (label: string, path: string) => ({
      id: label,
      component: 'TextField',
      label,
      value: { '@path': path }
    });
    render({
      payload: [
        { version: V, createSurface: { surfaceId: 's', catalogId: A2UI_CATALOG_ID } },
        at('/a/9996', 1),
        comps([
          { id: 'root', component: 'Column', children: ['A', 'B'] },
          field('A', '/x/2/v'),
          field('B', '/y/3/v')
        ])
      ],
      onValidationError: (issues) => reported.push(issues)
    });
    expect([locked(screen.getByLabelText('A')), locked(screen.getByLabelText('B'))]).toEqual([
      false,
      false
    ]);
    await userEvent.setup().type(screen.getByLabelText('A'), 'x');
    flushSync();
    expect(locked(screen.getByLabelText('B'))).toBe(true);
    expect(pointerErrors(reported.at(-1)).map((issue) => issue.message.slice(0, 29))).toEqual([
      '"B" is bound to "/y/3/v", whi'
    ]);
  });

  it('leaves a field enabled and silent whose write creates what its pointer passes through', () => {
    const reported: A2uiValidationIssue[][] = [];
    const payload = fieldForm(
      { id: 'field', component: 'TextField', label: 'Guest', value: { '@path': '/guests/1/name' } },
      {}
    );
    render({ payload, onValidationError: (issues) => reported.push(issues) });
    expect(locked(screen.getByRole('textbox'))).toBe(false);
    expect(reported.flat()).toEqual([]);
    expect(validateA2uiPayload(payload)).toEqual([]);
  });

  it.each([[''], ['/'], ['//']])('locks a field bound to "%s", the whole data model', (path) => {
    const reported: A2uiValidationIssue[][] = [];
    const payload = fieldForm(
      { id: 'field', component: 'TextField', label: 'Name', value: { '@path': path } },
      { name: 'Alice' }
    );
    render({ payload, onValidationError: (issues) => reported.push(issues) });
    expect(locked(screen.getByRole('textbox'))).toBe(true);
    expect(pointerErrors(reported.at(-1)).map((issue) => issue.message)).toEqual([
      `"field" is bound to "${path}", which takes no user's edit: the pointer addresses the whole data model, which only a message replaces; the field is locked until it is bound to another`
    ]);
    expect(reported.at(-1)).toEqual(validateA2uiPayload(payload));
  });

  it('locks a template item’s field bound to "/", while one bound to "" writes its item', async () => {
    const user = userEvent.setup();
    const actions: A2uiActionEvent[] = [];
    const reported: A2uiValidationIssue[][] = [];
    const dataModel = { name: 'Alice', notes: ['a', 'b'] };
    const payload = [
      {
        version: V,
        createSurface: {
          surfaceId: 's',
          catalogId: A2UI_CATALOG_ID,
          sendDataModel: true,
          dataModel
        }
      },
      comps([
        { id: 'root', component: 'Column', children: ['name', 'notes', 'go'] },
        { id: 'name', component: 'TextField', label: 'Name', value: { '@path': '/name' } },
        { id: 'notes', component: 'List', children: { componentId: 'row', path: '/notes' } },
        { id: 'row', component: 'Column', children: ['item', 'whole'] },
        { id: 'item', component: 'TextField', label: 'Item', value: { '@path': '' } },
        { id: 'whole', component: 'TextField', label: 'Whole', value: { '@path': '/' } },
        { id: 'go', component: 'Button', child: 'go_label', action: { event: { name: 'go' } } },
        { id: 'go_label', component: 'Text', text: 'Go' }
      ])
    ];
    render({
      payload,
      onAction: (event) => actions.push(event),
      onValidationError: (issues) => reported.push(issues)
    });
    const whole = screen.getAllByLabelText('Whole') as HTMLInputElement[];
    expect(whole.map(locked)).toEqual([true, true]);
    expect(screen.getAllByLabelText('Item').map(locked)).toEqual([false, false]);
    expect(pointerErrors(reported.at(-1))).toHaveLength(1);
    expect(reported.at(-1)).toEqual(validateA2uiPayload(payload));

    // An input event the lock cannot stop still writes nothing.
    whole[1].value = 'q';
    whole[1].dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    await user.click(screen.getByRole('button', { name: /Go/ }));
    expect(actions.at(-1)?.dataModel).toEqual(dataModel);

    await user.type(screen.getAllByLabelText('Item')[1], 'x');
    await user.click(screen.getByRole('button', { name: /Go/ }));
    expect(actions.at(-1)?.dataModel).toEqual({ name: 'Alice', notes: ['a', 'bx'] });
  });

  it.each([
    ['a 65-segment pointer', `/${Array.from({ length: 65 }, () => 'a').join('/')}`],
    ['an invalid escape', '/a~2'],
    ['a prototype segment', '/__proto__/x']
  ])('locks a field whose binding is %s, reported once where it was validated', (_label, path) => {
    const reported: A2uiValidationIssue[][] = [];
    const payload = fieldForm(
      { id: 'field', component: 'TextField', label: 'Name', value: { '@path': path } },
      {}
    );
    render({ payload, onValidationError: (issues) => reported.push(issues) });
    expect(locked(screen.getByRole('textbox'))).toBe(true);
    expect(reported.at(-1)?.map((issue) => [issue.severity, issue.path])).toEqual([
      ['error', '/messages/1/updateComponents/components/1/value']
    ]);
  });

  it('locks a ChoicePicker whose list a 64-segment pointer cannot take, and not a TextField', () => {
    const reported: A2uiValidationIssue[][] = [];
    const deep = {
      '@path': `/${Array.from({ length: A2UI_MAX_DATA_DEPTH }, () => 'a').join('/')}`
    };
    const payload = [
      {
        version: V,
        createSurface: { surfaceId: 's', catalogId: A2UI_CATALOG_ID }
      },
      comps([
        { id: 'root', component: 'Column', children: ['picks', 'text'] },
        {
          id: 'picks',
          component: 'ChoicePicker',
          variant: 'multipleSelection',
          options,
          value: deep
        },
        { id: 'text', component: 'TextField', label: 'Text', value: deep }
      ])
    ];
    render({ payload, onValidationError: (issues) => reported.push(issues) });
    expect(controls('checkbox').every(locked)).toBe(true);
    expect(locked(screen.getByRole('textbox'))).toBe(false);
    expect(reported.at(-1)?.map((issue) => [issue.code, issue.message.slice(0, 22)])).toEqual([
      [A2UI_ISSUE_CODES.MAX_DEPTH, '"picks" is bound to "/']
    ]);
    expect(reported.at(-1)).toEqual(validateA2uiPayload(payload));
  });
});

// An action event is the consumer's to keep: it is the state at the click.
describe('A2UIView — the action event is a copy taken at the click', () => {
  const payload = (): unknown[] => [
    {
      version: V,
      createSurface: {
        surfaceId: 's',
        catalogId: A2UI_CATALOG_ID,
        sendDataModel: true,
        dataModel: { user: { name: '' } }
      }
    },
    comps([
      { id: 'root', component: 'Column', children: ['field', 'go'] },
      { id: 'field', component: 'TextField', label: 'Name', value: { '@path': '/user/name' } },
      {
        id: 'go',
        component: 'Button',
        child: 'go_label',
        action: { event: { name: 'submit', context: { user: { '@path': '/user' } } } }
      },
      { id: 'go_label', component: 'Text', text: 'Go' }
    ])
  ];

  it('is not changed by typing after the click', async () => {
    const user = userEvent.setup();
    const actions: A2uiActionEvent[] = [];
    render({ payload: payload(), onAction: (event) => actions.push(event) });
    await user.type(screen.getByLabelText('Name'), 'Al');
    await user.click(screen.getByRole('button', { name: /Go/ }));
    await user.type(screen.getByLabelText('Name'), 'x');
    flushSync();
    expect(actions[0].dataModel).toEqual({ user: { name: 'Al' } });
    expect(actions[0].context).toEqual({ user: { name: 'Al' } });
  });

  it('does not reach the surface when the consumer edits it', async () => {
    const user = userEvent.setup();
    const actions: A2uiActionEvent[] = [];
    render({
      payload: payload(),
      onAction: (event) => {
        actions.push(structuredClone(event));
        (event.dataModel as { user: { name: string } }).user.name = 'edited';
        (event.context.user as { name: string }).name = 'edited';
      }
    });
    await user.type(screen.getByLabelText('Name'), 'Al');
    const go = screen.getByRole('button', { name: /Go/ });
    await user.click(go);
    await user.click(go);
    flushSync();
    expect(actions[1].dataModel).toEqual({ user: { name: 'Al' } });
    expect(actions[1].context).toEqual({ user: { name: 'Al' } });
  });
});
