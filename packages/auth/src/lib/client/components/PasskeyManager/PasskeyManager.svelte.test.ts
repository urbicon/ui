// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { type ComponentProps, tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { MAX_DISPLAY_NAME_LENGTH } from '../../../display-name.js';
import { fetcherReturning, jsonResponse, mounter, settle } from '../__fixtures__/fetcher.js';
import LocaleHarness from '../__fixtures__/LocaleHarness.svelte';
import { errorRegion, statusRegion } from '../__fixtures__/live-regions.js';
import ProviderHarness from '../__fixtures__/ProviderHarness.svelte';
import type { PasskeyManagerProps } from './index.js';
import PasskeyManager from './PasskeyManager.svelte';

// Mounts the real component and drives it through its injected `fetcher`; see
// the sibling InvitationManager suite for why this needs both jsdom knobs.
//
// jsdom ships no `navigator.credentials`, so the register path runs against a
// stub of it: what the panel asks the browser and the server, and what it does
// with the answers. The cryptography is the server suites' subject.

const passkey = (over: Record<string, unknown> = {}) => ({
  credentialId: 'c1',
  name: 'MacBook',
  createdAt: '2026-01-01T00:00:00.000Z',
  lastUsedAt: null,
  aaguid: '00000000-0000-0000-0000-000000000000',
  ...over
});

const mountInBody = mounter();
const render = (props: Partial<PasskeyManagerProps> = {}) =>
  mountInBody(PasskeyManager, props as PasskeyManagerProps);

