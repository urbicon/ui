// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../../types.js';
import { fetcherReturning, jsonResponse, mounter, settle } from '../__fixtures__/fetcher.js';
import { errorMessage, errorRegion } from '../__fixtures__/live-regions.js';
import type { TwoFactorManagerProps } from './index.js';
import TwoFactorManager from './TwoFactorManager.svelte';

// The panel renders its error inline rather than through the shared shell, so
// the `error` slot is the only handle a consumer has on it.

const user = {
  id: 'u1',
  email: 'a@example.com',
  name: 'Ada',
  role: 'USER',
  emailVerified: true,
  totpEnabled: false
} as AuthUser;

const mountInBody = mounter();
const render = (props: Partial<TwoFactorManagerProps> = {}) =>
  mountInBody(TwoFactorManager, { user, ...props } as TwoFactorManagerProps);

const enableButton = () => screen.getByRole('button', { name: 'Enable two-factor authentication' });
const passwordField = () => screen.getByLabelText<HTMLInputElement>('Current password');
const codeField = () => screen.getByLabelText<HTMLInputElement>('Enter the 6-digit code');
const confirmButton = () => screen.getByRole('button', { name: 'Confirm and enable' });

const setupAnswer = () =>
  jsonResponse(200, { secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/x?secret=J' });

/** Open the setup step and answer what it posts from `responses`. */
async function openSetup(...responses: Response[]) {
  const fetcher = fetcherReturning(setupAnswer(), ...responses);
  render({ fetcher });
  await userEvent.click(enableButton());
  await settle();
  return fetcher;
}

describe('TwoFactorManager — when `user` changes', () => {
  const nextUser = { ...user, id: 'u2', totpEnabled: true } as AuthUser;

  /** Open the setup step on a mounted panel whose `user` the test then replaces. */
  async function openSetupFor(fetcher: typeof globalThis.fetch) {
    const props = $state<TwoFactorManagerProps>({ user, fetcher });
    mountInBody(TwoFactorManager, props);
    await userEvent.click(enableButton());
    await settle();
    await userEvent.type(passwordField(), 'hunter2');
    await userEvent.type(codeField(), '123456');
    return props;
  }

  it('starts over for another account', async () => {
    const props = await openSetupFor(
      fetcherReturning(setupAnswer(), jsonResponse(403, { code: 'current_password_incorrect' }))
    );
    await userEvent.click(confirmButton());
    await settle();

    props.user = nextUser;
    await settle();

    expect(screen.queryByText('JBSWY3DPEHPK3PXP')).toBeNull();
    expect(errorRegion().textContent?.trim()).toBe('');
    expect(screen.getByText('Two-factor authentication is on.')).toBeTruthy();
    expect(passwordField().value).toBe('');
  });

  it('keeps the backup codes when the same account is loaded again', async () => {
    const pending = Promise.withResolvers<Response>();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(setupAnswer())
      .mockReturnValueOnce(pending.promise);
    const props = await openSetupFor(fetcher);
    await userEvent.click(confirmButton());

    // The answer comes in while there is no user to show it to.
    props.user = null;
    await settle();
    pending.resolve(jsonResponse(200, { backupCodes: ['aaaa-1111'] }));
    await settle();
    expect(screen.queryByText('aaaa-1111')).toBeNull();

    props.user = { ...user, totpEnabled: true };
    await settle();
    expect(screen.getByText('aaaa-1111')).toBeTruthy();
  });

  it.each([
    { answer: 'an answer', settleWith: () => jsonResponse(200, { backupCodes: ['aaaa-1111'] }) },
    { answer: 'a network failure', settleWith: () => Promise.reject(new TypeError('offline')) }
  ])('drops $answer that was meant for the previous account', async ({ settleWith }) => {
    const pending = Promise.withResolvers<Response>();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(setupAnswer())
      .mockReturnValueOnce(pending.promise);
    const props = await openSetupFor(fetcher);
    await userEvent.click(confirmButton());

    props.user = { ...nextUser, totpEnabled: false };
    await settle();
    pending.resolve(settleWith());
    await settle();

    expect(screen.queryByText('aaaa-1111')).toBeNull();
    expect(errorRegion().textContent?.trim()).toBe('');
    expect(enableButton().hasAttribute('disabled')).toBe(false);
  });
});

describe('TwoFactorManager', () => {
  it('renders a failed setup through the `error` slot', async () => {
    render({
      slotClasses: { error: 'qa-error' },
      fetcher: fetcherReturning(jsonResponse(500, { code: 'server_error' }))
    });

    await userEvent.click(enableButton());
    await settle();

    expect(errorMessage().className).toContain('qa-error');
  });

  it('refuses a 200 that carries no TOTP material instead of opening a dead setup view', async () => {
    render({ fetcher: fetcherReturning(jsonResponse(200, {})) });

    await userEvent.click(enableButton());
    await settle();

    // An empty QR payload and an empty key would be a setup screen nothing can
    // be confirmed from.
    expect(screen.queryByText(/^Setup key/)).toBeNull();
    expect(errorRegion().textContent?.trim()).not.toBe('');
  });

  it('walks setup → code → backup codes → enabled, reporting onEnabled once', async () => {
    const onEnabled = vi.fn();
    const fetcher = fetcherReturning(
      setupAnswer(),
      jsonResponse(200, { backupCodes: ['aaaa-1111', 'bbbb-2222'] })
    );
    render({ fetcher, onEnabled });

    await userEvent.click(enableButton());
    await settle();

    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeTruthy();
    // Nothing to confirm yet, and either field alone is not enough.
    expect(confirmButton().hasAttribute('disabled')).toBe(true);
    await userEvent.type(codeField(), '123456');
    expect(confirmButton().hasAttribute('disabled')).toBe(true);
    await userEvent.type(passwordField(), 'hunter2');
    expect(confirmButton().hasAttribute('disabled')).toBe(false);

    await userEvent.click(confirmButton());
    await settle();

    const [, init] = vi.mocked(fetcher).mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      code: '123456',
      currentPassword: 'hunter2'
    });
    expect(screen.getByText('aaaa-1111')).toBeTruthy();
    expect(screen.getByText('bbbb-2222')).toBeTruthy();
    expect(onEnabled).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: "I've saved my codes" }));

    // Back on the idle view, the panel now reports 2FA as on — without a
    // round-trip, so the state has to have been flipped locally.
    expect(screen.queryByText('aaaa-1111')).toBeNull();
    expect(screen.getByText('Two-factor authentication is on.')).toBeTruthy();
    // The password that switched it on is not waiting in the form that turns it off.
    expect(passwordField().value).toBe('');
  });

  it.each([
    { wrong: 'code', status: 400, code: 'two_factor_setup_code_invalid', says: /code/i },
    { wrong: 'password', status: 403, code: 'current_password_incorrect', says: /password/i }
  ])('keeps both fields when the $wrong was wrong, and sends the corrected one', async (c) => {
    const fetcher = await openSetup(
      jsonResponse(c.status, { code: c.code }),
      jsonResponse(200, { backupCodes: ['aaaa-1111'] })
    );
    await userEvent.type(passwordField(), 'hunter2');
    await userEvent.type(codeField(), '123456');
    await userEvent.click(confirmButton());
    await settle();

    expect(errorRegion().textContent).toMatch(c.says);
    expect(passwordField().value).toBe('hunter2');
    expect(codeField().value).toBe('123456');

    const [field, corrected] =
      c.wrong === 'code' ? [codeField(), '654321'] : [passwordField(), 'hunter3'];
    await userEvent.clear(field);
    await userEvent.type(field, corrected);
    await userEvent.click(confirmButton());
    await settle();

    const [, init] = vi.mocked(fetcher).mock.calls[2] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual(
      c.wrong === 'code'
        ? { code: '654321', currentPassword: 'hunter2' }
        : { code: '123456', currentPassword: 'hunter3' }
    );
    expect(screen.getByText('aaaa-1111')).toBeTruthy();
    expect(errorRegion().textContent?.trim()).toBe('');
  });

  it('asks for a scan only where the `qr` snippet draws something to scan', async () => {
    await openSetup();
    expect(screen.queryByText(/Scan this QR code/)).toBeNull();
    // What is left has to say where the key goes.
    expect(screen.getByText('Setup key for your authenticator app')).toBeTruthy();
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeTruthy();

    render({
      fetcher: fetcherReturning(setupAnswer()),
      qr: createRawSnippet<[{ uri: string; secret: string }]>((data) => ({
        render: () => `<img alt="qr" src="data:," data-uri="${data().uri}">`
      }))
    });
    await userEvent.click(enableButton());
    await settle();
    expect(screen.getByText(/Scan this QR code/)).toBeTruthy();
    expect(screen.getByRole('img', { name: 'qr' }).dataset.uri).toContain('otpauth://');
  });

  it('forgets the password and the code once the factor is on', async () => {
    await openSetup(
      jsonResponse(200, { backupCodes: ['aaaa-1111'] }),
      jsonResponse(200, { success: true }),
      setupAnswer()
    );
    await userEvent.type(passwordField(), 'hunter2');
    await userEvent.type(codeField(), '123456{Enter}');
    await settle();
    await userEvent.click(screen.getByRole('button', { name: "I've saved my codes" }));
    await userEvent.type(passwordField(), 'hunter2{Enter}');
    await settle();
    await userEvent.click(enableButton());
    await settle();
    expect(passwordField().value).toBe('');
    expect(codeField().value).toBe('');
  });

  it('forgets the password and the code when the setup is cancelled', async () => {
    await openSetup(setupAnswer());
    await userEvent.type(passwordField(), 'hunter2');
    await userEvent.type(codeField(), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(screen.queryByLabelText('Current password')).toBeNull();

    await userEvent.click(enableButton());
    await settle();
    expect(passwordField().value).toBe('');
    expect(codeField().value).toBe('');
  });

  it('offers the fields to password managers in the order they read them', async () => {
    await openSetup();
    const form = passwordField().closest('form');
    expect(codeField().closest('form')).toBe(form);
    expect([...(form?.querySelectorAll('input') ?? [])].map((i) => i.autocomplete)).toEqual([
      'current-password',
      'one-time-code'
    ]);
  });

  it('turns 2FA off with the current password and reports onDisabled', async () => {
    const onDisabled = vi.fn();
    render({
      user: { ...user, totpEnabled: true } as AuthUser,
      onDisabled,
      fetcher: fetcherReturning(jsonResponse(200, {}))
    });

    const disable = () => screen.getByRole('button', { name: 'Disable' });
    expect(disable().hasAttribute('disabled')).toBe(true);
    await userEvent.type(screen.getByLabelText('Current password'), 'hunter2');
    expect(disable().hasAttribute('disabled')).toBe(false);

    await userEvent.click(disable());
    await settle();

    expect(onDisabled).toHaveBeenCalledTimes(1);
    expect(enableButton()).toBeTruthy();
  });
});

