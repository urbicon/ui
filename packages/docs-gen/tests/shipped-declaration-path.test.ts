import { describe, expect, it } from 'vitest';
import { shippedDeclarationPath } from '../src/generators/llm/type-outline';

describe('shippedDeclarationPath', () => {
  it('maps a source file to the declaration its package ships', () => {
    expect(
      shippedDeclarationPath('@urbicon-ui/table', 'packages/table/src/lib/types/tableTypes.ts')
    ).toBe('node_modules/@urbicon-ui/table/dist/types/types/tableTypes.d.ts');
  });

  it('keeps the path of a declaration read from a built sibling', () => {
    expect(
      shippedDeclarationPath(
        '@urbicon-ui/blocks',
        'packages/blocks/dist/types/primitives/Badge/index.d.ts'
      )
    ).toBe('node_modules/@urbicon-ui/blocks/dist/types/primitives/Badge/index.d.ts');
    // `tsc` builds this one, without a `types` folder.
    expect(
      shippedDeclarationPath(
        '@urbicon-ui/shared-types',
        'packages/shared-types/dist/playground.d.ts'
      )
    ).toBe('node_modules/@urbicon-ui/shared-types/dist/playground.d.ts');
  });

  it('has no path for a file the package does not ship', () => {
    expect(shippedDeclarationPath('@urbicon-ui/blocks', 'index.ts')).toBeNull();
    expect(shippedDeclarationPath('@urbicon-ui/blocks', undefined)).toBeNull();
  });
});
