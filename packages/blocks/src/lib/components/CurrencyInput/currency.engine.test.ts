import { describe, expect, it } from 'vitest';
import {
  applyEdit,
  type CurrencyMask,
  fractionDigits,
  type TypingRun,
  writtenRange
} from './currency.engine';

// The editing engine has no DOM in it, so the whole mask contract is reachable
// from the node suite: what an edit does to the amount, and where it leaves the
// caret. The caret is the half that used to be untestable — it lived in a
// requestAnimationFrame inside the component — and it is where the two reported
// defects sat: deleting twice from the end walked the caret past the decimal
// separator, and deleting the separator itself multiplied the amount by 100.
//
// `edit()` below is what a browser leaves behind after a keystroke: the text it
// wrote and where it put the caret. Every case is written that way rather than
// "the field now contains X", because the text alone cannot say whether a digit
// was inserted, replaced or deleted.

function mask(locale: string, precision = 2): CurrencyMask {
  const parts = new Intl.NumberFormat(locale).formatToParts(1234567.1);
  const decimal = parts.find((p) => p.type === 'decimal')?.value ?? '.';
  const group = parts.find((p) => p.type === 'group')?.value;
  const written = new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 0
  }).format(1234567890);
  const digits = written.length === 10 ? written[9] + written.slice(0, 9) : '0123456789';
  return {
    precision,
    decimal,
    group,
    digits,
    format: (minor) => {
      const factor = 10 ** precision;
      const total = Math.abs(minor);
      const int = Math.trunc(total / factor).toLocaleString(locale, {
        useGrouping: true,
        maximumFractionDigits: 0
      });
      const fraction = (total % factor)
        .toString()
        .padStart(precision, '0')
        .replace(/[0-9]/g, (d) => digits[Number(d)]);
      const body = precision > 0 ? int + decimal + fraction : int;
      return minor < 0 ? `-${body}` : body;
    }
  };
}

const de = mask('de-DE');
const en = mask('en-US');
const jpy = mask('ja-JP', 0);

/** Backspace at `caret` (the offset *after* the deleted character). */
function backspace(previous: string, caret: number) {
  return { previous, next: previous.slice(0, caret - 1) + previous.slice(caret), caret: caret - 1 };
}

/** Forward-delete of the character at `caret`. */
function del(previous: string, caret: number) {
  return {
    previous,
    next: previous.slice(0, caret) + previous.slice(caret + 1),
    caret,
    deletion: 'forward' as const
  };
}

/** Cut the selection `[from, to)` — a removal that reaches for no neighbour. */
function cut(previous: string, from: number, to: number) {
  return {
    previous,
    next: previous.slice(0, from) + previous.slice(to),
    caret: from,
    deletion: 'exact' as const
  };
}

/** Type `text` at `caret`, replacing the selection `[caret, selectionEnd)`. */
function type(previous: string, caret: number, text: string, selectionEnd = caret) {
  return {
    previous,
    next: previous.slice(0, caret) + text + previous.slice(selectionEnd),
    caret: caret + text.length
  };
}

const at = (result: { display: string; caret: number }) =>
  `${result.display.slice(0, result.caret)}|${result.display.slice(result.caret)}`;

