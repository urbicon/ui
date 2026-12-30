// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import SidenoteHarness from './__fixtures__/SidenoteHarness.svelte';

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(props: ComponentProps<typeof SidenoteHarness> = {}) {
  const instance = mount(SidenoteHarness, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

describe('Sidenote', () => {
  it('shows its number in the text and in front of the note', () => {
    render({ index: 3 });
    expect(screen.getByRole('button', { name: 'Note 3' }).textContent).toBe('3');
    expect(screen.getByRole('note').textContent).toBe('3Power is cheaper then.');
  });

  it('marks a note without a number with an asterisk', () => {
    render();
    expect(screen.getByRole('button', { name: 'Note' }).textContent).toBe('*');
  });

  it('takes the marked-up term as the marker, and the marker as the name', () => {
    render({ snippetTerm: true });
    const trigger = screen.getByRole('button', { name: 'the curve' });
    expect(trigger.querySelector('em')).not.toBeNull();
    expect(screen.getByRole('note').textContent).toBe('the curvePower is cheaper then.');
  });

  it('puts no space between the marker and the text after it', () => {
    render({ index: 1 });
    const text = document.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(text).toBe('The pump runs at night111Power is cheaper then., when demand is low.');
  });

  it('opens the note from the marker, in a panel named like the marker', async () => {
    render({ index: 1 });
    await userEvent.setup().click(screen.getByRole('button'));
    flushSync();
    const panel = screen.getByRole('dialog', { name: 'Note 1' });
    expect(panel.querySelector('strong')?.textContent).toBe('cheaper');
  });
});
