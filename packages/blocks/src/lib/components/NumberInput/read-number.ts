/**
 * An optional sign and exponent around digits, with the separators already
 * sorted out. No two parts can take the same digit (`\d+\.?\d*` could), or a
 * long pasted run of them backtracks quadratically.
 */
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

const SPACING = /[\s'’]/;

/** The integer part without its thousands marks, or `undefined` where they do not add up. */
function ungroup(integer: string, mark: string | RegExp): string | undefined {
  const sign = /^[+-]/.exec(integer)?.[0] ?? '';
  const groups = integer.slice(sign.length).split(mark);
  // `12,34,567` is Indian: only the last group has to hold three digits.
  const adds =
    /^\d{1,3}$/.test(groups[0]) &&
    groups.slice(1).every((group) => /^\d{2,3}$/.test(group)) &&
    groups[groups.length - 1].length === 3;
  return adds ? sign + groups.join('') : undefined;
}

/**
 * Reads the text of a number field: the number it spells, `null` for an empty
 * field, `undefined` for text that spells none.
 *
 * One separator, `.` or `,`, is the decimal one, whatever the digits behind it:
 * the field shows its own numbers that way (`1.234`), and has no locale to read
 * `1.234` as a thousand. With both in the text the last one is, and the other
 * groups; one that repeats groups too, as spaces and apostrophes do. Groups that
 * do not add up (`1.23,45`) make the text unreadable rather than a guess.
 *
 * What follows the last digit is a unit (`85 m²`, `5 €`) and is left out. A
 * minus there is none: bookkeeping writes `5-` for minus five. `5,-` is a price.
 */
export function readNumber(raw: string): number | null | undefined {
  // `Intl` writes the sign as U+2212 in `sv`, `nb`, `fi` and others.
  const text = raw.replaceAll('\u2212', '-').trim();
  if (text === '') return null;

  let end = text.search(/\d\D*$/) + 1;
  if (end === 0 || /^\s*-/.test(text.slice(end))) return undefined;
  // Still being typed: `1.234,` is a thousand once the comma is there.
  if (text[end] === '.' || text[end] === ',') end++;
  const body = text.slice(0, end);

  const marks = body.replace(/[^.,]/g, '');
  const last = marks[marks.length - 1];
  // The last mark is the decimal one unless the same one stands in front of it.
  const decimal = marks.indexOf(last) === marks.length - 1 ? body.lastIndexOf(last) : -1;
  const group = decimal === -1 ? last : marks.length > 1 ? marks[0] : undefined;

  let integer: string | undefined = decimal === -1 ? body : body.slice(0, decimal);
  if (group) integer = ungroup(integer, group);
  else if (SPACING.test(integer)) integer = ungroup(integer, SPACING);
  if (integer === undefined) return undefined;

  const digits = decimal === -1 ? integer : `${integer}.${body.slice(decimal + 1)}`;
  const number = NUMBER.test(digits) ? Number(digits) : Number.NaN;
  return Number.isFinite(number) ? number : undefined;
}
