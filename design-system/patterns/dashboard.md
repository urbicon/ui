# Dashboard

Data-rich overview page with metrics, charts, and action shortcuts.

## When to Use

Use this pattern when:

- The reader compares numbers over time, and each number has a period or a target to be read against
- One range at the top applies to everything below it
- Looking is the task; what to do about a number is decided on another page

Do NOT use when:

- The screen answers "is anything broken, and what do I do?" — that is `zoned-list`: fixed zones by urgency, one action per row, and a zone with nothing in it disappears instead of showing a zero. Tiles put counters above the one thing that needs a hand
- The numbers belong to a single record — that is its detail page (`detail-with-rail`, `tab-navigation`)
- It would be one table with a few totals above it — that is `Table` with a summary row

## Layout

- **Structure:** full-width content area, optionally within `SidebarLayout` for app navigation
- **Grid:** CSS grid with responsive columns. Desktop: 3-4 columns for stat tiles, 2 columns for charts/tables. Mobile: single column stack.
- **Content:** no max-width constraint (data-dense view). Cards fill available space.
- **Spacing:** `gap-4` between grid items, `gap-6` between sections (stats row, charts row, table row)

## Component Selection

| UI Need            | Component                  | Configuration                                                                                 |
| ------------------ | -------------------------- | --------------------------------------------------------------------------------------------- |
| Stat/KPI tile      | `StatTile`                 | `label`, formatted `value`, `sublabel` for context, `href` to the list behind the number      |
| Trend, if any      | `StatTile`'s `trend`       | A `Badge` with the sign in its text; `success` when the change is good, whichever way it went |
| Proportional data  | `CompositionBar`           | Horizontal bar with legend                                                                    |
| Flow visualization | `Sankey`                   | Multi-level relationship flows                                                                |
| Data table         | `Table`                    | With sorting, filtering; limit visible rows (5-10), link to full view                         |
| Quick actions      | `ButtonGroup` or `Toolbar` | Top-right of page or section                                                                  |
| Date range filter  | `DatePicker` or `Select`   | Top of page, controls all widgets below                                                       |
| Empty widget       | `EmptyState`               | In Card, with action to configure/populate                                                    |
| Loading state      | `Skeleton`                 | Match widget dimensions, not generic spinners                                                 |
| Notifications      | `Alert`                    | Persistent, at page top, for system status                                                    |

## Section Ordering

1. **Page header:** title + date range filter + quick actions
2. **Stat tiles:** 3-4 KPI cards in a single row
3. **Charts / visualizations:** 2 cards side-by-side (e.g., CompositionBar + trend chart)
4. **Activity table:** recent activity or transactions, with link to full view
5. **Secondary widgets:** lower-priority info, may be collapsed or tabbed

## Behavioral Rules

- All widgets should show `Skeleton` during data loading, matching the widget's final dimensions.
- Date range filter at the top controls all widgets — changing the range refreshes everything.
- Stat tiles: show the value and what it means. A trend is optional: add one where the reader should judge the change and can act on it, and name what it is compared with. A plain count needs none.
- Tables: show only 5-10 rows on the dashboard. Provide a "View all" link to the full table view.
- Auto-refresh: if data is live, use `Table` live-update capabilities (`pushInsert`, `pushUpdate`). Show a subtle timestamp ("Last updated: 2 min ago").
- Error states: per-widget errors, not a page-level error. Show `Alert` within the `Card` that failed.

## Anti-Patterns

- Do not use full-featured `Table` with all controls (grouping, column reorder, etc.) on the dashboard. Keep it compact.
- Do not add a target, a year before or an arrow that nobody asked for. It turns a count into a verdict.
- Do not mix different Card styles within the same section. Stat tiles should look uniform.
- Do not stack more than 3 vertical sections without scroll anchoring or navigation.
- Do not use `Dialog` for drill-down. Use `Drawer` or navigate to a detail page.
- Do not show raw numbers without context. Always pair a number with a label, and with a line that says what it is part of or compared with where the label does not.

## Related

- Recipe: `dashboard` — complete production-ready code example
- Pattern: `zoned-list` — for a screen that says what needs action now
- Pattern: `settings-page` — for admin dashboards with settings navigation
