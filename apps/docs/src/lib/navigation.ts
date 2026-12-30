import { type AppTranslationKey, useAppI18n } from '#lib/i18n/index.js';
import { resolve } from '$app/paths';

/**
 * Route id accepted by SvelteKit's `resolve()` — typing `href` against it
 * makes every nav entry fail loud at check time when a route is renamed or
 * misspelled, instead of 404ing at runtime.
 */
export type NavHref = Parameters<typeof resolve>[0];

/**
 * `resolve()` for nav entries. Validity is already enforced by the NavHref
 * type above; the cast only bridges resolve()'s per-route overloads, which
 * reject the (valid) union type.
 *
 * CAVEAT: this assumes every nav href is a STATIC route (true today — the
 * docs app has no dynamic segments). A dynamic route id (`/foo/[id]`) would
 * type-check as NavHref but needs resolve()'s second `params` argument,
 * which this helper never passes — add a params-aware overload before
 * putting a dynamic route into the nav.
 */
export function resolveNav(href: NavHref): string {
  return (resolve as (route: string) => string)(href);
}

export type NavItem = {
  name: string;
  /**
   * Typed against the `en` bundle's deep keys — a typo'd or removed key now
   * fails `check` instead of silently rendering the English `name` fallback
   * (which is how the Auth nav groups sat un-localized until 2026-07-14).
   */
  nameKey?: AppTranslationKey;
  href?: NavHref;
  children?: NavItem[];
  group?: boolean;
  /**
   * Excluded from the prev/next reading chain (and, for a group, so are its
   * children) while still shown in the sidebar. Set on jump-in / index / landing
   * surfaces that render their own bespoke layout instead of `DocsLayout` — home,
   * the recipes cookbook, the icons gallery, the AI/DX page, changelog.
   * Those pages carry no page-nav, so keeping them out of the chain is what stops
   * a neighbouring page's next/prev from pointing at a dead end.
   */
  standalone?: boolean;
};

/**
 * Context hook returning a nav-label resolver bound to the active app locale.
 * Call during component init: `const navLabel = useNavLabel();` then
 * `navLabel(item)`. (A free function can't read the i18n context, so the resolver
 * is created from the hook and closed over by the consuming component.)
 */
export function useNavLabel(): (item: NavItem) => string {
  const t = useAppI18n();
  return (item: NavItem) => (item.nameKey ? t(item.nameKey) : item.name);
}

/**
 * Launch switch: routes listed here are drafts — hidden from every navigation
 * surface (sidebar, command palette, prev/next, the /blocks register), because
 * they all derive from the pruned `navigationItems` export below. Each draft
 * page must ALSO opt out of the static build via `export const prerender =
 * false` in its `+page.ts` (same pattern as `test-fixtures/`), so the route
 * disappears from the published site but stays reachable in dev for rework.
 * Re-publishing = remove the entry here + delete the prerender override; the
 * other way a draft ends is deleting the page and its entry.
 */
export const DRAFT_ROUTES: ReadonlySet<NavHref> = new Set<NavHref>([]);

/** Drop draft entries (and any group left empty by the pruning). */
function pruneDrafts(items: NavItem[]): NavItem[] {
  return items
    .filter((item) => !(item.href && DRAFT_ROUTES.has(item.href)))
    .map((item) => (item.children ? { ...item, children: pruneDrafts(item.children) } : item))
    .filter((item) => !(item.group && item.children && item.children.length === 0));
}

