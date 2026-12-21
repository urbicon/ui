/**
 * Vitest global setup for `real-project.test.ts`: sv/testing scaffolds its
 * template projects into TEST_DIR, once per run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { setupGlobal } from 'sv/testing';

// The directory name is load-bearing: sv's `findUp` stays inside a project only
// when its path contains `.test-output`. Elsewhere a lookup such as the prettier
// config can resolve — and edit — a file of this monorepo.
const TEST_DIR = path.resolve(import.meta.dirname, '..', '.test-output');

export default setupGlobal({
  TEST_DIR,
  // setupGlobal keeps every template directory that already exists, so without
  // this the templates of an older sv would outlive a devDependency bump.
  pre: async () => fs.rmSync(TEST_DIR, { recursive: true, force: true })
});