describe('PasskeyManager (component)', () => {
  it('loads the list on mount and renders one row per passkey', async () => {
    render({ fetcher: fetcherReturning(jsonResponse(200, { passkeys: [passkey()] })) });
    await settle();

    expect(screen.getByText('MacBook')).toBeTruthy();
    expect(screen.queryByText('No passkeys registered.')).toBeNull();
  });

  it('renders the error, not the empty state, when the load fails', async () => {
    render({ fetcher: fetcherReturning(jsonResponse(401, { code: 'unauthorized' })) });
    await settle();

    // "No passkeys registered." next to a 401 would invite the user to add a
    // key they may already have.
    expect(screen.queryByText('No passkeys registered.')).toBeNull();
    expect(errorRegion().textContent?.trim()).not.toBe('');
  });

  it('never leaves the list region blank and silent after a failed load', async () => {
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { create: vi.fn(async () => null) }
    });
    let releaseOptions: ((res: Response) => void) | undefined;
    const fetcher = vi
      .fn()
      .mockImplementationOnce(async () => jsonResponse(401, { code: 'unauthorized' }))
      .mockImplementationOnce(() => new Promise<Response>((r) => (releaseOptions = r)));
    render({ fetcher: fetcher as unknown as typeof globalThis.fetch });
    await settle();

    expect(errorRegion().textContent?.trim()).not.toBe('');
    expect(screen.queryByText('No passkeys registered.')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await userEvent.type(screen.getByLabelText('Current password'), 'secret{Enter}');
    await tick();

    // The window this covers is the long one: the platform prompt can stand open
    // for seconds. Clearing the *action* error must not silence the load failure
    // that still owns the region.
    expect(screen.queryByRole('alert')).toBeTruthy();
    expect(screen.queryByText('No passkeys registered.')).toBeNull();

    releaseOptions?.(jsonResponse(500, {}));
    await settle();
  });

  it('keeps a later error from blanking the list region', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { passkeys: [passkey()] }),
        jsonResponse(500, { code: 'server_error' })
      )
    });
    await settle();

    await userEvent.click(screen.getByRole('button', { name: /Delete — MacBook/ }));
    await settle();

    // A failed delete is not a failed load: the rows on screen are still valid.
    expect(screen.getByText('MacBook')).toBeTruthy();
    expect(errorRegion().textContent?.trim()).not.toBe('');
  });

  it('drops the passkey once the server confirms the delete', async () => {
    render({
      fetcher: fetcherReturning(jsonResponse(200, { passkeys: [passkey()] }), jsonResponse(200, {}))
    });
    await settle();

    await userEvent.click(screen.getByRole('button', { name: /Delete — MacBook/ }));
    await settle();

    expect(screen.queryByText('MacBook')).toBeNull();
    expect(screen.getByText('No passkeys registered.')).toBeTruthy();
  });

  it.each([
    ['null', null],
    ['an array', []]
  ])(
    'reports a refusal whose JSON body is %s as the generic error, not as a network failure',
    async (_, body) => {
      render({
        fetcher: fetcherReturning(
          jsonResponse(200, { passkeys: [passkey()] }),
          jsonResponse(500, body)
        )
      });
      await settle();

      await userEvent.click(screen.getByRole('button', { name: /Delete — MacBook/ }));
      await settle();

      // The server answered; a body that is valid JSON but not an object must
      // not be reported as "check your connection".
      expect(errorRegion().textContent).toContain('An error occurred');
    }
  );

  it('resolves provider defaults, then the preset, then the instance slotClasses', async () => {
    mountInBody(ProviderHarness, {
      component: PasskeyManager,
      componentProps: {
        preset: 'branded',
        slotClasses: { empty: 'qa-instance' },
        fetcher: fetcherReturning(jsonResponse(200, { passkeys: [] }))
      },
      defaults: { PasskeyManager: { slotClasses: { empty: 'qa-defaults' } } },
      presets: { PasskeyManager: { branded: { slotClasses: { empty: 'qa-preset' } } } }
    } as ComponentProps<typeof ProviderHarness>);
    await settle();

    // All three sources contribute. The markers deliberately match no Tailwind
    // utility: `resolveSlotClasses` drops an earlier class when a later one
    // occupies the same bucket, and a `from-*` triple (the first attempt) is one
    // bucket — the gradient colour stop — so only the last would have survived.
    const empty = screen.getByText('No passkeys registered.').className;
    expect(empty).toContain('qa-defaults');
    expect(empty).toContain('qa-preset');
    expect(empty).toContain('qa-instance');
    expect(empty.indexOf('qa-defaults')).toBeLessThan(empty.indexOf('qa-preset'));
    expect(empty.indexOf('qa-preset')).toBeLessThan(empty.indexOf('qa-instance'));
  });

  it('renders standalone, with no provider mounted', async () => {
    render({
      fetcher: fetcherReturning(jsonResponse(200, { passkeys: [] })),
      slotClasses: { empty: 'instance-empty' }
    });
    await settle();

    // `getBlocksConfig()` is optional context: without a provider the cascade
    // must degrade to the instance classes rather than throw.
    expect(screen.getByText('No passkeys registered.').className).toContain('instance-empty');
  });
});