describe('currency.engine — deleting in the fraction', () => {
  it('zeroes the slot it deletes instead of dragging the separator', () => {
    const first = applyEdit(de, backspace('12,34', 5));
    expect(first.value).toBe(1230);
    expect(at(first)).toBe('12,3|0');

    const second = applyEdit(de, backspace(first.display, first.caret));
    expect(second.value).toBe(1200);
    expect(at(second)).toBe('12,|00');
  });

  it('leaves the caret behind the separator after two deletes from the end (#cursor)', () => {
    // The reported defect: from the end of `2.233,00` two backspaces put the
    // caret *in front of* the comma, and no keystroke could put it back behind.
    const first = applyEdit(de, backspace('2.233,00', 8));
    expect(at(first)).toBe('2.233,0|0');

    const second = applyEdit(de, backspace(first.display, first.caret));
    expect(at(second)).toBe('2.233,|00');
    expect(second.value).toBe(223300);
  });

  it('hops the caret over the decimal separator without touching the amount', () => {
    // Deleting the separator would move every cent digit into the integer part
    // — a silent ×100. The keypress moves the caret instead.
    const result = applyEdit(de, backspace('2.233,00', 6));
    expect(result.value).toBe(223300);
    expect(at(result)).toBe('2.233|,00');
  });

  it('hops forward over the decimal separator on Delete', () => {
    const result = applyEdit(de, del('2.233,45', 5));
    expect(result.value).toBe(223345);
    expect(at(result)).toBe('2.233,|45');
  });

  it('deletes the integer digit the caret reaches after the separator', () => {
    const result = applyEdit(de, backspace('2.233,00', 5));
    expect(result.value).toBe(22300);
    expect(at(result)).toBe('223|,00');
  });
});

describe('currency.engine — deleting in the integer part', () => {
  it('closes the gap and re-groups', () => {
    const result = applyEdit(de, backspace('12.345,00', 6));
    expect(result.value).toBe(123400);
    expect(at(result)).toBe('1.234|,00');
  });

  it('takes the neighbouring digit when the keypress lands on a grouping separator', () => {
    // The separator is decoration the next reformat puts back, so a backspace
    // on it has to do something — it takes the digit to its left.
    const back = applyEdit(de, backspace('2.233,00', 2));
    expect(back.value).toBe(23300);
    expect(at(back)).toBe('|233,00');

    // …and Delete takes the one to its right.
    const forward = applyEdit(de, del('2.233,00', 1));
    expect(forward.value).toBe(23300);
    expect(at(forward)).toBe('2|33,00');
  });

  it('empties the field when the last integer digit goes and no cent is left', () => {
    const result = applyEdit(de, backspace('1,00', 1));
    expect(result.value).toBeNull();
    expect(at(result)).toBe('|');
  });

  it('parks the caret behind the zero an emptied integer part leaves behind', () => {
    // The field cannot show *nothing* in front of the separator, so it shows the
    // `0` the amount has. The caret belongs behind it: the next digit typed then
    // replaces the placeholder instead of landing in front of it, which would
    // read as thirty rather than three.
    const emptied = applyEdit(de, backspace('1,56', 1));
    expect(emptied.value).toBe(56);
    expect(at(emptied)).toBe('0|,56');

    const retyped = applyEdit(de, type(emptied.display, emptied.caret, '3'));
    expect(retyped.value).toBe(356);
    expect(at(retyped)).toBe('3|,56');
  });

  it('clears on select-all + delete', () => {
    const result = applyEdit(de, { previous: '1.234,56', next: '', caret: 0 });
    expect(result.value).toBeNull();
    expect(result.display).toBe('');
  });
});

