/**
 * Source-scanner entry: dispatch by extension to the Svelte or script scan, and
 * a multi-file helper that merges per-file scans while surfacing (never
 * swallowing) files that failed to parse.
 */

import { mergeScans } from './recognize';
import { scanScript, scanSvelte } from './svelte-walker';
import type { ScanOptions, UsageScan } from './types';

const SCRIPT_FILE = /\.[cm]?[jt]s$/;

/**
 * Scan one source's text for translation-key usage. Reads `.svelte` and
 * `.ts`/`.js` (with their `.m`/`.c` forms); anything else — JSX included, which
 * the Svelte parser does not read — rejects instead of scanning as something else.
 */
export async function scanSource(
  code: string,
  file: string,
  options: ScanOptions = {}
): Promise<UsageScan> {
  if (file.endsWith('.svelte')) return scanSvelte(code, file, options);
  if (SCRIPT_FILE.test(file)) return scanScript(code, file, options);
  throw new Error(`cannot scan ${file}: the scanner reads .svelte, .ts and .js sources, not JSX`);
}

export interface ScanSourcesResult {
  scan: UsageScan;
  /**
   * Files that could not be scanned — reported, not silently dropped. `line` is
   * the 1-based line a parse error points at, when the parser names one.
   */
  errors: Array<{ file: string; line?: number; message: string }>;
}

/** The line a `svelte/compiler` CompileError points at (`error.start.line`). */
function errorLine(error: unknown): number | undefined {
  const line = (error as { start?: { line?: unknown } } | null)?.start?.line;
  return typeof line === 'number' ? line : undefined;
}

/** Scan many sources concurrently and merge them; scan failures become `errors`. */
export async function scanSources(
  files: Array<{ file: string; code: string }>,
  options: ScanOptions = {}
): Promise<ScanSourcesResult> {
  const errors: ScanSourcesResult['errors'] = [];
  const scans: UsageScan[] = [];
  await Promise.all(
    files.map(async ({ file, code }) => {
      try {
        scans.push(await scanSource(code, file, options));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const line = errorLine(error);
        errors.push(line === undefined ? { file, message } : { file, line, message });
      }
    })
  );
  return { scan: mergeScans(scans), errors };
}
