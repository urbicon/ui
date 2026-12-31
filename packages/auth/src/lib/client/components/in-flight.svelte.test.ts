// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import type { Component } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../types.js';
import { jsonResponse, mounter, settle } from './__fixtures__/fetcher.js';
import AccountSettings from './AccountSettings/AccountSettings.svelte';
import ForgotPasswordPage from './ForgotPasswordPage/ForgotPasswordPage.svelte';
import InvitationManager from './InvitationManager/InvitationManager.svelte';
import LoginPage from './LoginPage/LoginPage.svelte';
import RegisterPage from './RegisterPage/RegisterPage.svelte';
import ResetPasswordPage from './ResetPasswordPage/ResetPasswordPage.svelte';
import TwoFactorManager from './TwoFactorManager/TwoFactorManager.svelte';

// Every form of the package while its request runs: the button stays enabled,
// because a disabled one drops keyboard focus to <body>, so refusing a second
// submit is the handler's job. Where focus really goes is measured in
// e2e/auth-panels.spec.ts; jsdom leaves it on a disabled control.

const user = {
  id: 'u1',
  email: 'a@example.com',
  name: 'Ada',
  role: 'USER',
  emailVerified: true,
  totpEnabled: true
} as AuthUser;

const PASSWORD = 'Str0ng-enough!';

interface Subject {
  component: unknown;
  props?: Record<string, unknown>;
  button: string;
  /** `[label, value, index]`, typed in this order; Enter is pressed in the last one. */
  fields: Array<[label: string | RegExp, value: string, nth?: number]>;
}

const SUBJECTS: Record<string, Subject> = {
  'LoginPage, password': {
    component: LoginPage,
    button: 'Sign in',
    fields: [
      [/Email address/, 'a@example.com'],
      [/^Password/, PASSWORD]
    ]
  },
  RegisterPage: {
    component: RegisterPage,
    props: { token: 't' },
    button: 'Create account',
    fields: [
      [/Full name/, 'Ada'],
      [/Email address/, 'a@example.com'],
      [/^Password/, PASSWORD],
      [/Confirm password/, PASSWORD]
    ]
  },
  ForgotPasswordPage: {
    component: ForgotPasswordPage,
    button: 'Send reset link',
    fields: [[/Email address/, 'a@example.com']]
  },
  ResetPasswordPage: {
    component: ResetPasswordPage,
    props: { token: 't' },
    button: 'Reset password',
    fields: [
      [/^New password/, PASSWORD],
      [/Confirm new password/, PASSWORD]
    ]
  },
  'AccountSettings, profile': {
    component: AccountSettings,
    props: { user },
    button: 'Save',
    fields: [[/^Name/, ' Lovelace']]
  },
  'AccountSettings, email': {
    component: AccountSettings,
    props: { user },
    button: 'Change email',
    fields: [
      [/New email/, 'b@example.com'],
      [/Current password/, PASSWORD, 0]
    ]
  },
  'AccountSettings, password': {
    component: AccountSettings,
    props: { user },
    button: 'Change password',
    fields: [
      [/Current password/, PASSWORD, 1],
      [/New password/, PASSWORD]
    ]
  },
  InvitationManager: {
    component: InvitationManager,
    props: { roles: [{ value: 'USER', label: 'User' }] },
    button: 'Send',
    fields: [[/Email address/, 'a@example.com']]
  },
  'TwoFactorManager, disable': {
    component: TwoFactorManager,
    props: { user },
    button: 'Disable',
    fields: [[/Current password/, PASSWORD]]
  }
};

const mountInBody = mounter();

/** Answers reads with an empty object and leaves every write open. */
function holdingFetcher(first?: Response) {
  const writes: string[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') return jsonResponse(200, {});
    if (first) {
      const answer = first;
      first = undefined;
      return answer;
    }
    writes.push(String(input));
    return new Promise<Response>(() => {});
  });
  return { fetcher: fetcher as unknown as typeof globalThis.fetch, writes };
}

async function submitThreeTimes(name: string, field: HTMLElement, writes: string[]) {
  const button = screen.getByRole<HTMLButtonElement>('button', { name });
  button.focus();
  await userEvent.keyboard('{Enter}');
  await settle();
  expect(writes).toHaveLength(1);
  expect(button.getAttribute('aria-busy')).toBe('true');
  expect(button.disabled).toBe(false);

  await userEvent.keyboard('{Enter}');
  field.focus();
  await userEvent.keyboard('{Enter}');
  await settle();
  expect(writes).toHaveLength(1);
}

describe('while a request runs', () => {
  it.each(Object.entries(SUBJECTS))(
    '%s sends once and keeps its button focusable',
    async (_, { component, props, button, fields }) => {
      const { fetcher, writes } = holdingFetcher();
      mountInBody(component as Component<Record<string, unknown>>, { ...props, fetcher });
      await settle();

      let last: HTMLElement = document.body;
      for (const [label, value, nth = 0] of fields) {
        last = screen.getAllByLabelText(label)[nth];
        await userEvent.type(last, value);
      }
      await submitThreeTimes(button, last, writes);
    }
  );

  it('LoginPage, code sends once and keeps its button focusable', async () => {
    const { fetcher, writes } = holdingFetcher(jsonResponse(200, { twoFactorRequired: true }));
    mountInBody(LoginPage, { fetcher });
    await userEvent.type(screen.getByLabelText(/Email address/), 'a@example.com');
    await userEvent.type(screen.getByLabelText(/^Password/), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await settle();

    const code = screen.getByLabelText(/Authentication code/);
    await userEvent.type(code, '123456');
    await submitThreeTimes('Verify', code, writes);
  });
});
