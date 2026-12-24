import type { HTMLAttributes } from 'svelte/elements';

/**
 * @summary A notice.
 * @description Notices, stacked in one corner by the component that shows them.
 * @tag feedback
 */
export interface NoticeProps extends HTMLAttributes<HTMLDivElement> {
  /** Where the stack sits. */
  corner?: 'top' | 'bottom';
}

export { default as Noticer } from './Noticer.svelte';
