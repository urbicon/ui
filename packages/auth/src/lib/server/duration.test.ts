import { describe, expect, it } from 'vitest';
import { formatDuration, parseDurationSeconds } from './duration.js';

describe('formatDuration', () => {
  it.each([
    ['1h', 'en', '1 hour'],
    ['1h', 'de', '1 Stunde'],
    ['15m', 'en', '15 minutes'],
    ['60m', 'en', '1 hour'],
    ['90m', 'de', '90 Minuten'],
    ['24h', 'en', '1 day'],
    ['36h', 'en', '36 hours'],
    ['2d', 'de', '2 Tage'],
    ['45s', 'en', '45 seconds']
  ])('says %s in %s as %s', (value, locale, words) => {
    expect(formatDuration(parseDurationSeconds(value) * 1000, locale)).toBe(words);
  });
});
