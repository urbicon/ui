import { registerHooks } from 'node:module';

/**
 * Lets Node run the generator from its TypeScript sources: `node --import` this file.
 *
 * Node strips the types itself, but resolves a specifier only as written. The sources here
 * leave the extension off, and those of `design-engine` say `.js` for a `.ts` file.
 * The generator needs Node because the TypeScript API does (`extractors/typescript/compiler.ts`).
 */
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith('.')) return nextResolve(specifier, context);
    const base = specifier.replace(/\.js$/, '');
    for (const candidate of [specifier, `${base}.ts`, `${base}/index.ts`]) {
      try {
        return nextResolve(candidate, context);
      } catch (error) {
        if (!NOT_THERE.has(error.code)) throw error;
      }
    }
    return nextResolve(specifier, context);
  }
});

const NOT_THERE = new Set(['ERR_MODULE_NOT_FOUND', 'ERR_UNSUPPORTED_DIR_IMPORT']);
