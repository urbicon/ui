import { describe, expect, it } from 'vitest';
import { writtenTypes } from '../src/generators/llm/written-types';

/** Which types a caller writes values of, and which reach it through a callback or a snippet. */

const DEFINITIONS = new Map([
  ['Column', 'interface Column { id: string; width?: Size; format?: (cell: Cell) => Label }'],
  ['Size', "type Size = 'sm' | 'md'"],
  ['Cell', 'interface Cell { row: Row }'],
  ['Row', 'interface Row { id: string }'],
  ['Label', 'interface Label { text: string }'],
  [
    'Context',
    'interface Context { rows: Row[]; sortBy(rule: Rule): Sorted; pick: (id: Id) => void }'
  ],
  ['Rule', 'interface Rule { by: string }'],
  ['Sorted', 'interface Sorted { rows: Row[] }'],
  ['Id', 'type Id = string'],
  ['Handler', 'type Handler = (context: Context) => void'],
  ['Unrelated', 'interface Unrelated { a: string }']
]);
const written = (...cells: string[]) => [...writtenTypes(cells, DEFINITIONS)].sort();

describe('writtenTypes', () => {
  it('follows a value through its members, and what a callback returns', () => {
    expect(written('Column[]')).toEqual(['Column', 'Label', 'Size']);
  });

  it('leaves out what a callback, a snippet or a component is given', () => {
    expect(written('(cell: Cell) => void')).toEqual([]);
    expect(written('Snippet<[Cell, string]>')).toEqual([]);
    expect(written('Component<Cell>')).toEqual([]);
  });

  it('counts what a caller passes to a method it was given', () => {
    expect(written('Handler')).toEqual(['Handler', 'Id', 'Rule']);
    expect(written('Snippet<[Context]>')).toEqual(['Id', 'Rule']);
  });

  it('counts a type that is both written and received', () => {
    expect(written('(cell: Cell) => void', 'Row[]')).toEqual(['Row']);
  });

  it('does not read a name in a comment or a string', () => {
    expect(written("'Row' /* Cell */ | null")).toEqual([]);
  });
});
