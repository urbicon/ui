import { browser } from '$app/env';

/** Slow in the browser, so that a second change comes while the first is loading. */
export async function slowLoad({ url }: { url: URL }) {
  const loaded = url.search;
  if (browser) await new Promise((resolve) => setTimeout(resolve, 500));
  return { loaded };
}
