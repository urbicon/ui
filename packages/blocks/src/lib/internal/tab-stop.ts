import { isScrollStop } from './scroll-stop';

/**
 * Whether `el` is a control, as opposed to a box that is a Tab stop only
 * because it scrolls. The answer is the browser's: `tabIndex` is 0 for
 * everything that is a Tab stop by default. An editing host is the exception,
 * it reports -1. What is disabled, hidden or inert passes too, and shows by
 * refusing `focus()`.
 */
export function isTabStop(el: HTMLElement): boolean {
  if (isScrollStop(el)) return false;
  return el.tabIndex >= 0 || el.matches('[contenteditable]:not([contenteditable="false"])');
}