describe('currency.engine — typing', () => {
  it('overwrites the fraction slot the caret sits on', () => {
    const result = applyEdit(de, type('2.233,45', 6, '9'));
    expect(result.value).toBe(223395);
    expect(at(result)).toBe('2.233,9|5');
  });

  it('drops digits past the last fraction slot instead of rounding', () => {
    // `1.999` at precision 2 is 199 minor units — the string-split parse the
    // cents contract rests on, not `round(1.999 * 100)`.
    const result = applyEdit(en, type('', 0, '1.999'));
    expect(result.value).toBe(199);
    expect(at(result)).toBe('1.99|');
  });

  it('inserts into the integer part and carries the caret across a new group', () => {
    const result = applyEdit(de, type('999,00', 3, '9'));
    expect(result.value).toBe(999900);
    expect(at(result)).toBe('9.999|,00');
  });

  it('keeps the caret on the digit it typed, one group further along', () => {
    const result = applyEdit(de, type('2.233,00', 3, '9'));
    expect(result.value).toBe(2293300);
    expect(at(result)).toBe('22.9|33,00');
  });

  it('opens the fraction on an empty integer part as 0', () => {
    const opened = applyEdit(de, type('', 0, ','));
    expect(opened.value).toBe(0);
    expect(at(opened)).toBe('0,|00');

    const filled = applyEdit(de, type(opened.display, opened.caret, '5'));
    expect(filled.value).toBe(50);
    expect(at(filled)).toBe('0,5|0');
  });

  it('keeps a digit typed in front of the same digit', () => {
    // The browser leaves `22.233,00` whether the new `2` went in front of the
    // old one or behind it. Read the far way round, the keystroke disappears:
    // same text, same caret, no digit added.
    const result = applyEdit(de, type('2.233,00', 0, '2'));
    expect(result.value).toBe(2223300);
    expect(at(result)).toBe('2|2.233,00');
  });

  it('keeps the caret moving when a digit replaces its own twin', () => {
    const result = applyEdit(de, type('12,34', 3, '3'));
    expect(result.value).toBe(1234);
    expect(at(result)).toBe('12,3|4');
  });

  it('replaces a selection', () => {
    const result = applyEdit(de, type('1.234,56', 0, '9', 5));
    expect(result.value).toBe(956);
    expect(at(result)).toBe('9|,56');
  });

  it('drops the grouping separators out of a pasted amount', () => {
    const result = applyEdit(de, type('', 0, '1.234,56'));
    expect(result.value).toBe(123456);
    expect(result.display).toBe('1.234,56');
  });

  it('refuses a digit that would push the amount past the safe integer range', () => {
    const full = '9.007.199.254.740,99'; // 900719925474099 minor units
    const result = applyEdit(de, type(full, 15, '9'));
    expect(result.value).toBe(900719925474099);
    expect(result.display).toBe(full);
  });
});

describe('currency.engine — the sign', () => {
  it('keeps a lone minus on screen while it has no digits to sign', () => {
    const result = applyEdit(de, type('', 0, '-'));
    expect(result.value).toBeNull();
    expect(at(result)).toBe('-|');
  });

  it('carries the sign until a non-zero digit can hold it', () => {
    const minus = applyEdit(de, type('', 0, '-'));
    const zero = applyEdit(de, type(minus.display, minus.caret, '0'));
    expect(zero.value).toBe(0);
    expect(at(zero)).toBe('-0|,00');

    const cents = applyEdit(de, type(zero.display, 3, '5'));
    expect(cents.value).toBe(-50);
    expect(at(cents)).toBe('-0,5|0');
  });

  it('flips the sign of a value already on the field', () => {
    const negative = applyEdit(de, type('5,00', 0, '-'));
    expect(negative.value).toBe(-500);
    const positive = applyEdit(de, type(negative.display, 0, '-'));
    expect(positive.value).toBe(500);
  });

  it('ignores a minus typed inside the number', () => {
    const result = applyEdit(de, type('5,00', 1, '-'));
    expect(result.value).toBe(500);
    expect(result.display).toBe('5,00');
  });

  it('drops the sign when the minus itself is deleted', () => {
    const result = applyEdit(de, backspace('-5,00', 1));
    expect(result.value).toBe(500);
    expect(at(result)).toBe('|5,00');
  });
});

describe('currency.engine — precision 0', () => {
  it('has no fraction to edit', () => {
    const typed = applyEdit(jpy, type('', 0, '15000'));
    expect(typed.value).toBe(15000);
    expect(typed.display).toBe('15,000');

    const deleted = applyEdit(jpy, backspace(typed.display, typed.caret));
    expect(deleted.value).toBe(1500);
    expect(at(deleted)).toBe('1,500|');
  });

  it('ignores a typed decimal separator', () => {
    const result = applyEdit(jpy, type('15,000', 6, '.'));
    expect(result.value).toBe(15000);
    expect(result.display).toBe('15,000');
  });
});

describe('fractionDigits', () => {
  it('normalises what a consumer can pass as precision', () => {
    expect(fractionDigits(2)).toBe(2);
    expect(fractionDigits(0)).toBe(0);
    expect(fractionDigits(-3)).toBe(0);
    expect(fractionDigits(2.7)).toBe(2);
    expect(fractionDigits(Number.NaN)).toBe(0);
  });
});

