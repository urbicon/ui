import { describe, expect, it } from 'vitest';
import type { ComponentInfo, PropInfo } from '../../types';
import { APIDataGenerator } from './APIDataGenerator';

/**
 * A prop's description is what its author wrote, however short, and empty where nobody
 * wrote one: a sentence made up from the prop's name costs a reader's time and an agent's
 * tokens, and for a name like `size` it can contradict the prop.
 */

const prop = (name: string, description: string): PropInfo =>
  ({
    name,
    type: 'string',
    required: false,
    description,
    source: { type: 'direct', name: 'ThingProps' }
  }) as unknown as PropInfo;

const component = (props: PropInfo[]): ComponentInfo =>
  ({
    name: 'Thing',
    packageName: '@urbicon-ui/blocks',
    filePath: '/src/lib/components/Thing/Thing.svelte',
    description: 'A thing.',
    props,
    variants: [],
    examples: [],
    inheritance: []
  }) as unknown as ComponentInfo;

async function describedAs(props: PropInfo[]): Promise<Record<string, string>> {
  const data = await new APIDataGenerator().generate([component(props)]);
  const thing = data.components.Thing;
  if (!thing) throw new Error(`no Thing in ${Object.keys(data.components).join(', ')}`);
  return Object.fromEntries(thing.props.map((p) => [p.name, p.description]));
}

describe('a prop keeps the description its author wrote', () => {
  it('keeps a short one, and makes none up where there is none', async () => {
    const out = await describedAs([
      prop('length', 'Number of cells.'),
      prop('size', 'Icon size.'),
      prop('sprocket', ''),
      prop('variant', '')
    ]);

    expect(out).toEqual({
      length: 'Number of cells.',
      size: 'Icon size.',
      sprocket: '',
      variant: ''
    });
  });
});