const allNavigationItems: NavItem[] = [
  { name: 'Overview', nameKey: 'nav.overview', href: '/', standalone: true },
  {
    name: 'Getting Started',
    nameKey: 'nav.gettingStarted',
    href: '/getting-started',
    standalone: true
  },
  {
    name: 'AI & DX',
    nameKey: 'nav.aiDx',
    href: '/ai',
    standalone: true,
    children: [
      { name: 'MCP App walkthrough', href: '/ai/mcp-apps/walkthrough', standalone: true },
      { name: 'MCP App reference', href: '/ai/mcp-apps/reference', standalone: true }
    ]
  },
  {
    name: 'Blocks',
    nameKey: 'nav.blocks',
    href: '/blocks',
    children: [
      {
        name: 'Form',
        nameKey: 'nav.groups.form',
        group: true,
        children: [
          { name: 'Checkbox', href: '/blocks/primitives/checkbox' },
          { name: 'Combobox', href: '/blocks/primitives/combobox' },
          { name: 'CurrencyInput', href: '/blocks/components/currency-input' },
          { name: 'DatePicker', href: '/blocks/components/date-picker' },
          { name: 'DateRangePicker', href: '/blocks/components/date-range-picker' },
          { name: 'FileUpload', href: '/blocks/components/file-upload' },
          { name: 'FormField', href: '/blocks/primitives/form-field' },
          { name: 'Input', href: '/blocks/primitives/input' },
          { name: 'NumberInput', href: '/blocks/components/number-input' },
          { name: 'PinInput', href: '/blocks/components/pin-input' },
          { name: 'RadioGroup', href: '/blocks/primitives/radio-group' },
          { name: 'Select', href: '/blocks/primitives/select' },
          { name: 'Slider', href: '/blocks/primitives/slider' },
          { name: 'Textarea', href: '/blocks/primitives/textarea' },
          { name: 'TimeInput', href: '/blocks/components/time-input' },
          { name: 'Toggle', href: '/blocks/primitives/toggle' }
        ]
      },
      {
        name: 'Actions',
        nameKey: 'nav.groups.actions',
        group: true,
        children: [
          { name: 'Button', href: '/blocks/primitives/button' },
          { name: 'ButtonGroup', href: '/blocks/primitives/button-group' },
          { name: 'CommandPalette', href: '/blocks/components/command-palette' },
          { name: 'CopyButton', href: '/blocks/components/copy-button' },
          { name: 'LocaleSwitcher', href: '/blocks/components/locale-switcher' },
          { name: 'Menu', href: '/blocks/primitives/menu' },
          { name: 'ThemeSwitcher', href: '/blocks/components/theme-switcher' },
          { name: 'Toolbar', href: '/blocks/primitives/toolbar' }
        ]
      },
      {
        name: 'Overlay',
        nameKey: 'nav.groups.overlay',
        group: true,
        children: [
          { name: 'ConfirmDialog', href: '/blocks/primitives/confirm-dialog' },
          { name: 'Dialog', href: '/blocks/primitives/dialog' },
          { name: 'Drawer', href: '/blocks/primitives/drawer' },
          { name: 'Guide', href: '/blocks/components/guide' },
          { name: 'Popover', href: '/blocks/primitives/popover' }
        ]
      },
      {
        name: 'Feedback',
        nameKey: 'nav.groups.feedback',
        group: true,
        children: [
          { name: 'Alert', href: '/blocks/primitives/alert' },
          { name: 'Badge', href: '/blocks/primitives/badge' },
          { name: 'EmptyState', href: '/blocks/components/empty-state' },
          { name: 'Progress', href: '/blocks/primitives/progress' },
          { name: 'Skeleton', href: '/blocks/primitives/skeleton' },
          { name: 'Spinner', href: '/blocks/primitives/spinner' },
          { name: 'Toast', href: '/blocks/primitives/toast' }
        ]
      },
      {
        name: 'Layout',
        nameKey: 'nav.groups.layout',
        group: true,
        children: [
          { name: 'Accordion', href: '/blocks/primitives/accordion' },
          { name: 'Card', href: '/blocks/primitives/card' },
          { name: 'Collapsible', href: '/blocks/primitives/collapsible' },
          { name: 'Scroller', href: '/blocks/primitives/scroller' },
          { name: 'Separator', href: '/blocks/primitives/separator' },
          { name: 'Sidebar', href: '/blocks/primitives/sidebar' },
          { name: 'SidebarLayout', href: '/blocks/components/sidebar-layout' },
          { name: 'SplitPane', href: '/blocks/primitives/split-pane' }
        ]
      },
      {
        name: 'Navigation',
        nameKey: 'nav.groups.navigation',
        group: true,
        children: [
          { name: 'Breadcrumb', href: '/blocks/primitives/breadcrumb' },
          { name: 'JourneyTimeline', href: '/blocks/primitives/journey-timeline' },
          { name: 'Link', href: '/blocks/primitives/link' },
          { name: 'Pagination', href: '/blocks/primitives/pagination' },
          { name: 'SegmentGroup', href: '/blocks/primitives/segment-group' },
          { name: 'Stepper', href: '/blocks/primitives/stepper' },
          { name: 'Tab', href: '/blocks/primitives/tab' },
          { name: 'TableOfContents', href: '/blocks/components/table-of-contents' }
        ]
      },
      {
        name: 'Display',
        nameKey: 'nav.groups.display',
        group: true,
        children: [
          { name: 'AreaChart', href: '/blocks/components/area-chart' },
          { name: 'Avatar', href: '/blocks/primitives/avatar' },
          { name: 'AvatarGroup', href: '/blocks/components/avatar-group' },
          { name: 'BarChart', href: '/blocks/components/bar-chart' },
          { name: 'Calendar', href: '/blocks/components/calendar' },
          { name: 'ChartFrame', href: '/blocks/components/chart-frame' },
          { name: 'CompositionBar', href: '/blocks/components/composition-bar' },
          { name: 'DonutChart', href: '/blocks/components/donut-chart' },
          { name: 'Kbd', href: '/blocks/primitives/kbd' },
          { name: 'SpecTable', href: '/blocks/primitives/spec-table' },
          { name: 'LineChart', href: '/blocks/components/line-chart' },
          { name: 'Planner', href: '/blocks/components/planner' },
          { name: 'QRCode', href: '/blocks/components/qr-code' },
          { name: 'ResourceTimeline', href: '/blocks/components/resource-timeline' },
          { name: 'Sankey', href: '/blocks/components/sankey' },
          { name: 'Sidenote', href: '/blocks/components/sidenote' },
          { name: 'Sparkline', href: '/blocks/components/sparkline' },
          { name: 'StatTile', href: '/blocks/components/stat-tile' },
          { name: 'Tooltip', href: '/blocks/primitives/tooltip' }
        ]
      },
      {
        name: 'AI',
        nameKey: 'nav.groups.ai',
        group: true,
        children: [
          { name: 'A2UIView', href: '/blocks/components/a2-ui-view' },
          { name: 'Chat', href: '/blocks/components/chat' },
          { name: 'ChatMessage', href: '/blocks/components/chat-message' },
          { name: 'ChatMessageList', href: '/blocks/components/chat-message-list' },
          { name: 'CitationChip', href: '/blocks/components/citation-chip' },
          { name: 'CodeBlock', href: '/blocks/components/code-block' },
          { name: 'PromptInput', href: '/blocks/components/prompt-input' },
          { name: 'ReasoningDisclosure', href: '/blocks/components/reasoning-disclosure' },
          { name: 'StreamingMarkdown', href: '/blocks/components/streaming-markdown' },
          { name: 'ToolCallCard', href: '/blocks/components/tool-call-card' }
        ]
      }
    ]
  },
  {
    name: 'Table',
    nameKey: 'nav.table',
    href: '/table/table',
    children: [
      {
        name: 'Column Configuration',
        nameKey: 'nav.tableColumnConfig',
        href: '/table/column-config'
      },
      { name: 'Filtering & Search', nameKey: 'nav.tableFiltering', href: '/table/filtering' },
      {
        name: 'Sorting, Grouping & Summaries',
        nameKey: 'nav.tableSortingGrouping',
        href: '/table/sorting-grouping'
      },
      { name: 'Row Selection', nameKey: 'nav.tableSelection', href: '/table/selection' },
      {
        name: 'Expandable Rows',
        nameKey: 'nav.tableExpandableRows',
        href: '/table/expandable-rows'
      },
      { name: 'Custom Cells', nameKey: 'nav.tableCustomCells', href: '/table/custom-cells' },
      { name: 'Column Reorder', nameKey: 'nav.tableColumnReorder', href: '/table/column-reorder' },
      {
        name: 'Virtual Scrolling',
        nameKey: 'nav.tableVirtualScrolling',
        href: '/table/virtual-scrolling'
      },
      {
        name: 'Client Processing',
        nameKey: 'nav.tableClientProcessing',
        href: '/table/client-processing'
      },
      {
        name: 'Server Processing',
        nameKey: 'nav.tableServerProcessing',
        href: '/table/server-processing'
      },
      { name: 'Query Function', nameKey: 'nav.tableQuery', href: '/table/query' },
      { name: 'URL State', nameKey: 'nav.tableUrlState', href: '/table/url-state' },
      { name: 'Live Updates', nameKey: 'nav.tableLiveUpdates', href: '/table/live-updates' },
      {
        name: 'Sticky Pinning',
        nameKey: 'nav.tableStickyPinning',
        href: '/table/sticky-pinning'
      },
      {
        name: 'Customization',
        nameKey: 'nav.tableCustomization',
        href: '/table/customization'
      },
      {
        name: 'Accessibility',
        nameKey: 'nav.tableAccessibility',
        href: '/table/accessibility'
      }
    ]
  },
  {
    name: 'Auth',
    nameKey: 'nav.auth',
    href: '/auth',
    children: [
      { name: 'Reference (AUTH.md)', href: '/auth/guide', standalone: true },
      {
        name: 'Pages',
        nameKey: 'nav.groups.pages',
        group: true,
        children: [
          { name: 'LoginPage', href: '/auth/components/login-page' },
          { name: 'RegisterPage', href: '/auth/components/register-page' },
          { name: 'ForgotPasswordPage', href: '/auth/components/forgot-password-page' },
          { name: 'ResetPasswordPage', href: '/auth/components/reset-password-page' },
          { name: 'VerifyEmailPage', href: '/auth/components/verify-email-page' }
        ]
      },
      {
        name: 'Management',
        nameKey: 'nav.groups.management',
        group: true,
        children: [
          { name: 'InvitationManager', href: '/auth/components/invitation-manager' },
          { name: 'PasskeyManager', href: '/auth/components/passkey-manager' },
          { name: 'AccountSettings', href: '/auth/components/account-settings' },
          { name: 'SessionManager', href: '/auth/components/session-manager' },
          { name: 'TwoFactorManager', href: '/auth/components/two-factor-manager' }
        ]
      },
      {
        name: 'Notifications',
        nameKey: 'nav.groups.notifications',
        group: true,
        children: [
          { name: 'NotificationCenter', href: '/auth/components/notification-center' },
          { name: 'NotificationBadge', href: '/auth/components/notification-badge' },
          { name: 'NotificationListener', href: '/auth/components/notification-listener' },
          { name: 'PushPermissionPrompt', href: '/auth/components/push-permission-prompt' }
        ]
      }
    ]
  },
  {
    name: 'Localization',
    nameKey: 'nav.i18n',
    href: '/i18n',
    children: [
      { name: 'Provider & SSR', nameKey: 'nav.i18nProvider', href: '/i18n/provider' },
      {
        name: 'Package Integration',
        nameKey: 'nav.i18nPackages',
        href: '/i18n/package-integration'
      },
      { name: 'Type Safety', nameKey: 'nav.i18nTypedKeys', href: '/i18n/typed-keys' },
      { name: 'Formatting & Plurals', nameKey: 'nav.i18nFormatting', href: '/i18n/formatting' },
      { name: 'Lazy Loading', nameKey: 'nav.i18nLazyLoading', href: '/i18n/lazy-loading' },
      { name: 'Locale Routing', nameKey: 'nav.i18nRouting', href: '/i18n/routing' },
      { name: 'Auditing & Quality', nameKey: 'nav.i18nAuditing', href: '/i18n/auditing' }
    ]
  },
  {
    name: 'Icons',
    nameKey: 'nav.icons',
    href: '/icons',
    standalone: true
  },
  {
    name: 'Customization',
    nameKey: 'nav.customization',
    href: '/customization',
    // Ordered as a reading path, not alphabetically: brand the library
    // (Themes → Theme Builder), restyle components (BlocksProvider), look
    // things up (Token Reference → Radius Tiers), hand off to design (Figma
    // Export), then the docs site's own theme as a worked case study last.
    children: [
      { name: 'Themes', nameKey: 'nav.themes', href: '/customization/themes' },
      {
        name: 'Theme Builder',
        nameKey: 'nav.themeBuilder',
        href: '/customization/theme-builder'
      },
      {
        name: 'BlocksProvider',
        nameKey: 'nav.blocksProvider',
        href: '/customization/blocks-provider'
      },
      { name: 'Token Reference', nameKey: 'nav.tokenReference', href: '/customization/tokens' },
      { name: 'Radius Tiers', nameKey: 'nav.radiusTiers', href: '/customization/tier-system' },
      { name: 'Figma Export', nameKey: 'nav.figmaExport', href: '/customization/figma-tokens' },
      {
        name: 'Color Rooms',
        nameKey: 'nav.roomsTheme',
        href: '/customization/rooms-theme'
      }
    ]
  },
  {
    name: 'Recipes',
    nameKey: 'nav.recipes',
    href: '/recipes',
    standalone: true,
    children: [
      { name: 'Agent-generated UI (A2UI)', href: '/recipes/a2ui-agent-ui' },
      { name: 'AI Chat', href: '/recipes/ai-chat' },
      { name: 'Clickable Card', href: '/recipes/clickable-card' },
      { name: 'Dashboard', nameKey: 'nav.dashboard', href: '/recipes/dashboard' },
      { name: 'Decision Tree Wizard', href: '/recipes/decision-tree-wizard' },
      { name: 'Filter Sidebar', href: '/recipes/filter-sidebar' },
      { name: 'Help Tooltip', href: '/recipes/help-tooltip' },
      { name: 'Invitation-Gated Registration', href: '/recipes/auth-invitation-register' },
      { name: 'Login Form', nameKey: 'nav.loginForm', href: '/recipes/login' },
      { name: 'Meal Planner', href: '/recipes/meal-planner' },
      { name: 'Multi-Step Wizard', nameKey: 'nav.wizard', href: '/recipes/wizard' },
      {
        name: 'Notification Center',
        nameKey: 'nav.notificationCenter',
        href: '/recipes/notification-center'
      },
      { name: 'Onboarding Flow', href: '/recipes/onboarding-flow' },
      { name: 'Page Header', href: '/recipes/page-header' },
      { name: 'Passkey Login', href: '/recipes/auth-passkey-login' },
      { name: 'Password Reset Flow', href: '/recipes/auth-password-reset' },
      { name: 'Pricing Cards', nameKey: 'nav.pricingCards', href: '/recipes/pricing' },
      { name: 'Range Hint Input', href: '/recipes/range-hint-input' },
      { name: 'Settings Page', nameKey: 'nav.settingsPage', href: '/recipes/settings' },
      { name: 'Table with Detail Panel', href: '/recipes/table-detail' },
      { name: 'Trace Drawer', href: '/recipes/trace-drawer' },
      { name: 'Unsaved Changes Guard', href: '/recipes/unsaved-changes-guard' }
    ]
  },
  {
    name: 'Doc Components',
    nameKey: 'nav.docComponents',
    href: '/docs',
    children: [
      {
        name: 'API Reference',
        nameKey: 'nav.apiReference',
        href: '/docs/components/api-reference'
      },
      { name: 'Code Example', nameKey: 'nav.codeExample', href: '/docs/components/code-example' },
      { name: 'Code Panel', nameKey: 'nav.codePanel', href: '/docs/components/code-panel' },
      { name: 'Docs Layout', nameKey: 'nav.docsLayout', href: '/docs/components/docs-layout' },
      { name: 'Info Card', nameKey: 'nav.infoCard', href: '/docs/components/info-card' },
      { name: 'Note List', nameKey: 'nav.noteList', href: '/docs/components/note-list' },
      {
        name: 'Playground Configurator',
        nameKey: 'nav.playgroundConfigurator',
        href: '/docs/components/playground-configurator'
      },
      { name: 'Section', nameKey: 'nav.section', href: '/docs/components/section' },
      {
        name: 'Types Reference',
        nameKey: 'nav.typesReference',
        href: '/docs/components/types-reference'
      }
    ]
  },
  { name: 'Changelog', nameKey: 'nav.changelog', href: '/changelog', standalone: true }
];

export const navigationItems: NavItem[] = pruneDrafts(allNavigationItems);

/**
 * The components documented under /blocks — one page each, so the Guide's
 * nine surfaces count once. This is the number the site gives for the set:
 * the specimen book's header and the landing both read it from here.
 */
export const BLOCKS_COMPONENT_COUNT = (
  navigationItems.find((item) => item.href === '/blocks')?.children ?? []
).reduce((n, group) => n + (group.children?.length ?? 0), 0);

export type { NavItem as NavigationItem };
