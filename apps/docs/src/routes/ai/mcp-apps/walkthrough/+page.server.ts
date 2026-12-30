import { readGuide } from '#lib/server/guide.js';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () =>
  readGuide('packages', 'mcp-app', 'docs', 'WALKTHROUGH.md');
