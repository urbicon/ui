<script lang="ts" generics="Item">
  import {
    Button,
    EditIcon as EditIconDefault,
    EyeIcon as EyeIconDefault,
    resolveIcon,
    TrashIcon as TrashIconDefault
  } from '@urbicon-ui/blocks';
  import type { Component } from 'svelte';

  const EditIcon = resolveIcon('edit', EditIconDefault);
  const TrashIcon = resolveIcon('trash', TrashIconDefault);
  const EyeIcon = resolveIcon('eye', EyeIconDefault);

  import { getNestedValue, toText } from '#lib/utils/index.js';
  import { type ActionCellVariantProps, actionCellVariants } from '#lib/variants/index.js';
  import { useTableI18n } from '../i18n';

  const tt = useTableI18n();

  /**
   * Extra action descriptor for `ActionButtons`. Renders an additional ghost
   * Button next to the built-in view/edit/delete trio so callers don't have to
   * fall back to a custom cell snippet for one extra action.
   */
  export type ExtraAction<Item> = {
    /** Icon component (e.g. the imported `ActivityIcon`). */
    icon: Component<{ class?: string; [key: string]: unknown }>;
    /** Accessible label and tooltip — used for `aria-label`. */
    label: string;
    /** Click handler. Receives the row item. */
    onClick: (item: Item) => void;
    /** Button intent. @default 'secondary' */
    intent?: 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'neutral';
    /** Predicate that disables this action for a given item. @default () => false */
    disabled?: (item: Item) => boolean;
    /** Predicate that hides this action for a given item entirely. @default () => true */
    show?: (item: Item) => boolean;
    /** Optional `data-testid` suffix; defaults to a slugified label. */
    testIdSuffix?: string;
  };

  export type ActionButtonsProps<Item> = {
    onEdit?: (item: Item) => void;
    onDelete?: (item: Item) => void;
    onView?: (item: Item) => void;
    canEdit?: (item: Item) => boolean;
    canDelete?: (item: Item) => boolean;
    /**
     * Whether to render the button. Unset, each one follows its handler: pass
     * `onEdit` and the edit button appears, leave it out and it does not. Set
     * it explicitly only to render a button you handle elsewhere, or to hide
     * one you do handle.
     */
    showEdit?: boolean;
    /** See {@link ActionButtonsProps.showEdit} — follows `onDelete` when unset. */
    showDelete?: boolean;
    /** See {@link ActionButtonsProps.showEdit} — follows `onView` when unset. */
    showView?: boolean;
    /**
     * Extra actions rendered before the built-in view/edit/delete buttons.
     * Use this for app-specific actions (e.g. "Show readings", "Duplicate")
     * instead of writing a custom cell snippet.
     */
    extraActions?: ExtraAction<Item>[];
    item: Item;
    idProperty?: keyof Item;
    size?: ActionCellVariantProps['size'];
    variant?: ActionCellVariantProps['variant'];
    className?: string;
    testId?: string;
    /**
     * **Currently without effect.** The buttons are right-aligned in every
     * case: this prop drives a `justify-*` on a box whose only child fills it,
     * and `actionCellVariants` pins `justify-end` underneath that. Left here
     * rather than removed because the fix is a layout change to the cell, not
     * a value.
     */
    align?: 'left' | 'center' | 'right';
    /**
     * Optional cap on the button row's width, as a CSS length.
     *
     * Unset (the default) the row fills its cell, so the buttons sit on the
     * same reading edge as every other column. It used to default to
     * `7rem` **and** set `width` as well as `max-width` — a second width
     * declaration beside the column's own, which the two only ever agreed on
     * by hand and which overflowed any column narrower than it (#256). Pass a
     * value to cap the row anyway; the column's `width` remains what sizes it.
     */
    maxWidth?: string;
  };

  let {
    item,
    showEdit = undefined,
    showDelete = undefined,
    showView = undefined,
    extraActions = [],
    onEdit = undefined,
    onDelete = undefined,
    onView = undefined,
    canEdit = () => true,
    canDelete = () => true,
    idProperty = 'id' as keyof Item,
    size = 'sm',
    variant = 'ghost',
    className = '',
    testId = undefined,
    align = 'right',
    maxWidth = undefined
  }: ActionButtonsProps<Item> = $props();

  function slugify(label: string): string {
    return label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function makeExtraHandler(action: ExtraAction<Item>) {
    return (event: MouseEvent) => {
      event.stopPropagation();
      if (action.disabled?.(item)) return;
      action.onClick(item);
    };
  }

  const id = $derived(toText(getNestedValue(item, String(idProperty)) ?? ''));

  const computedTestId = $derived(() => {
    if (testId) return testId;
    return `action-buttons-${id}`;
  });

  // Container styling for consistent layout
  const containerStyles = $derived(
    actionCellVariants({
      size,
      variant
    })
  );

  // A button nobody handles is not a button. `showDelete` used to default to
  // `true` and `onDelete` to a no-op, so `TableColumns.actions('Actions', {
  // onEdit })` rendered a delete button that silently did nothing — the docs'
  // own examples all carried a `showDelete: false` to undo it. The flags still
  // win when set explicitly; unset, they follow the handler, which makes the
  // silent state unrepresentable rather than merely discouraged.
  const viewVisible = $derived(showView ?? onView !== undefined);
  const editVisible = $derived(showEdit ?? onEdit !== undefined);
  const deleteVisible = $derived(showDelete ?? onDelete !== undefined);

  function handleEdit(event: MouseEvent) {
    event.stopPropagation();
    if (canEdit(item)) {
      onEdit?.(item);
    }
  }

  function handleDelete(event: MouseEvent) {
    event.stopPropagation();
    if (canDelete(item)) {
      onDelete?.(item);
    }
  }

  function handleView(event: MouseEvent) {
    event.stopPropagation();
    onView?.(item);
  }
</script>

<!-- The row of buttons. Two things it deliberately does not declare:

     - Horizontal padding. The `<td>` carries the cell's whole inset
       (`TABLE_DIMENSIONS.padding.cellX`), so a `px-2` here put the actions
       column one step outside every other cell type — and being hand-written
       markup rather than a variant, no config-level check could see it (#256).
       `py-1` stays: that is the `cellY` step every cell wrapper keeps.
     - A width. The column declares it (`TableColumns.actions`), and a second
       declaration here could only agree with it by hand — `width: 7rem` plus
       the old 4px cell padding was exactly the factory's `120px`, so neither
       number could move alone, and any narrower column overflowed. Without it
       the row fills the cell, so the buttons land on the same reading edge as
       every other column, at any width and any size.

     And one thing this markup does not do, despite reading as if it did:
     honour `align`. The `justify-*` below sits on a box whose only child is
     `w-full`, so there is never a spare pixel to distribute, and
     `actionCellVariants.container` pins `justify-end` underneath it anyway.
     An actions column is right-aligned whatever the prop says. Pre-existing,
     unchanged here, and not the inset defect this comment is about. -->
<div
  class="flex min-h-10 items-center py-1 {align === 'center'
    ? 'justify-center'
    : align === 'right'
      ? 'justify-end'
      : 'justify-start'} {className}"
  style={maxWidth ? `max-width: ${maxWidth};` : undefined}
  data-testid={computedTestId()}
>
  <!-- Button container -->
  <div class="{containerStyles.container()} w-full">
    {#if viewVisible}
      <Button
        variant="ghost"
        size="xs"
        intent="secondary"
        onclick={handleView}
        aria-label={tt('actions.showDetails')}
        data-testid={`view-${id}`}
        class="{containerStyles.button()} flex-shrink-0"
      >
        <EyeIcon class={containerStyles.icon()} />
      </Button>
    {/if}

    {#each extraActions as action, i (`${action.testIdSuffix ?? action.label}-${i}`)}
      {#if action.show?.(item) ?? true}
        {const ExtraIcon = $derived(action.icon)}
        {const isDisabled = $derived(action.disabled?.(item) ?? false)}
        <Button
          variant="ghost"
          size="xs"
          intent={action.intent ?? 'secondary'}
          onclick={makeExtraHandler(action)}
          disabled={isDisabled}
          aria-disabled={isDisabled}
          aria-label={action.label}
          title={action.label}
          data-testid={`${action.testIdSuffix ?? slugify(action.label)}-${id}`}
          class="{containerStyles.button()} flex-shrink-0"
        >
          <ExtraIcon class={containerStyles.icon()} />
        </Button>
      {/if}
    {/each}

    {#if editVisible}
      <Button
        variant="ghost"
        size="xs"
        intent="primary"
        onclick={handleEdit}
        disabled={!canEdit(item)}
        aria-disabled={!canEdit(item)}
        aria-label={tt('actions.edit')}
        data-testid={`edit-${id}`}
        class="{containerStyles.button()} flex-shrink-0"
      >
        <EditIcon class={containerStyles.icon()} />
      </Button>
    {/if}

    {#if deleteVisible}
      <Button
        variant="ghost"
        size="xs"
        intent="danger"
        onclick={handleDelete}
        disabled={!canDelete(item)}
        aria-disabled={!canDelete(item)}
        aria-label={tt('actions.delete')}
        data-testid={`delete-${id}`}
        class="{containerStyles.button()} flex-shrink-0"
      >
        <TrashIcon class={containerStyles.icon()} />
      </Button>
    {/if}
  </div>
</div>