describe('PasskeyManager — confirming before a passkey is added', () => {
  const buffer = (text: string) => new TextEncoder().encode(text).buffer;
  const cancelled = () => {
    throw new DOMException('cancelled', 'NotAllowedError');
  };

  /** The browser's side: both prompts answered, unless a test says otherwise. */
  function browser(over: { create?: () => unknown; get?: () => unknown } = {}) {
    const credentials = {
      create: vi.fn<(options: { publicKey: PublicKeyCredentialCreationOptions }) => unknown>(
        async () =>
          over.create?.() ?? {
            id: 'new',
            rawId: buffer('new'),
            type: 'public-key',
            response: { clientDataJSON: buffer('{}'), attestationObject: buffer('attestation') }
          }
      ),
      get: vi.fn<(options: { publicKey: PublicKeyCredentialRequestOptions }) => unknown>(
        async () =>
          over.get?.() ?? {
            id: 'c1',
            rawId: buffer('c1'),
            type: 'public-key',
            response: {
              clientDataJSON: buffer('{}'),
              authenticatorData: buffer('data'),
              signature: buffer('signature'),
              userHandle: null
            }
          }
      )
    };
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: credentials });
    return credentials;
  }

  const OPTIONS = { challenge: 'Y3JlYXRl', user: { id: 'dXNlcg' }, timeout: 300_000 };

  /** The server's side. `sent` holds the ceremony requests, in order. */
  function server({
    list = [passkey()],
    options = () => jsonResponse(200, { options: OPTIONS }),
    verify = () => jsonResponse(201, { passkey: passkey({ credentialId: 'new' }) })
  }: {
    list?: unknown[];
    options?: () => Response | Promise<Response>;
    verify?: () => Response | Promise<Response>;
  } = {}) {
    const sent: { step: string; body: Record<string, unknown> }[] = [];
    const lists = vi.fn();
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const step = String(input).split('/').pop() ?? '';
      if (step === 'list') {
        lists();
        return jsonResponse(200, { passkeys: list });
      }
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sent.push({ step, body });
      if (step === 'registration-verify') return verify();
      if (body.confirmWith === 'passkey') {
        return jsonResponse(200, {
          confirmOptions: { challenge: 'c2lnbg', allowCredentials: [{ id: 'YzE' }] }
        });
      }
      return options();
    }) as typeof globalThis.fetch;
    return { fetcher, sent, lists };
  }

  const button = (name: string) => screen.queryByRole('button', { name });
  const passwordField = () => screen.queryByLabelText<HTMLInputElement>('Current password');

  async function openForm(props: Partial<PasskeyManagerProps>) {
    render(props);
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await settle();
  }
  async function submitPassword(password = 'secret') {
    await userEvent.type(screen.getByLabelText('Current password'), `${password}{Enter}`);
    await settle();
  }

  it('asks for the current password, then adds the passkey and says so', async () => {
    const { create } = browser();
    const { fetcher, sent, lists } = server();
    await openForm({ fetcher });

    expect(sent).toEqual([]);
    expect(screen.getByRole('form', { name: 'Confirm to add a passkey' })).toBeTruthy();
    expect(document.activeElement).toBe(passwordField());
    expect(passwordField()?.type).toBe('password');
    expect(passwordField()?.autocomplete).toBe('current-password');
    expect(button('Add passkey')).toBeNull();

    await submitPassword();

    expect(sent).toEqual([
      { step: 'registration-options', body: { currentPassword: 'secret' } },
      {
        step: 'registration-verify',
        body: {
          credential: {
            id: 'new',
            rawId: 'bmV3',
            type: 'public-key',
            response: {
              clientDataJSON: 'e30',
              attestationObject: 'YXR0ZXN0YXRpb24',
              transports: []
            }
          }
        }
      }
    ]);
    expect(create.mock.calls[0]?.[0].publicKey.challenge).toEqual(buffer('create'));
    expect(screen.queryByRole('form')).toBeNull();
    expect(statusRegion().textContent).toContain('Passkey added.');
    expect(document.activeElement).toBe(button('Add passkey'));
    expect(lists, 'the list is read again').toHaveBeenCalledTimes(2);
  });

  it('keeps the form and the password when the server refuses the password', async () => {
    const { create } = browser();
    const { fetcher } = server({
      options: () => jsonResponse(403, { code: 'current_password_incorrect' })
    });
    await openForm({ fetcher });
    await submitPassword();

    expect(errorRegion().textContent?.trim()).not.toBe('');
    expect(passwordField()?.value).toBe('secret');
    expect(document.activeElement).toBe(passwordField());
    expect(create).not.toHaveBeenCalled();
  });

  it('opens a cancelled prompt again without a second confirmation', async () => {
    const answers = [cancelled, () => undefined];
    const { create } = browser({ create: () => answers.shift()?.() });
    const { fetcher, sent } = server();
    await openForm({ fetcher });
    await submitPassword();

    expect(errorRegion().textContent).toContain('The passkey prompt was cancelled.');
    expect(passwordField()).toBeNull();
    expect(document.activeElement).toBe(button('Try again'));

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();

    expect(sent.map(({ step }) => step)).toEqual(['registration-options', 'registration-verify']);
    expect(create).toHaveBeenCalledTimes(2);
    expect(errorRegion().textContent?.trim()).toBe('');
    expect(statusRegion().textContent).toContain('Passkey added.');
  });

  it('says so when the device already holds a passkey of the account, and starts over', async () => {
    browser({
      create: () => {
        throw new DOMException('excluded', 'InvalidStateError');
      }
    });
    const { fetcher, sent } = server();
    await openForm({ fetcher });
    await submitPassword();

    expect(errorRegion().textContent).toContain('already has a passkey for your account');
    expect(screen.queryByRole('form')).toBeNull();
    expect(document.activeElement).toBe(button('Add passkey'));

    // Nothing was kept of the first attempt: another device takes a new confirmation.
    await userEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await settle();
    expect(errorRegion().textContent?.trim()).toBe('');
    expect(passwordField()?.value).toBe('');
    expect(sent).toHaveLength(1);
  });

  it('asks for a confirmation again once the options have run out', async () => {
    const { create } = browser({ create: cancelled });
    const { fetcher, sent } = server();
    const now = vi.spyOn(Date, 'now');
    try {
      await openForm({ fetcher });
      now.mockReturnValue(1_000_000);
      await submitPassword();

      now.mockReturnValue(1_000_000 + OPTIONS.timeout - 1);
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await settle();
      expect(create).toHaveBeenCalledTimes(2);
      expect(create.mock.calls[1]?.[0].publicKey.timeout, 'what is left of it').toBe(1);

      now.mockReturnValue(1_000_000 + OPTIONS.timeout);
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await settle();
    } finally {
      now.mockRestore();
    }

    expect(create).toHaveBeenCalledTimes(2);
    expect(sent).toHaveLength(1);
    expect(errorRegion().textContent).toContain('Confirm with your current password');
    expect(document.activeElement).toBe(passwordField());
    expect(passwordField()?.value).toBe('');
  });

  it.each([
    ['refuses it', () => jsonResponse(400, { code: 'passkey_registration_verification_failed' })],
    ['cannot be reached', () => Promise.reject(new TypeError('network'))]
  ])('asks for a confirmation again when the server %s', async (_label, verify) => {
    browser();
    const { fetcher } = server({ verify });
    await openForm({ fetcher });
    await submitPassword();

    expect(errorRegion().textContent?.trim()).not.toBe('');
    expect(document.activeElement).toBe(passwordField());
    expect(passwordField()?.value).toBe('');
    expect(button('Continue')?.hasAttribute('disabled')).toBe(true);
  });

  it('confirms with an existing passkey instead', async () => {
    const { get, create } = browser();
    const { fetcher, sent } = server();
    await openForm({ fetcher });
    await userEvent.click(screen.getByRole('button', { name: 'Use an existing passkey' }));
    await settle();

    expect(get.mock.calls[0]?.[0].publicKey).toMatchObject({
      challenge: buffer('sign'),
      allowCredentials: [{ id: buffer('c1') }]
    });
    expect(sent.map(({ step }) => step)).toEqual([
      'registration-options',
      'registration-options',
      'registration-verify'
    ]);
    expect(sent[1]?.body).toEqual({
      credential: {
        id: 'c1',
        rawId: 'YzE',
        type: 'public-key',
        response: { clientDataJSON: 'e30', authenticatorData: 'ZGF0YQ', signature: 'c2lnbmF0dXJl' }
      }
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(statusRegion().textContent).toContain('Passkey added.');
  });

  it('offers no passkey confirmation while the account has none', async () => {
    browser();
    await openForm({ fetcher: server({ list: [] }).fetcher });
    expect(button('Use an existing passkey')).toBeNull();
    expect(passwordField()).toBeTruthy();
  });

  it('keeps both ways open when the prompt for the existing passkey is cancelled', async () => {
    const { create } = browser({ get: cancelled });
    await openForm({ fetcher: server().fetcher });
    await userEvent.click(screen.getByRole('button', { name: 'Use an existing passkey' }));
    await settle();

    expect(errorRegion().textContent).toContain('The passkey prompt was cancelled.');
    expect(passwordField()).toBeTruthy();
    expect(button('Use an existing passkey')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['Cancel', () => userEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')]
  ])('%s closes the form, forgets the password and returns focus', async (_label, leave) => {
    browser();
    const { fetcher, sent } = server();
    await openForm({ fetcher });
    await userEvent.type(screen.getByLabelText('Current password'), 'secret');
    await leave();
    await settle();

    expect(screen.queryByRole('form')).toBeNull();
    expect(document.activeElement).toBe(button('Add passkey'));
    await userEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await settle();
    expect(passwordField()?.value).toBe('');
    expect(sent).toEqual([]);
  });

  it('forgets what was issued when the form is closed', async () => {
    browser({ create: cancelled });
    const { fetcher } = server();
    await openForm({ fetcher });
    await submitPassword();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await settle();
    expect(passwordField()).toBeTruthy();
  });

  it('keeps Escape and its submit from its surroundings', async () => {
    const leaked = vi.fn();
    document.addEventListener('keydown', leaked);
    document.addEventListener('submit', leaked);
    try {
      browser({ create: cancelled });
      await openForm({ fetcher: server().fetcher });
      await userEvent.click(passwordField() as HTMLElement);
      await userEvent.paste('secret');
      await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
      await settle();
      screen.getByRole('button', { name: 'Cancel' }).focus();
      await userEvent.keyboard('{Escape}');
      await settle();
      expect(screen.queryByRole('form')).toBeNull();
      expect(leaked).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', leaked);
      document.removeEventListener('submit', leaked);
    }
  });

  it('takes one attempt at a time, and no leaving in the middle of it', async () => {
    browser();
    let answer!: (res: Response) => void;
    const { fetcher, sent } = server({
      options: () => new Promise<Response>((resolve) => (answer = resolve))
    });
    await openForm({ fetcher });
    await submitPassword();
    // The field stays focusable while the request runs; disabling it would drop focus.
    expect(document.activeElement).toBe(passwordField());
    expect(passwordField()?.readOnly).toBe(true);

    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Use an existing passkey' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(sent).toHaveLength(1);
    expect(screen.queryByRole('form')).toBeTruthy();

    answer(jsonResponse(500, {}));
    await settle();
    expect(passwordField()?.readOnly).toBe(false);
  });

  it('leaves focus where a user moved it meanwhile', async () => {
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    browser({
      create: () => {
        outside.focus();
        return undefined;
      }
    });
    await openForm({ fetcher: server().fetcher });
    await submitPassword();
    expect(statusRegion().textContent).toContain('Passkey added.');
    expect(document.activeElement).toBe(outside);
  });

  it('asks for no password where the browser has no WebAuthn', async () => {
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: undefined });
    await openForm({ fetcher: server().fetcher });
    expect(screen.queryByRole('form')).toBeNull();
    expect(errorRegion().textContent).toContain('Adding the passkey failed.');
  });

  it('puts the heading one rank below the title, and the slot classes on form and field', async () => {
    browser();
    await openForm({
      fetcher: server().fetcher,
      headingLevel: 3,
      slotClasses: { confirmForm: 'qa-form', confirmField: 'qa-field' }
    });
    expect(screen.getByRole('heading', { level: 4 }).textContent?.trim()).toBe(
      'Confirm to add a passkey'
    );
    expect(screen.getByRole('form').className).toContain('qa-form');
    expect(document.querySelector('.qa-field')?.contains(passwordField())).toBe(true);
  });
});

