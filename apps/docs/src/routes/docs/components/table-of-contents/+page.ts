import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';

// The component moved from @urbicon-ui/docs to @urbicon-ui/blocks, and its page with it.
export function load(): never {
  redirect(308, resolve('/blocks/components/table-of-contents'));
}