describe('currency.engine — edits the caret does not sit at the end of', () => {
  // A keystroke leaves the caret behind what it typed, and the mask reads the
  // edit that way. A drop, an autofill and a composition commit do not, and
  // reading those the same way invents digits or reverts the write outright —
  // so the reading is checked against the text and falls back when it fails.

  it('reads text dropped in front of the caret', () => {
    // Chrome selects the dropped run, leaving selectionStart at the drop point.
    const result = applyEdit(de, { previous: '1,00', next: '199,00', caret: 1 });
    expect(result.value).toBe(19900);
    expect(result.display).toBe('199,00');
  });

  it('keeps an autofill that lands with the caret at the start', () => {
    const result = applyEdit(de, { previous: '1,00', next: '2.500,00', caret: 0 });
    expect(result.value).toBe(250000);
    expect(result.display).toBe('2.500,00');
  });

  it('keeps a composition commit whose caret trails the committed text', () => {
    const result = applyEdit(de, { previous: '', next: '1234', caret: 2 });
    expect(result.value).toBe(123400);
    expect(result.display).toBe('1.234,00');
  });
});

describe('currency.engine — which key produced the deletion', () => {
  it('walks Delete along the fraction instead of re-deleting one slot', () => {
    let state = { display: '12,34', caret: 3, value: 1234 as number | null };
    state = applyEdit(de, del(state.display, state.caret));
    expect(at(state)).toBe('12,0|4');
    state = applyEdit(de, del(state.display, state.caret));
    expect(at(state)).toBe('12,00|');
    expect(state.value).toBe(1200);
  });

  it('takes no neighbouring digit when a separator was cut rather than deleted', () => {
    // Cut selects the grouping separator and nothing else; a backspace onto it
    // leaves the browser the same text, so only the input type tells them apart.
    const result = applyEdit(de, cut('1.234,56', 1, 2));
    expect(result.value).toBe(123456);
    expect(result.display).toBe('1.234,56');
  });
});

describe('currency.engine — numbering systems that are not 0-9', () => {
  // 13 of the 100 most common locale tags write their digits in another script.
  // A field that cannot read its own digits back loses the amount on the first
  // keystroke — `١٢٣٤٫٥٦` parses as "no digits at all", i.e. as an empty field.
  const ar = mask('ar-EG');

  it('renders one script, not a Latin fraction under Arabic-Indic integers', () => {
    expect(ar.format(123456)).toBe('١٬٢٣٤٫٥٦');
  });

  it('reads its own digits back and keeps the amount', () => {
    // A digit typed at the end of the integer part, in the locale's own script.
    const result = applyEdit(ar, type('١٬٢٣٤٫٥٦', 5, '٧'));
    expect(result.value).toBe(1234756);
    expect(at(result)).toBe('١٢٬٣٤٧|٫٥٦');
  });

  it('accepts a Latin keyboard under a non-Latin locale', () => {
    const result = applyEdit(ar, type('١٬٢٣٤٫٥٦', 5, '7'));
    expect(result.value).toBe(1234756);
    expect(at(result)).toBe('١٢٬٣٤٧|٫٥٦');
  });

  it('deletes a cent digit without dragging the separator', () => {
    const result = applyEdit(ar, backspace('١٬٢٣٤٫٥٦', 8));
    expect(result.value).toBe(123450);
    expect(at(result)).toBe('١٬٢٣٤٫٥|٠');
  });
});

// ─── Separators (#615) ───────────────────────────────────────────────────────

interface Field {
  value: number | null;
  display: string;
  caret: number;
  run: TypingRun | null;
}

const EMPTY: Field = { value: null, display: '', caret: 0, run: null };

/** Keys pressed one after the other; `⌫` is Backspace. */
function keys(on: CurrencyMask, text: string, from: Field = EMPTY): Field {
  return [...text].reduce<Field>((field, key) => {
    const edit =
      key === '⌫' ? backspace(field.display, field.caret) : type(field.display, field.caret, key);
    return applyEdit(on, { ...edit, run: field.run });
  }, from);
}

