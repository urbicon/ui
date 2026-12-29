import type { Column, DataAccessor } from '#lib/types/tableTypes.js';
import ActionButtons from '../cells/ActionButtons.svelte';
import CopyButton from '../cells/CopyButton.svelte';
import CustomCell from '../cells/CustomCell.svelte';
import type {
  ActionButtonsProps,
  CopyButtonProps,
  CustomCellProps,
  DateCellProps,
  LinkCellProps,
  NumberCellProps,
  StatusBadgeProps,
  UserAvatarProps
} from '../cells/cells.types';
import DateCell from '../cells/DateCell.svelte';
import LinkCell from '../cells/LinkCell.svelte';
import NumberCell from '../cells/NumberCell.svelte';
import { formatNumber } from '../cells/number-format.js';
import StatusBadge from '../cells/StatusBadge.svelte';
import UserAvatar from '../cells/UserAvatar.svelte';

// ===================================================================
// Helper types for flat API structure
// ===================================================================

/** Common column configuration properties shared across all factory methods. */
type BaseColumnProps = {
  sortable?: boolean;
  /**
   * The first header click sorts descending — dates, ratings, counts. The
   * contract is on `Column`'s `sortDescFirst`; default `false`.
   */
  sortDescFirst?: boolean;
  searchable?: boolean;
  groupable?: boolean;
  summable?: boolean;
  dataType?: 'text' | 'number' | 'date' | 'boolean' | 'email' | 'url';
  /**
   * Mobile-card responsive priority: `1`/unset = primary (first becomes the card
   * title), `2` = secondary detail field, `3` = omitted from the card (desktop
   * table still shows it). The desktop table always shows every column.
   */
  priority?: 1 | 2 | 3;
  align?: 'left' | 'center' | 'right';
  /** Where longer text ends in an ellipsis. The contract is on `Column`'s `width`. */
  width?: string;
  /** Floor for `width`, and only alongside it. The contract is on `Column`'s `minWidth`. */
  minWidth?: string;
  flex?: boolean;
  /**
   * Whether the user may hide this column (visibility menu + header hide
   * action). Defaults to `true`; set `false` to pin it as always-visible — e.g.
   * a primary identifier or an actions column. See the table-level
   * `enableColumnVisibility` prop to turn the whole feature off.
   */
  hideable?: boolean;
};

type UserAvatarFactoryOptions<Item> = BaseColumnProps &
  Partial<Omit<UserAvatarProps<Item>, 'item'>>;
/**
 * `actions` builds a synthetic column, and this factory forwards every option
 * it does not name to the cell component. `sortDescFirst` is therefore excluded
 * at the type: there is no header sort to give a direction to, and passing it
 * would land it on `<ActionButtons>` as an unknown prop.
 */
type ActionButtonsFactoryOptions<Item> = Omit<BaseColumnProps, 'sortDescFirst'> &
  Omit<ActionButtonsProps<Item>, 'item'>;
type StatusBadgeFactoryOptions<Item> = BaseColumnProps &
  Partial<Omit<StatusBadgeProps<Item>, 'item'>>;
type CopyButtonFactoryOptions<Item> = BaseColumnProps &
  Partial<Omit<CopyButtonProps<Item>, 'item'>>;
type CustomCellFactoryOptions<Item> = BaseColumnProps &
  Partial<Omit<CustomCellProps<Item>, 'item'>>;
type DateCellFactoryOptions<Item> = BaseColumnProps & Partial<Omit<DateCellProps<Item>, 'item'>>;
type LinkCellFactoryOptions<Item> = BaseColumnProps & Partial<Omit<LinkCellProps<Item>, 'item'>>;
type NumberCellFactoryOptions<Item> = BaseColumnProps &
  Partial<Omit<NumberCellProps<Item>, 'item'>>;

// ===================================================================
// Factory implementation
// ===================================================================

