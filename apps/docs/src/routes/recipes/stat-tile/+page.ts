import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';

// The recipe became a component, and its page the component's.
export function load(): never {
  redirect(308, resolve('/blocks/components/stat-tile'));
}