describe('PasskeyManager — inline rename', () => {
  const openRename = async () => {
    await userEvent.click(screen.getByRole('button', { name: /Rename — MacBook/ }));
    await settle();
  };

  const field = () => screen.getByRole('textbox', { name: 'Passkey name' }) as HTMLInputElement;

  it('opens the field on the row, seeded with the stored name and focused', async () => {
    render({ fetcher: fetcherReturning(jsonResponse(200, { passkeys: [passkey()] })) });
    await settle();
    await openRename();

    expect(field().value).toBe('MacBook');
    // Focus has to land in the field: the control that opened it is gone, so
    // without this the keyboard user is dropped at the top of the document.
    expect(document.activeElement).toBe(field());
    // The whole name is selected, so typing replaces rather than appends.
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, 'MacBook'.length]);
  });

  it.each([
    ['Escape', async () => await userEvent.keyboard('{Escape}')],
    [
      'the Cancel button',
      async () => await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    ]
  ])('restores the stored name and returns focus to the trigger on %s', async (_label, dismiss) => {
    const fetcher = fetcherReturning(jsonResponse(200, { passkeys: [passkey()] }));
    render({ fetcher });
    await settle();
    await openRename();
    await userEvent.clear(field());
    await userEvent.type(field(), 'Discarded');

    await dismiss();
    await settle();

    expect(screen.getByText('MacBook')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Passkey name' })).toBeNull();
    // Focus must come back to where it was, not to <body>.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Rename — MacBook/ }));
    // A dismissed form sends nothing: only the initial list load happened.
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('PATCHes the row and renders the name the server stored, not the draft', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { passkeys: [passkey()] }))
      .mockResolvedValueOnce(
        // The server trims; the panel must show what came back.
        jsonResponse(200, { passkey: passkey({ name: 'Work laptop' }) })
      );
    render({ fetcher: fetcher as unknown as typeof globalThis.fetch });
    await settle();
    await openRename();
    await userEvent.clear(field());
    await userEvent.type(field(), '  Work laptop  ');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();

    const [url, init] = fetcher.mock.calls[1];
    expect(url).toBe('/api/auth/passkey/c1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ name: '  Work laptop  ' });

    expect(screen.getByText('Work laptop')).toBeTruthy();
    expect(screen.queryByText('  Work laptop  ')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Passkey name' })).toBeNull();
  });

  it('announces the rename and puts focus back on the trigger', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { passkeys: [passkey()] }),
        jsonResponse(200, { passkey: passkey({ name: 'Work laptop' }) })
      )
    });
    await settle();
    await openRename();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();

    // The row's text changes silently for a screen reader; the panel's polite
    // region is what reports it — a completed rename is not an alert.
    expect(statusRegion().textContent).toContain('Passkey renamed.');
    expect(errorRegion().textContent?.trim()).toBe('');
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Rename — Work laptop/ })
    );
  });

  it('keeps the form open with the draft when the server refuses', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { passkeys: [passkey()] }),
        jsonResponse(400, { code: 'validation_error', error: 'Name is required.' })
      )
    });
    await settle();
    await openRename();
    await userEvent.clear(field());
    await userEvent.type(field(), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();

    expect(errorRegion().textContent).toContain('Name is required.');
    // Still editing: the user has to be able to correct the name in place.
    expect(field().value).toBe('x');
    // And the row keeps the name the server still holds.
    expect(screen.queryByText('x', { selector: 'span' })).toBeNull();
  });

  it('reports a rename whose request never reached a server', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { passkeys: [passkey()] }),
        new TypeError('Failed to fetch')
      )
    });
    await settle();
    await openRename();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();

    expect(errorRegion().textContent).toContain('Network error');
  });

  it('re-reads the list when a 2xx carries no row', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { passkeys: [passkey()] }))
      .mockResolvedValueOnce(jsonResponse(200, {}))
      .mockResolvedValueOnce(jsonResponse(200, { passkeys: [passkey({ name: 'From the list' })] }));
    render({ fetcher: fetcher as unknown as typeof globalThis.fetch });
    await settle();
    await openRename();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();

    // A success that does not say what was stored must not be answered with
    // the draft — the list is the authority.
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(screen.getByText('From the list')).toBeTruthy();
  });

  it('clears a stale success line when the next action starts', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { passkeys: [passkey()] }),
        jsonResponse(200, { passkey: passkey({ name: 'Renamed' }) })
      )
    });
    await settle();
    await openRename();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();
    expect(statusRegion().textContent).toContain('Passkey renamed.');

    await userEvent.click(screen.getByRole('button', { name: /Rename — Renamed/ }));
    await settle();
    // "Passkey renamed." next to a form that has not been submitted yet would
    // report a write that has not happened.
    expect(statusRegion().textContent?.trim()).toBe('');
  });

  it('resolves the rename slots through the provider cascade', async () => {
    mountInBody(ProviderHarness, {
      component: PasskeyManager,
      componentProps: {
        slotClasses: { renameForm: 'qa-form', renameField: 'qa-field' },
        fetcher: fetcherReturning(jsonResponse(200, { passkeys: [passkey()] }))
      },
      defaults: { PasskeyManager: { slotClasses: { renameForm: 'qa-defaults' } } }
    } as ComponentProps<typeof ProviderHarness>);
    await settle();
    await openRename();

    const form = document.querySelector('form') as HTMLFormElement;
    expect(form.className).toContain('qa-defaults');
    expect(form.className).toContain('qa-form');
    expect(document.querySelector('.qa-field')).toBeTruthy();
  });

  it('drops the default classes under unstyled while keeping the slot overrides', async () => {
    render({
      unstyled: true,
      slotClasses: { renameForm: 'only-mine' },
      fetcher: fetcherReturning(jsonResponse(200, { passkeys: [passkey()] }))
    });
    await settle();
    await openRename();

    const form = document.querySelector('form') as HTMLFormElement;
    expect(form.className).toBe('only-mine');
  });
});

