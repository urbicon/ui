// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { fetcherReturning, jsonResponse, mounter, settle } from '../__fixtures__/fetcher.js';
import InvitationManager from './InvitationManager.svelte';
import type { InvitationManagerProps } from './index.js';

// First component test in this package. It mounts a real component, so it needs
// both jsdom knobs the blocks-testing skill names: the docblock above and
// `resolve.conditions: ['browser']` in vitest.config.ts. Without the condition
// Svelte resolves to its server build and `mount()` dies on
// `lifecycle_function_unavailable` — and `onMount`, which is how every manager
// in this package loads its data, never runs.

const roles = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'USER', label: 'User' }
];

const invitation = (over: Record<string, unknown> = {}) => ({
  id: 'i1',
  email: 'invitee@example.com',
  role: 'USER',
  usedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...over
});

const mountInBody = mounter();
const render = (props: Partial<InvitationManagerProps> = {}) =>
  mountInBody(InvitationManager, { roles, ...props } as InvitationManagerProps);

describe('InvitationManager (component)', () => {
  it('loads the list on mount and renders one row per invitation', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { invitations: [invitation({ email: 'a@example.com' })] })
      )
    });
    await settle();

    expect(screen.getByText('a@example.com')).toBeTruthy();
    expect(screen.queryByText('No invitations yet.')).toBeNull();
  });

  it('renders the error, not the empty state, when the load fails', async () => {
    render({ fetcher: fetcherReturning(jsonResponse(401, { code: 'unauthorized' })) });
    await settle();

    // The empty state would read as "nobody has been invited" — a 401 must not
    // be indistinguishable from an empty list.
    expect(screen.queryByText('No invitations yet.')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('shows the empty state through the `empty` slot when the list is empty', async () => {
    render({
      fetcher: fetcherReturning(jsonResponse(200, { invitations: [] })),
      slotClasses: { empty: 'my-empty' }
    });
    await settle();

    const empty = screen.getByText('No invitations yet.');
    expect(empty.className).toContain('my-empty');
  });

  it('never leaves the list region blank and silent after a failed load', async () => {
    let releaseSend: ((res: Response) => void) | undefined;
    const fetcher = vi
      .fn()
      .mockImplementationOnce(async () => jsonResponse(401, { code: 'unauthorized' }))
      .mockImplementationOnce(() => new Promise<Response>((r) => (releaseSend = r)));
    render({ fetcher: fetcher as unknown as typeof globalThis.fetch });
    await settle();

    expect(screen.queryByRole('alert')).toBeTruthy();
    expect(screen.queryByText('No invitations yet.')).toBeNull();

    await userEvent.type(screen.getByLabelText(/Email address/), 'invitee@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await tick();

    // Submitting clears the *action* error. The load failure still owns the list
    // region, so the region shows nothing — and the alert must therefore still
    // speak, or the user faces an unexplained blank where a list should be.
    expect(screen.queryByRole('alert')).toBeTruthy();
    expect(screen.queryByText('No invitations yet.')).toBeNull();

    releaseSend?.(jsonResponse(500, {}));
    await settle();
  });

  it('shows the one-time invite link from the 201 and says whether it was mailed', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { invitations: [] }),
        jsonResponse(201, {
          inviteUrl: 'https://app.example/register?token=abc',
          emailSent: false
        }),
        jsonResponse(200, { invitations: [invitation()] })
      )
    });
    await settle();

    await userEvent.type(screen.getByLabelText(/Email address/), 'invitee@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await settle();

    // The server stores only the token's hash: this response is the only
    // moment the link exists outside the recipient's mailbox.
    expect(screen.getByText('https://app.example/register?token=abc')).toBeTruthy();
    expect(screen.getByText(/No email was sent/).textContent).toContain('invitee@example.com');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    expect((screen.getByLabelText(/Email address/) as HTMLInputElement).value).toBe('');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  describe('the one-time link', () => {
    const LINK = 'https://app.example/register?token=abc';
    const linked = () =>
      jsonResponse(201, {
        invitation: invitation({ email: 'first@example.com' }),
        inviteUrl: LINK,
        emailSent: false
      });
    const list = (...emails: string[]) =>
      jsonResponse(200, {
        invitations: emails.map((email, i) => invitation({ id: `i${i + 1}`, email }))
      });

    async function invite(email: string) {
      await userEvent.type(screen.getByLabelText(/Email address/), email);
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      await settle();
    }

    it('goes when the next invitation is sent by mail', async () => {
      render({
        fetcher: fetcherReturning(
          list(),
          linked(),
          list('first@example.com'),
          jsonResponse(201, {
            invitation: invitation({ id: 'i2', email: 'second@example.com' }),
            emailSent: true
          }),
          list('first@example.com', 'second@example.com')
        )
      });
      await settle();
      await invite('first@example.com');
      expect(screen.getByText(LINK)).toBeTruthy();

      await invite('second@example.com');

      // On screen it would be the first person's link, right after the second one's name was typed.
      expect(screen.queryByText(LINK)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
    });

    it('is not offered when a backend returns it beside a sent mail', async () => {
      render({
        fetcher: fetcherReturning(
          list(),
          jsonResponse(201, { inviteUrl: LINK, emailSent: true }),
          list('first@example.com')
        )
      });
      await settle();
      await invite('first@example.com');

      expect(screen.queryByText(LINK)).toBeNull();
      expect(screen.queryByText(/No email was sent/)).toBeNull();
    });

    it('leaves an address alone that was typed while the request ran', async () => {
      let answer: ((res: Response) => void) | undefined;
      const answers = [
        list(),
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
        list('first@example.com')
      ];
      render({ fetcher: (async () => answers.shift()) as unknown as typeof fetch });
      await settle();
      await invite('first@example.com');
      const field = screen.getByLabelText(/Email address/) as HTMLInputElement;
      await userEvent.clear(field);
      await userEvent.type(field, 'second@example.com');

      answer?.(linked());
      await settle();

      expect(field.value).toBe('second@example.com');
    });

    it('stays when the next submit is refused', async () => {
      render({
        fetcher: fetcherReturning(
          list(),
          linked(),
          list('first@example.com'),
          jsonResponse(409, { code: 'email_invited' })
        )
      });
      await settle();
      await invite('first@example.com');
      await invite('first@example.com');

      // Nothing can produce it again, and the message above it still names its owner.
      expect(screen.getByRole('alert').textContent).toContain('already been invited');
      expect(screen.getByText(LINK)).toBeTruthy();
      expect(screen.getByText(/No email was sent/).textContent).toContain('first@example.com');
    });

    it('goes with the invitation it belongs to', async () => {
      render({
        fetcher: fetcherReturning(
          list(),
          linked(),
          list('first@example.com', 'second@example.com'),
          jsonResponse(200, {}),
          jsonResponse(200, {})
        )
      });
      await settle();
      await invite('first@example.com');

      await userEvent.click(screen.getByRole('button', { name: /^Delete — second/ }));
      await settle();
      expect(screen.getByText(LINK)).toBeTruthy();

      await userEvent.click(screen.getByRole('button', { name: /^Delete — first/ }));
      await settle();
      expect(screen.queryByText(LINK)).toBeNull();
    });

    it('names the person it was made for, whatever is typed while the request runs', async () => {
      const pending = Promise.withResolvers<Response>();
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(list())
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValueOnce(list('first@example.com'));
      render({ fetcher });
      await settle();
      await invite('first@example.com');
      const field = screen.getByLabelText(/Email address/);
      await userEvent.clear(field);
      await userEvent.type(field, 'second@example.com');

      pending.resolve(linked());
      await settle();

      expect(screen.getByText(/No email was sent/).textContent).toContain('first@example.com');
    });
  });

  it('keeps the row and shows the error when a delete fails', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { invitations: [invitation()] }),
        jsonResponse(500, { code: 'server_error' })
      )
    });
    await settle();

    await userEvent.click(screen.getByRole('button', { name: /Delete — invitee@example.com/ }));
    await settle();

    // An optimistic remove would hide a delete that never happened.
    expect(screen.getByText('invitee@example.com')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('drops the row once the server confirms the delete', async () => {
    render({
      fetcher: fetcherReturning(
        jsonResponse(200, { invitations: [invitation()] }),
        jsonResponse(200, {})
      )
    });
    await settle();

    await userEvent.click(screen.getByRole('button', { name: /Delete — invitee@example.com/ }));
    await settle();

    expect(screen.queryByText('invitee@example.com')).toBeNull();
    expect(screen.getByText('No invitations yet.')).toBeTruthy();
  });

  it.each([
    ['null', null],
    ['an array', []]
  ])(
    'reports a refusal whose JSON body is %s as the generic error, not as a network failure',
    async (_, body) => {
      render({
        fetcher: fetcherReturning(
          jsonResponse(200, { invitations: [invitation()] }),
          jsonResponse(500, body)
        )
      });
      await settle();

      await userEvent.click(screen.getByRole('button', { name: /Delete — invitee@example.com/ }));
      await settle();

      // The server answered; a body that is valid JSON but not an object must
      // not be reported as "check your connection" — that sends the user
      // looking for a problem on their side.
      expect(screen.getByRole('alert').textContent).toContain('An error occurred');
    }
  );
});