/** The whole field replaced by `text`, as a paste over a select-all leaves it. */
function paste(on: CurrencyMask, text: string, previous = '') {
  return applyEdit(on, {
    previous,
    next: text,
    caret: text.length,
    replaced: [0, previous.length]
  });
}

/** A write that raised no key event, with the caret where an `input` event carried one. */
const write = (on: CurrencyMask, previous: string, next: string, caret?: number) =>
  applyEdit(on, {
    previous,
    next,
    caret: caret ?? next.length,
    replaced: writtenRange(previous, next, caret)
  });

const shown = (minor: number, locale = 'de-DE') => ({
  value: minor,
  display: mask(locale).format(minor)
});

describe('currency.engine — which separator is the decimal one', () => {
  const cases: [locale: string, text: string, minor: number][] = [
    ['de-DE', '85.50', 8550],
    ['de-DE', '85.5', 8550],
    ['de-DE', '0.5', 50],
    ['de-DE', '.5', 50],
    ['de-DE', '-85.50', -8550],
    ['de-DE', '1234.56', 123456],
    ['de-DE', '1,234.56', 123456],
    ['de-DE', '1,234,567.89', 123456789],
    ['de-DE', 'EUR 85.50', 8550],
    ['de-DE', '85,50', 8550],
    ['de-DE', '1.234,56', 123456],
    ['de-DE', '1.234', 123400],
    ['de-DE', '1.234.567', 123456700],
    ['de-DE', '85,50 €', 8550],
    ['de-DE', '500,-', 50000],
    ['de-DE', '500.-', 50000],
    ['de-DE', "1'234.50", 123450],
    // No thousands group can follow a lone zero or four ungrouped digits.
    ['de-DE', '0.567', 56],
    ['de-DE', '1234.567', 123456],
    // The locale's own separator keeps its meaning, and a fixed scale truncates.
    ['de-DE', '1,999', 199],
    // A separator with nothing behind it moves no digit.
    ['de-DE', '12,,50', 1250],
    ['de-DE', '12,50.', 1250],
    ['de-DE', '1,999.', 199],
    ['de-DE', '12.50.', 1250],
    ['de-DE', '12.50,', 1250],
    ['de-DE', '007.50', 750],
    ['de-DE', '00.567', 56],
    ['de-DE', '.500', 50],
    ['de-DE', '1,234,567', 123456700],
    ['de-DE', '1,234,56', 123],
    ['de-DE', '1.000.500', 100050000],
    ['de-DE', '1 234 567,89', 123456789],
    ['en-US', '85,50', 8550],
    ['en-US', '1.234,56', 123456],
    ['en-US', '1,234', 123400],
    ['en-US', '1,234.56', 123456],
    ['en-IN', '12,34,567.89', 123456789],
    ['en-IN', '1,00,000', 10000000],
    // The other separator is not the grouping one here, and still no digit moves.
    ['fr-FR', '85.50', 8550],
    ['de-CH', '85,50', 8550],
    ['ar-EG', '85.50', 8550],
    ['ar-EG', '1,234.56', 123456]
  ];

  it.each(cases)('%s reads a pasted %s as %i', (locale, text, minor) => {
    expect(paste(mask(locale), text)).toMatchObject(shown(minor, locale));
  });

  it.each(cases)('%s reads a typed %s as %i', (locale, text, minor) => {
    expect(keys(mask(locale), text)).toMatchObject(shown(minor, locale));
  });

  it.each([
    // The end of a sentence, a CSV comma, a price without cents.
    ['de-DE', '1.234.', 123400],
    ['de-DE', '1.234.567.', 123456700],
    ['de-DE', '1.234,', 123400],
    ['de-DE', '1.234.-', 123400],
    ['de-DE', '1,234.50.', 123450],
    ['en-US', '1,234,', 123400],
    ['en-US', '1,234.', 123400],
    // The locale's decimal separator is the decimal one, however the rest is grouped.
    ['de-DE', '1.23,45', 12345],
    ['de-DE', '1234.567,89', 123456789],
    // The dot of an abbreviation is not the amount's.
    ['de-DE', 'ca. 12,50', 1250],
    ['de-DE', 'ca. 500', 50000],
    ['en-US', 'Rs.500', 50000],
    // What follows the number is not part of it.
    ['de-DE', '85.50 €/m2', 8550],
    ['de-DE', '3.20 € / 1 kg', 320],
    ['de-DE', '85.50 (1)', 8550],
    ['de-DE', '85.50\t2', 8550],
    ['de-DE', '85,50 2', 8550],
    // A browser pastes a line break as a space.
    ['de-DE', '85,50 1,000', 8550],
    ['de-DE', '19,99 1.234 Bewertungen', 1999],
    ['en-US', '5.99-1,234', 599],
    // What a copy leaves between the digits is.
    ['de-CH', '1‘234.50', 123450],
    ['de-CH', '1´234.50', 123450],
    ['de-CH', '1`234.50', 123450],
    ['de-DE', '1. 234,56', 123456],
    ['de-DE', '1.234, 56', 123456],
    ['de-DE', '85 ,50', 8550],
    ['de-DE', '1 2 3 4 , 5 6', 123456],
    ['en-US', '1,\u200b234.56', 123456],
    ['en-US', '1_234.56', 123456],
    ['zh-CN', '1，234.56', 123456],
    ['ar-EG', '١،٢٣٤ جنيه', 123400]
  ])('%s reads a pasted %j as %i', (locale, text, minor) => {
    expect(paste(mask(locale), text)).toMatchObject(shown(minor, locale));
  });

  it('opens the fraction behind a trailing separator', () => {
    expect(at(paste(de, '1.234,'))).toBe('1.234,|00');
  });

  it('reads a fourth digit only out of a text that arrived whole', () => {
    // Pasted, `85.5000` is a database decimal. Typed, the field has shown
    // `85.500,00` by then, and the next key appends to what is on screen.
    expect(paste(de, '85.5000').value).toBe(8550);
    expect(keys(de, '85.5000').value).toBe(85500000);
  });

  it('shows each step while the meaning is still open', () => {
    const steps = ['1.', '1.2', '1.23', '1.234', '1.234.', '1.234.5'];
    expect(steps.map((text) => at(keys(de, text)))).toEqual([
      '1,|00',
      '1,2|0',
      '1,23|',
      '1.234|,00',
      '1.234,|00',
      '1.234,5|0'
    ]);
  });

  it('groups only by the locale where the currency has three places itself', () => {
    expect(paste(mask('de-DE', 3), '1.234').value).toBe(1234000);
    expect(paste(mask('fr-FR', 3), '1.234').value).toBe(1234);
    expect(paste(mask('en-US', 3), '1.234').value).toBe(1234);
  });

  it('drops the places of a currency that has none', () => {
    expect(paste(jpy, '85.50').value).toBe(85);
    expect(at(keys(jpy, '85.50'))).toBe('85|');
    expect(keys(jpy, '15,000').value).toBe(15000);
    expect(keys(jpy, '.').value).toBeNull();
    expect(keys(jpy, '.500').value).toBe(500);
    expect(paste(mask('de-DE', 0), '1,234').value).toBe(1234);
    expect(paste(jpy, '1,234,').value).toBe(1234);
  });
});