/**
 * Column factory functions for common cell types.
 *
 * Data-column factories (everything except {@link TableColumns.actions}) bind
 * the cell to a primitive-valued property via a string accessor. The
 * property name doubles as the column id — search, sort, group and summary
 * all read through the accessor, so values stay consistent across views.
 *
 * The synthetic {@link TableColumns.actions} factory produces a column
 * without an accessor — by definition it is not searchable, sortable, or
 * groupable, and the type system reflects that.
 *
 * @example
 * ```ts
 * const columns = [
 *   TableColumns.userAvatar<User>('name', 'Employee'),
 *   TableColumns.status<User>('status'),
 *   TableColumns.number<User>('salary', 'Salary', { summable: true }),
 *   TableColumns.date<User>('hireDate', 'Hired'),
 *   TableColumns.actions<User>('', { onView: (item) => goto(`/users/${item.id}`) }),
 * ];
 * ```
 */
export const TableColumns = {
  /**
   * Creates a UserAvatar column displaying an avatar alongside user name/email.
   */
  userAvatar: <Item>(
    accessor: DataAccessor<Item>,
    title = 'User',
    options: UserAvatarFactoryOptions<Item> = {}
  ): Column<Item> => {
    const {
      sortable,
      sortDescFirst,
      searchable,
      groupable,
      summable,
      dataType,
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable,
      ...componentProps
    } = options;

    return {
      accessor,
      title,
      component: UserAvatar,
      componentProps: (item: Item) => ({
        item,
        ...componentProps
      }),

      sortable: sortable ?? true,
      sortDescFirst,
      searchable: searchable ?? true,
      groupable: groupable ?? true,
      summable: summable ?? false,
      dataType: dataType ?? 'text',
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates an ActionButtons column (view/edit/delete). Synthetic — no data
   * accessor, structurally excluded from search/sort/group.
   *
   * On the default width: under `table-layout: auto` the declared width of a
   * column of buttons is a floor, not a promise — it silently grows to its min-content
   * whenever the declaration is short, so a default that is too small is a
   * disagreement nothing reports. The budget for the built-in trio, at the
   * widest size:
   *
   *   3 × button (`w-8`, 2rem)  +  2 × `gap-1` (0.25rem)      = 6.5rem
   *   + 2 × `TABLE_DIMENSIONS.padding.cellX.lg` (`px-5`, 1.25rem) = 2.5rem
   *   ─────────────────────────────────────────────────────────────────
   *                                                                9rem
   *
   * `w-8` and not `w-9` at `lg`, because `TableCell` hands a `lg` table's cell
   * components the `md` size. `md` then needs 8rem and `sm` 6.5rem, so 9rem
   * holds the cells at every size, and at every root font size because every
   * term is a rem: the `w-*` step IS the button's width. At `lg` the default
   * title and its menu need about 9.6rem; the column grows to that, and a
   * virtualized one, which cannot, still keeps the menu inside. An action
   * button has no horizontal padding (`actionCellVariants.button`, `px-0`) and the blocks
   * `Button` clips nothing and declares no floor of its own, so a flex item's
   * automatic minimum is the smaller of the step and the icon-plus-border — and
   * the used width is the step. A column with `extraActions` needs its own
   * `width`: 2.25rem per extra button at `md` and `lg`, 2rem at `sm`, each the
   * step plus the gap before it.
   *
   * `Table.cellinset.svelte.test.ts` recomputes this arithmetic from the
   * rendered buttons of a mounted table, per size — a changed `w-*` step, gap or
   * inset fails there — and holds the icon to the step, so the one way the used
   * width could still leave the class (an icon wider than its box) is caught
   * from the classes as well. What no class can show is a horizontal box
   * between the `<td>` and the buttons — the shape #256 removed from
   * `ActionButtons.svelte`; `e2e/table-actions-budget.spec.ts` asks the engine
   * for the cell's min-content and holds it against this declaration.
   */
  actions: <Item>(
    title = 'Actions',
    options: ActionButtonsFactoryOptions<Item> = {} as ActionButtonsFactoryOptions<Item>
  ): Column<Item> => {
    const { priority, align, width, minWidth, flex, hideable, ...componentProps } = options;

    return {
      id: 'actions',
      title,
      component: ActionButtons,
      componentProps: (item: Item) => ({
        item,
        ...componentProps
      }),
      priority,
      align: align ?? 'right',
      width: width ?? '9rem',
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates a StatusBadge column displaying a colored badge. Centered, groupable.
   *
   * The default width holds the default title with its sort icon and menu at every
   * size: a virtualized table never widens a column for its title.
   */
  status: <Item>(
    accessor: DataAccessor<Item>,
    title = 'Status',
    options: StatusBadgeFactoryOptions<Item> = {}
  ): Column<Item> => {
    const {
      sortable,
      sortDescFirst,
      searchable,
      groupable,
      summable,
      dataType,
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable,
      ...componentProps
    } = options;

    return {
      accessor,
      title,
      component: StatusBadge,
      componentProps: (item: Item) => ({
        item,
        statusKey: accessor,
        ...componentProps
      }),
      sortable: sortable ?? true,
      sortDescFirst,
      searchable: searchable ?? true,
      groupable: groupable ?? true,
      summable: summable ?? false,
      dataType: dataType ?? 'text',
      priority,
      align: align ?? 'center',
      width: width ?? '8.5rem',
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates a CopyButton column with a click-to-copy button. Centered, non-sortable.
   * Its default width holds the default title and the menu, as in `status`.
   */
  copy: <Item>(
    accessor: DataAccessor<Item>,
    title = 'Copy',
    options: CopyButtonFactoryOptions<Item> = {}
  ): Column<Item> => {
    const {
      sortable,
      sortDescFirst,
      searchable,
      groupable,
      summable,
      dataType,
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable,
      ...componentProps
    } = options;

    return {
      accessor,
      title,
      component: CopyButton,
      componentProps: (item: Item) => ({
        item,
        valueKey: accessor,
        ...componentProps
      }),
      sortable: sortable ?? false,
      sortDescFirst,
      searchable: searchable ?? false,
      groupable: groupable ?? false,
      summable: summable ?? false,
      dataType: dataType ?? 'text',
      priority,
      align: align ?? 'center',
      width: width ?? '8rem',
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates a `CustomCell` column. The accessor is what sorting, search and grouping read; what
   * the cell shows is `options.content(item)`, rendered as text — markup in the string is shown
   * as written, never parsed as HTML. For rich content pass `options.component` or
   * `options.children`, or build the column by hand with a `cell` snippet. Without any of
   * them the cell shows the row as JSON.
   */
  custom: <Item>(
    accessor: DataAccessor<Item>,
    title: string,
    options: CustomCellFactoryOptions<Item> = {}
  ): Column<Item> => {
    const {
      sortable,
      sortDescFirst,
      searchable,
      groupable,
      summable,
      dataType,
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable,
      ...componentProps
    } = options;

    return {
      accessor,
      title,
      component: CustomCell,
      componentProps: (item: Item) => ({
        item,
        ...componentProps
      }),
      sortable: sortable ?? true,
      sortDescFirst,
      searchable: searchable ?? true,
      groupable: groupable ?? false,
      summable: summable ?? false,
      dataType: dataType ?? 'text',
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates a DateCell column with locale-aware date formatting. `timezone` is the zone
   * the cells show and the filter counts days in, the reader's own unless you name one.
   */
  date: <Item>(
    accessor: DataAccessor<Item>,
    title = 'Date',
    options: DateCellFactoryOptions<Item> = {}
  ): Column<Item> => {
    const {
      sortable,
      sortDescFirst,
      searchable,
      groupable,
      summable,
      dataType,
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable,
      ...componentProps
    } = options;

    return {
      accessor,
      title,
      component: DateCell,
      componentProps: (item: Item) => ({
        item,
        dateKey: accessor,
        ...componentProps
      }),
      sortable: sortable ?? true,
      sortDescFirst,
      searchable: searchable ?? true,
      groupable: groupable ?? true,
      summable: summable ?? false,
      dataType: dataType ?? 'date',
      timezone: componentProps.timezone ?? 'local',
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates a LinkCell column rendering an anchor tag.
   */
  link: <Item>(
    accessor: DataAccessor<Item>,
    title = 'Link',
    options: LinkCellFactoryOptions<Item> = {}
  ): Column<Item> => {
    const {
      sortable,
      sortDescFirst,
      searchable,
      groupable,
      summable,
      dataType,
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable,
      ...componentProps
    } = options;

    return {
      accessor,
      title,
      component: LinkCell,
      componentProps: (item: Item) => ({
        item,
        urlKey: accessor,
        ...componentProps
      }),
      sortable: sortable ?? true,
      sortDescFirst,
      searchable: searchable ?? true,
      groupable: groupable ?? false,
      summable: summable ?? false,
      dataType: dataType ?? 'url',
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates a NumberCell column with locale-aware number formatting. The summary row
   * writes sum, average, minimum and maximum in the same format.
   */
  number: <Item>(
    accessor: DataAccessor<Item>,
    title = 'Number',
    options: NumberCellFactoryOptions<Item> = {}
  ): Column<Item> => {
    const {
      sortable,
      sortDescFirst,
      searchable,
      groupable,
      summable,
      dataType,
      priority,
      align,
      width,
      minWidth,
      flex,
      hideable,
      ...componentProps
    } = options;

    return {
      accessor,
      title,
      component: NumberCell,
      componentProps: (item: Item) => ({
        item,
        valueKey: accessor,
        ...componentProps
      }),
      // For the summary row; the cells are the component's.
      formatter: (value, _item, locale) =>
        typeof value === 'number' ? formatNumber(value, componentProps, locale) : null,
      sortable: sortable ?? true,
      sortDescFirst,
      searchable: searchable ?? true,
      groupable: groupable ?? true,
      summable: summable ?? true,
      dataType: dataType ?? 'number',
      priority,
      align: align ?? 'right',
      width,
      minWidth,
      flex,
      hideable
    };
  },

  /**
   * Creates a plain text column with optional formatter.
   *
   * Everything the column can do follows from what you configure, never from
   * what it is called. Until 2026-07-31 an accessor named `price`, `age`,
   * `amount`, `score` (and five more) was silently treated as numeric — right
   * aligned, offered Sum/Avg/Min/Max — while a genuinely numeric `throughput`
   * got none of it. A `price` column yielding `'$95'` was offered a sum that
   * cannot work, and the result was a dash indistinguishable from "no rows".
   *
   * For a numeric column say so: {@link TableColumns.number}, or
   * `dataType: 'number'` here. Alignment and summability then follow from the
   * declared type, which is a derivation from configuration rather than a guess
   * about a name.
   */
  text: <Item>(
    accessor: DataAccessor<Item>,
    title: string,
    options: BaseColumnProps & {
      formatter?: (value: unknown, item: Item, locale: string) => string;
    } = {}
  ): Column<Item> => {
    const { formatter, ...columnProps } = options;
    const dataType = columnProps.dataType ?? 'text';
    const isNumeric = dataType === 'number';

    return {
      accessor,
      title,
      formatter,
      sortable: columnProps.sortable ?? true,
      sortDescFirst: columnProps.sortDescFirst,
      searchable: columnProps.searchable ?? true,
      summable: columnProps.summable ?? isNumeric,
      dataType,
      groupable: columnProps.groupable ?? true,
      priority: columnProps.priority,
      align: columnProps.align ?? (isNumeric ? 'right' : 'left'),
      width: columnProps.width,
      minWidth: columnProps.minWidth,
      flex: columnProps.flex,
      hideable: columnProps.hideable
    };
  }
};

// Re-export for TypeScript support
export type {
  ActionButtonsFactoryOptions,
  BaseColumnProps,
  CopyButtonFactoryOptions,
  CustomCellFactoryOptions,
  DateCellFactoryOptions,
  LinkCellFactoryOptions,
  NumberCellFactoryOptions,
  StatusBadgeFactoryOptions,
  UserAvatarFactoryOptions
};
