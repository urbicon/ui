import { describe, expect, it } from 'vitest';
import { readNumber } from './read-number';

describe('readNumber', () => {
  it.each([
    ['5', 5],
    ['-5', -5],
    ['+5', 5],
    ['0', 0],
    ['007', 7],
    ['1.5', 1.5],
    ['1,5', 1.5],
    ['1.', 1],
    ['1,', 1],
    ['.5', 0.5],
    ['-,5', -0.5],
    [' 12 ', 12],
    ['1e5', 1e5],
    ['1.5e-3', 0.0015]
  ])('reads a plain number: %s', (text, number) => {
    expect(readNumber(text)).toBe(number);
  });

  it.each([
    ['1.234,50', 1234.5],
    ['1,234.50', 1234.5],
    ['1.234.567,89', 1234567.89],
    ['1,234,567.89', 1234567.89],
    ['1.234.567', 1234567],
    ['1,234,567', 1234567],
    ['12,34,567.5', 1234567.5],
    ['1 234,50', 1234.5],
    ['1\u00a0234,50', 1234.5],
    ['1\u202f234\u202f567', 1234567],
    ["1'234.50", 1234.5],
    ['1’234.50', 1234.5],
    ['-1.234,50', -1234.5],
    ['1.234,', 1234]
  ])('takes grouping out of the number: %s', (text, number) => {
    expect(readNumber(text)).toBe(number);
  });

  it('takes one separator for the decimal one, whatever follows it', () => {
    expect(readNumber('1.234')).toBe(1.234);
    expect(readNumber('1,234')).toBe(1.234);
  });

  it('reads the minus sign Intl writes', () => {
    for (const locale of ['sv', 'nb', 'fi', 'lt', 'de', 'en']) {
      expect(readNumber(new Intl.NumberFormat(locale).format(-5))).toBe(-5);
    }
  });

  it.each([
    ['85 m²', 85],
    ['5 €', 5],
    ['50%', 50],
    ['12abc', 12],
    ['1.234,50 €', 1234.5],
    ['5,-', 5]
  ])('leaves a unit behind the number out: %s', (text, number) => {
    expect(readNumber(text)).toBe(number);
  });

  it.each(['', ' ', '\u00a0'])('reads an empty field as null: "%s"', (text) => {
    expect(readNumber(text)).toBeNull();
  });

  it.each([
    '-',
    '.',
    ',',
    '-.',
    'abc',
    'e5',
    '€ 5',
    '--5',
    '5-3',
    '5-',
    '1.234,50 -',
    '5\u2212',
    '12a5',
    '1.23,45',
    '1,23.456,7',
    '1.2.3',
    '1.2345,6',
    '12 34',
    '1 234 5',
    '1.234 567,8',
    '1,5.3,2',
    '0x10',
    '1e999',
    'Infinity',
    'NaN'
  ])('calls text that spells no number unreadable: %s', (text) => {
    expect(readNumber(text)).toBeUndefined();
  });
});

describe('readNumber (long text)', () => {
  it('reads pasted text in linear time', () => {
    const start = performance.now();
    for (const filler of ['.', ',', ' ', '1', '.1', '1 ', '-', 'e1']) {
      readNumber(`1${filler.repeat(100_000)}x`);
      readNumber(`1${filler.repeat(100_000)}x1`);
    }
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