describe('currency.engine — a typing run', () => {
  const loaded = (display: string, caret: number): Field => ({ ...EMPTY, display, caret });

  it('continues the digits already on the field', () => {
    expect(at(keys(de, '.5', loaded('1.234,00', 5)))).toBe('1.234,5|0');
    expect(at(keys(de, '.567', loaded('1.234,00', 5)))).toBe('1.234.567|,00');
  });

  it('gives the cents back when the digits turn out to be a group', () => {
    expect(at(keys(de, '.56', loaded('12,34', 2)))).toBe('12,56|');
    expect(at(keys(de, '.567', loaded('12,34', 2)))).toBe('12.567|,34');
  });

  it('survives a corrected digit', () => {
    expect(at(keys(de, '1.23⌫'))).toBe('1,2|0');
    expect(at(keys(de, '1.25⌫34'))).toBe('1.234|,00');
    expect(at(keys(de, '85.⌫⌫'))).toBe('8|,00');
  });

  it('deletes from what is on screen once a group is complete', () => {
    expect(at(keys(de, '1.234⌫'))).toBe('123|,00');
  });

  it('still zeroes a slot that held a digit before the run', () => {
    expect(at(keys(de, '9⌫', loaded('12,34', 3)))).toBe('12,|04');
  });

  it('keeps no trace of a key the field rejected', () => {
    expect(at(keys(de, '85m,50'))).toBe('85,50|');
    expect(at(keys(de, '85l.50'))).toBe('85,50|');
    expect(at(keys(de, '85-.50'))).toBe('85,50|');
    expect(at(keys(de, '85,-50'))).toBe('85,50|');
    expect(at(keys(de, '1.-234'))).toBe('1.234|,00');
    expect(at(keys(de, '1.23m4'))).toBe('1.234|,00');
    expect(at(keys(de, ',-5'))).toBe('0,5|0');
    expect(at(keys(de, 'm,5'))).toBe('0,5|0');
    expect(at(keys(de, '. '))).toBe('0,|00');
    expect(at(keys(de, '-x'))).toBe('-|');
  });

  it('starts afresh where a rejected key replaced a selection', () => {
    const replaced = applyEdit(de, { ...type('1.050,00', 0, 'x', 1), replaced: [0, 1] });
    expect(at(replaced)).toBe('|50,00');
    expect(at(keys(de, '2', replaced))).toBe('2|50,00');
  });

  it('is settled by the decimal separator of the locale', () => {
    expect(at(keys(de, '85.,'))).toBe('85,|00');
    expect(at(keys(de, '85.,234'))).toBe('85,23|');
    expect(at(keys(de, '12.50,5'))).toBe('12,50|');
    // Three places, and a locale that groups with neither: `1.234` is open.
    expect(keys(mask('fr-FR', 3), '1.234').value).toBe(1234);
    expect(keys(mask('fr-FR', 3), '1.234,500').value).toBe(1234500);
  });

  it('ends when the field was changed from outside', () => {
    const typed = keys(de, '1.23');
    expect(at(keys(de, '4', { ...typed, display: '9,99' }))).toBe('9,99|');
  });

  it('ends where the caret leaves it', () => {
    const typed = keys(de, '1.23');
    const moved = applyEdit(de, { ...type(typed.display, 1, '4'), run: typed.run });
    expect(at(moved)).toBe('14|,23');
  });

  it('ends where the next key replaces a selection behind it', () => {
    const typed = keys(de, '5', loaded('999,00', 1));
    expect(at(typed)).toBe('9.5|99,00');
    const replaced = applyEdit(de, {
      ...type(typed.display, 3, '1', 5),
      replaced: [3, 5],
      run: typed.run
    });
    expect(at(replaced)).toBe('951|,00');
  });

  it('ends where Backspace takes another character than the last one typed', () => {
    const typed = keys(de, '55');
    const shorter = applyEdit(de, { ...backspace(typed.display, 1), run: typed.run });
    expect(at(shorter)).toBe('|5,00');
    expect(at(keys(de, '7', shorter))).toBe('7|5,00');
  });

  it('ends with a paste, which arrives complete', () => {
    const pasted = paste(de, '85.50');
    expect(keys(de, '5', pasted).value).toBe(8550);
  });
});