describe('PasskeyManager — the rename form does not leak events to its surroundings', () => {
  const openRename = async () => {
    await userEvent.click(screen.getByRole('button', { name: /Rename — MacBook/ }));
    await settle();
  };

  // The panel is documented as mountable inside a Dialog, which closes on
  // Escape. The listener used to sit on the field, so one Tab put focus on Save
  // and from there Escape passed straight through: the dialog closed with the
  // rename form still open inside it.
  it('cancels on Escape pressed from the Save button, without the key escaping the form', async () => {
    const onDocumentKeydown = vi.fn();
    document.addEventListener('keydown', onDocumentKeydown);
    try {
      render({ fetcher: fetcherReturning(jsonResponse(200, { passkeys: [passkey()] })) });
      await settle();
      await openRename();

      screen.getByRole('button', { name: 'Save' }).focus();
      await userEvent.keyboard('{Escape}');
      await settle();

      expect(screen.queryByRole('textbox', { name: 'Passkey name' })).toBeNull();
      expect(screen.getByText('MacBook')).toBeTruthy();
      // Nothing above the form sees the key — a surrounding dialog stays open.
      expect(onDocumentKeydown).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', onDocumentKeydown);
    }
  });

  // A consumer's settings page may wrap the panel in a form of its own. Without
  // stopPropagation the rename fires that form's submit handler on every save.
  it('does not let its submit reach a form wrapped around the panel', async () => {
    const onDocumentSubmit = vi.fn();
    document.addEventListener('submit', onDocumentSubmit);
    try {
      render({
        fetcher: fetcherReturning(
          jsonResponse(200, { passkeys: [passkey()] }),
          jsonResponse(200, { passkey: passkey({ name: 'Renamed' }) })
        )
      });
      await settle();
      await openRename();
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      await settle();

      expect(screen.getByText('Renamed')).toBeTruthy();
      expect(onDocumentSubmit).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('submit', onDocumentSubmit);
    }
  });

  // Removes the only client-reachable refusal — and with it the one place a
  // German page rendered the server's English "Name is required." verbatim,
  // because `errorMessageFromCode` prefers the server prose for
  // `validation_error`.
  it('offers no Save while the draft is blank', async () => {
    const fetcher = fetcherReturning(jsonResponse(200, { passkeys: [passkey()] }));
    render({ fetcher });
    await settle();
    await openRename();

    const field = screen.getByRole('textbox', { name: 'Passkey name' }) as HTMLInputElement;
    await userEvent.clear(field);
    await settle();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save.hasAttribute('disabled')).toBe(true);

    await userEvent.click(save);
    await settle();
    // Only the initial list load — nothing was sent.
    expect(fetcher).toHaveBeenCalledTimes(1);

    await userEvent.type(field, 'Named again');
    await settle();
    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(false);
  });

  it('opens no second form while a write is in flight', async () => {
    // The settled response closes whichever form is open and restores focus,
    // so a form opened during the flight would be torn out mid-keystroke.
    let release!: (r: Response) => void;
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          passkeys: [passkey(), passkey({ credentialId: 'c2', name: 'iPhone' })]
        })
      )
      .mockReturnValueOnce(new Promise<Response>((r) => (release = r)));
    render({ fetcher: fetcher as unknown as typeof globalThis.fetch });
    await settle();
    await openRename();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await userEvent.click(screen.getByRole('button', { name: /Rename — iPhone/ }));
    await settle();
    expect(
      (screen.queryByRole('textbox', { name: 'Passkey name' }) as HTMLInputElement | null)?.value,
      'a second row opened its form while the first row was still writing'
    ).toBe('MacBook');

    release(jsonResponse(200, { passkey: passkey({ name: 'MacBook' }) }));
    await settle();
  });

  it('leaves focus where a user moved it while the write ran', async () => {
    // A settled request is not a reason to move someone who clicked away.
    const outside = document.createElement('button');
    outside.textContent = 'Elsewhere';
    document.body.appendChild(outside);
    try {
      let release!: (r: Response) => void;
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { passkeys: [passkey()] }))
        .mockReturnValueOnce(new Promise<Response>((r) => (release = r)));
      render({ fetcher: fetcher as unknown as typeof globalThis.fetch });
      await settle();
      await openRename();
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));

      outside.focus();
      release(jsonResponse(200, { passkey: passkey({ name: 'Work laptop' }) }));
      await settle();

      expect(document.activeElement, 'the panel pulled focus back from elsewhere').toBe(outside);
    } finally {
      outside.remove();
    }
  });

  it('bounds the field at the same number the server refuses past', async () => {
    render({ fetcher: fetcherReturning(jsonResponse(200, { passkeys: [passkey()] })) });
    await settle();
    await openRename();

    const field = screen.getByRole('textbox', { name: 'Passkey name' }) as HTMLInputElement;
    // Read off the shared constant, not a literal: the point is that the field
    // and `validateDisplayName` cannot be given different numbers.
    expect(field.getAttribute('maxlength')).toBe(String(MAX_DISPLAY_NAME_LENGTH));
  });
});

describe('PasskeyManager — dates', () => {
  it.each([
    ['en', ['Mar 15, 2026', 'Apr 2, 2026']],
    ['de', ['15.03.2026', '02.04.2026']]
  ] as const)('are written the way the provider locale %s does', async (locale, days) => {
    const item = passkey({
      createdAt: new Date(2026, 2, 15, 12).toISOString(),
      lastUsedAt: new Date(2026, 3, 2, 12).toISOString()
    });
    mountInBody(LocaleHarness, {
      component: PasskeyManager as never,
      componentProps: { fetcher: fetcherReturning(jsonResponse(200, { passkeys: [item] })) },
      locale
    });
    await settle();
    for (const day of days) expect(document.body.textContent).toContain(day);
  });
});
