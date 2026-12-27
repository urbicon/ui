// @vitest-environment jsdom
import { CopyIcon } from '@urbicon-ui/blocks';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import ActionButtons from './ActionButtons.svelte';
import type { ExtraAction } from './cells.types';

// `extraActions` is consumer config, and nothing makes a label or a
// `testIdSuffix` unique across it.

type Row = { id: number };

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

const action = (label: string, testIdSuffix?: string): ExtraAction<Row> => ({
  icon: CopyIcon,
  label,
  onClick: () => {},
  testIdSuffix
});

describe('ActionButtons (extra actions)', () => {
  it.each<[string, ExtraAction<Row>[]]>([
    ['two actions that share a label', [action('Copy'), action('Copy')]],
    ['a testIdSuffix that is the label of another action', [action('Copy', 'Move'), action('Move')]]
  ])('renders %s', (_, extraActions) => {
    const instance = mount(ActionButtons<Row>, {
      target: document.body,
      props: { item: { id: 1 }, extraActions }
    });
    dispose = () => unmount(instance);
    flushSync();
    expect(document.querySelectorAll('button')).toHaveLength(2);
  });
});

// `themes/ink.css` keeps the secondary ramp for a colour that means something,
// so nothing may take it on its own.
describe('ActionButtons (intents)', () => {
  const intentOf = (testId: string) =>
    [...(document.querySelector(`[data-testid="${testId}"]`)?.classList ?? [])].filter((name) =>
      name.startsWith('blocks-intent-')
    );

  it('takes the signal colour only when an action asks for it', () => {
    const instance = mount(ActionButtons<Row>, {
      target: document.body,
      props: {
        item: { id: 1 },
        onView: () => {},
        extraActions: [action('Copy'), { ...action('Flag'), intent: 'secondary' }]
      }
    });
    dispose = () => unmount(instance);
    flushSync();
    expect(intentOf('view-1')).toEqual(['blocks-intent-neutral']);
    expect(intentOf('copy-1')).toEqual(['blocks-intent-neutral']);
    expect(intentOf('flag-1')).toEqual(['blocks-intent-secondary']);
  });

  // Every action rests in the text colour, so a row of them stays quiet; the
  // pointer is where a delete button and an action with an intent show theirs.
  it('shows the intent of an action under the pointer', () => {
    const instance = mount(ActionButtons<Row>, {
      target: document.body,
      props: {
        item: { id: 1 },
        onView: () => {},
        onEdit: () => {},
        onDelete: () => {},
        extraActions: [action('Copy'), { ...action('Approve'), intent: 'success' }]
      }
    });
    dispose = () => unmount(instance);
    flushSync();
    const colours = (testId: string) =>
      [...(document.querySelector(`[data-testid="${testId}"]`)?.classList ?? [])]
        .filter((name) => /^(text-text-|hover:(text|bg)-)/.test(name))
        .sort();
    const quiet = ['hover:bg-surface-hover', 'hover:text-text-primary', 'text-text-secondary'];

    expect(colours('view-1')).toEqual(quiet);
    expect(colours('edit-1')).toEqual(quiet);
    expect(colours('copy-1')).toEqual(quiet);
    expect(colours('delete-1')).toEqual([
      'hover:bg-danger-subtle',
      'hover:text-danger-emphasis',
      'text-text-secondary'
    ]);
    expect(colours('approve-1')).toEqual([
      'hover:bg-success-subtle',
      'hover:text-success-emphasis',
      'text-text-secondary'
    ]);
  });
});