describe('currency.engine — the replaced selection', () => {
  it('tells a paste over the whole field from one over its tail', () => {
    // Both leave `1.50` with the caret behind it.
    expect(paste(de, '1.50', '1.234,00').value).toBe(150);
    expect(applyEdit(de, { ...type('1.234,00', 2, '50', 8), replaced: [2, 8] }).value).toBe(15000);
  });

  it('falls back to the text where the selection does not explain it', () => {
    const result = applyEdit(de, {
      previous: '1,00',
      next: '199,00',
      caret: 1,
      replaced: [4, 4]
    });
    expect(result.value).toBe(19900);
  });
});

describe('currency.engine — a write without a keystroke', () => {
  it('reads a text written over the whole field on its own', () => {
    expect(write(de, '1.234,00', '1.50', 4).value).toBe(150);
    expect(write(de, '1.234,00', '1.50').value).toBe(150);
    expect(write(en, '1.25', '1.5', 3).value).toBe(150);
    expect(write(de, '1.234,00', '', 0).value).toBeNull();
  });

  it('reads a keypad that edits the masked text as an edit', () => {
    expect(at(write(de, '8,00', '85,00', 2))).toBe('85|,00');
    expect(at(write(de, '85,00', '850,00', 3))).toBe('850|,00');
    expect(at(write(de, '1.234,56', '1.23,56', 4))).toBe('123|,56');
    expect(write(jpy, '15,000', '15,00', 5).value).toBe(1500);
    expect(write(jpy, '15,000', '15,0005', 7).value).toBe(150005);
    expect(write(jpy, '1,500', '1,50000', 7).value).toBe(150000);
    // The caret tells which of two equal digits is new.
    expect(at(write(de, '1.550,00', '1.5550,00', 3))).toBe('15|.550,00');
  });

  it('reads what was typed before hydration as an edit', () => {
    expect(write(de, '1.234,56', '1.23,56').value).toBe(12356);
    expect(write(jpy, '15,000', '15,00').value).toBe(1500);
    expect(write(jpy, '15,000', '15,00055').value).toBe(1500055);
    expect(write(de, '1.234,56', '1.23').value).toBe(12300);
    // The decimal separator is structural, deleted or not.
    expect(write(de, '1.234,56', '1.23456').value).toBe(123456);
  });
});