describe('TwoFactorManager — focus across steps', () => {
  it('moves focus to the heading of the step it opened', async () => {
    await openSetup(jsonResponse(200, { backupCodes: ['aaaa-1111'] }));
    // The button that was pressed is gone; without this the focus sits on
    // <body> and a reader has no idea a new step opened.
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Set up two-factor authentication' })
    );

    await userEvent.type(passwordField(), 'hunter2');
    await userEvent.type(codeField(), '123456');
    await userEvent.click(confirmButton());
    await settle();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Save your backup codes' })
    );
  });

  it('finds the step heading at the clamp, where it shares the panel heading rank', async () => {
    render({ headingLevel: 6, fetcher: fetcherReturning(setupAnswer()) });

    await userEvent.click(enableButton());
    await settle();

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Set up two-factor authentication' })
    );
  });

  it('leaves the caret in the code field when the code is refused', async () => {
    await openSetup(jsonResponse(400, { code: 'two_factor_setup_code_invalid' }));

    // Submitted from the field itself (Enter), which is where the caret is
    // when a code is typed — the case a focus move would hurt.
    await userEvent.type(passwordField(), 'hunter2');
    const field = codeField();
    await userEvent.type(field, '000000{Enter}');
    await settle();

    // The step did not change, so nothing may move: pulling focus to the
    // heading here would take the caret out of the field mid-correction.
    expect(document.activeElement).toBe(field);
    expect(errorRegion().textContent?.trim()).not.toBe('');
  });

  it('sends once and keeps every control focusable while the confirmation runs', async () => {
    const answer = Promise.withResolvers<Response>();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(setupAnswer())
      .mockReturnValueOnce(answer.promise);
    render({ fetcher });
    await userEvent.click(enableButton());
    await settle();
    await userEvent.type(passwordField(), 'hunter2');
    await userEvent.type(codeField(), '123456{Enter}');

    // A control that is given `disabled` drops its focus to <body> in a browser.
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    for (const control of [passwordField(), codeField(), confirmButton(), cancel]) {
      expect(control.hasAttribute('disabled')).toBe(false);
    }
    // Inert instead: nothing is sent twice, changed or abandoned.
    await userEvent.keyboard('9{Enter}');
    await userEvent.click(confirmButton());
    await userEvent.click(cancel);
    expect(codeField().value).toBe('123456');
    expect(fetcher).toHaveBeenCalledTimes(2);

    answer.resolve(jsonResponse(200, { backupCodes: ['aaaa-1111'] }));
    await settle();
    expect(screen.getByText('aaaa-1111')).toBeTruthy();
  });

  it('does not chase focus a user moved out of the panel', async () => {
    // The step opens while the request is still in flight, so the focus has to
    // move away *before* the panel would take it — a fetcher that answers on
    // its own would already have switched steps inside the click.
    let release: ((res: Response) => void) | undefined;
    const fetcher = vi.fn(
      () => new Promise<Response>((resolve) => (release = resolve))
    ) as unknown as typeof globalThis.fetch;
    render({ fetcher });

    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);

    await userEvent.click(enableButton());
    elsewhere.focus();
    release?.(setupAnswer());
    await settle();

    expect(screen.getByRole('heading', { name: 'Set up two-factor authentication' })).toBeTruthy();
    expect(document.activeElement).toBe(elsewhere);
  });
});
