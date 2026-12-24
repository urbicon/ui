import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTypeahead, typesCharacter } from './typeahead';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const FRUIT = ['Apple', 'Banana', 'Mango', 'Äpfel', 'Melon', 'New Orleans', 'Mirabelle'];

/** Types `keys` one after another, each from where the last one landed. */
function type(keys: string, { labels = FRUIT, from = -1, locale = 'en', pause = 0 } = {}) {
  const search = createTypeahead();
  let at = from;
  const landed: (string | undefined)[] = [];
  for (const key of keys) {
    const found = search.find(key, labels, at, locale);
    if (found >= 0) at = found;
    landed.push(labels[found]);
    vi.advanceTimersByTime(pause);
  }
  return landed;
}

describe('typeahead', () => {
  it('spells a prefix with letters in quick succession', () => {
    expect(type('mel')).toEqual(['Mango', 'Melon', 'Melon']);
  });

  it('starts over after a pause', () => {
    expect(type('mb', { pause: 900 })).toEqual(['Mango', undefined]);
    expect(type('mb', { pause: 1100 })).toEqual(['Mango', 'Banana']);
  });

  it('goes on to the next match with the same letter, around the end', () => {
    expect(type('mmmm')).toEqual(['Mango', 'Melon', 'Mirabelle', 'Mango']);
  });

  it('starts behind the row the cursor is on, and stays there while the prefix still fits', () => {
    expect(type('m', { from: 2 })).toEqual(['Melon']);
    expect(type('me', { from: 2 })).toEqual(['Melon', 'Melon']);
  });

  it('takes a space as part of the prefix', () => {
    expect(type('new o')).toEqual(Array(5).fill('New Orleans'));
  });

  it('ignores case and accents, but prefers a label with an accent that was typed', () => {
    expect(type('Ä')).toEqual(['Äpfel']);
    expect(type('a', { from: 0 })).toEqual(['Äpfel']);
    expect(type('é', { labels: ['Berlin', 'Essen'] })).toEqual(['Essen']);
    // The same letter as a combining mark.
    expect(type('Ä'.normalize('NFC'), { labels: ['Äpfel'.normalize('NFD')] })).toHaveLength(1);
    expect(type('ä', { labels: ['Apfel', 'Äpfel'.normalize('NFD')] })[0]?.normalize()).toBe(
      'Äpfel'
    );
  });

  it('keeps letters apart that the locale counts as two', () => {
    expect(type('a', { labels: ['Örebro', 'Ängelholm'], locale: 'sv' })).toEqual([undefined]);
    expect(type('a', { labels: ['Örebro', 'Ängelholm'], locale: 'de' })).toEqual(['Ängelholm']);
  });

  it('is running until the pause is over or it is reset', () => {
    const search = createTypeahead();
    expect(search.running).toBe(false);
    search.find('m', FRUIT, -1, 'en');
    expect(search.running).toBe(true);
    vi.advanceTimersByTime(1100);
    expect(search.running).toBe(false);
    search.find('m', FRUIT, -1, 'en');
    search.reset();
    expect(search.running).toBe(false);
  });
});

describe('typesCharacter', () => {
  const event = (key: string, modifiers: string[] = []) =>
    ({
      key,
      metaKey: modifiers.includes('Meta'),
      ctrlKey: modifiers.includes('Control'),
      altKey: modifiers.includes('Alt'),
      getModifierState: (name: string) => modifiers.includes(name)
    }) as KeyboardEvent;

  it('is a character without a shortcut modifier', () => {
    expect(['a', 'Ä', ' ', '4'].map((key) => typesCharacter(event(key)))).toEqual(
      Array(4).fill(true)
    );
    expect(['Enter', 'Dead', 'F4', 'Tab'].map((key) => typesCharacter(event(key)))).toEqual(
      Array(4).fill(false)
    );
    for (const modifier of ['Meta', 'Control', 'Alt']) {
      expect(typesCharacter(event('a', [modifier]))).toBe(false);
    }
  });

  it('is a character under AltGr, which Windows reports as Ctrl+Alt', () => {
    expect(typesCharacter(event('ł', ['Control', 'Alt', 'AltGraph']))).toBe(true);
  });
});