describe('currency.engine — every display reads back as its own amount', () => {
  // A restored `persistKey` and a copy-paste both hand the field its own text.
  const locales = (
    'de-DE de-AT de-CH en-US en-IN en-ZA fr-FR fr-CH es-ES it-IT it-CH pl-PL pt-BR pt-PT ' +
    'sv-SE da-DK nl-NL cs-CZ ru-RU tr-TR ja-JP hi-IN ar-EG ar-TN fa-IR bn-BD'
  ).split(' ');
  const amounts = [0, 5, 50, 999, 1234, 85500, 123456, 1234567, 12345678, 1234567890, -123456];

  it.each(locales)('%s', (locale) => {
    for (const precision of [0, 2, 3]) {
      const on = mask(locale, precision);
      for (const minor of amounts) {
        const display = on.format(minor);
        expect([precision, display, paste(on, display).value]).toEqual([precision, display, minor]);
        // … and over any other amount.
        for (const other of amounts) {
          expect(write(on, on.format(other), display).value).toBe(minor);
          expect(write(on, on.format(other), display, display.length).value).toBe(minor);
        }
      }
    }
  });
});

// `Intl` signs a number with U+2212 in some locales, so an amount copied from
// a page carries that character and not the `-` a keyboard types.
describe('currency.engine — the minus sign Intl writes', () => {
  it.each(['sv', 'nb', 'fi', 'lt', 'de', 'en'])('reads −5 as %s writes it', (locale) => {
    const on = mask(locale);
    const text = new Intl.NumberFormat(locale, { minimumFractionDigits: 2 }).format(-5);
    expect(paste(on, text).value).toBe(-500);
    expect(paste(on, text).display.startsWith('-')).toBe(true);
  });

  it('takes it as the sign when it is typed', () => {
    expect(applyEdit(de, type('5,00', 0, '\u2212')).value).toBe(-500);
    expect(applyEdit(de, type('', 0, '\u2212')).display).toBe('-');
  });
});
