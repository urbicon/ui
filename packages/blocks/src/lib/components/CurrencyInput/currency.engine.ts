/**
 * Editing engine for CurrencyInput — the half of the masked field that has no
 * DOM in it: given the text the field showed, the text the browser left behind
 * and where it put the caret, it returns the amount, the text to show, and
 * where the caret belongs.
 *
 * The field is a **fixed-scale mask**, not free text. Its display always carries
 * exactly `precision` fraction digits, which is what makes the two halves behave
 * differently:
 *
 * - the **integer part shifts** — deleting a digit closes the gap, so `2.233`
 *   minus a digit is `233`;
 * - a **fraction slot is overwritten** — deleting a cent digit zeroes its slot
 *   (`1,45` → `1,40` → `1,00`), so the separator never travels and the caret
 *   stays where the user was aiming.
 *
 * Everything else follows from that: the separators are the mask's own
 * punctuation and are never content, and the caret is carried through
 * reformatting as a digit slot rather than a character offset — grouping
 * separators appear and disappear as the number grows, so an offset would drift
 * by one on every thousands boundary.
 *
 * @internal Engine functions are an internal API of the CurrencyInput
 * component. They are exported for testing, not as part of the public surface;
 * the supported entry point is the `CurrencyInput` component itself.
 */

/** The locale-driven shape of the field, everything the engine needs to know. */
export interface CurrencyMask {
  /** Fraction digits the value carries: 2 for EUR/USD, 0 for JPY, 3 for BHD. */
  precision: number;
  /** The locale's decimal separator. */
  decimal: string;
  /** The locale's grouping separator. */
  group?: string;
  /** Renders a minor-unit amount the way the field shows it, grouping included. */
  format: (minor: number) => string;
  /**
   * The locale's ten digits in ascending order, for the numbering systems that
   * are not written `0`–`9` (`ar`, `fa`, `bn`, `my`, …). ASCII digits are read
   * as well either way, so a Latin keyboard keeps working under those locales.
   * @default '0123456789'
   */
  digits?: string;
}

/** Which keypress produced a deletion — it decides what a separator takes with it. */
export type DeletionKind =
  /** Backspace: reaches for the character to its left. */
  | 'backward'
  /** Delete: reaches for the character to its right. */
  | 'forward'
  /** Cut, drag-out: the removed run is the selection, and nothing beside it. */
  | 'exact';

/** One edit as the browser left it behind. */
export interface CurrencyEdit {
  /** The text the field showed before the browser touched it. */
  previous: string;
  /** The text the browser left in the field. */
  next: string;
  /** `selectionStart` after the edit. */
  caret: number;
  /** Which keypress produced it. Only a deletion cares. @default 'backward' */
  deletion?: DeletionKind;
  /**
   * The selection the edit replaced, as offsets into `previous`. The text alone
   * cannot say it: `1.50` pasted over all of `1.234,00` leaves the same string
   * as `50` typed over its `234,00`, and the two are different amounts.
   */
  replaced?: readonly [start: number, end: number];
  /** The `run` the previous edit returned. */
  run?: TypingRun | null;
}

/**
 * The characters typed in one go, and the field they were typed into. What a
 * separator means is only known from the digits behind it (`1.23` or `1.234`),
 * so each keystroke re-reads the whole run instead of adding to the last guess.
 */
export interface TypingRun extends Change {
  /** The field before the first character of the run. */
  previous: string;
  /** What the run left on the field; an edit continues it only from there. */
  display: string;
  caret: number;
}

export interface CurrencyEditResult {
  /** The amount in minor units, `null` for an empty field. */
  value: number | null;
  /** The text the field must show. */
  display: string;
  /** Where the caret belongs in `display`. */
  caret: number;
  /** Hand back with the next edit; `null` when the next keystroke starts afresh. */
  run: TypingRun | null;
}

/** Which half of the number a caret sits in — grouping separators aside. */
type Region = 'int' | 'frac';

interface Anchor {
  region: Region;
  /** Int: how many integer digits sit to its left. Frac: which fixed slot. */
  index: number;
}

const ASCII_DIGITS = '0123456789';

/** The ASCII value of a digit in the mask's numbering system, or `-1`. */
function digitOf(ch: string, digits: string): number {
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 48;
  return digits === ASCII_DIGITS ? -1 : digits.indexOf(ch);
}

function digitsOf(mask: CurrencyMask): string {
  return mask.digits?.length === 10 ? mask.digits : ASCII_DIGITS;
}

/** Normalise a consumer-supplied precision to a usable digit count. */
export function fractionDigits(precision: number): number {
  return Number.isFinite(precision) ? Math.max(0, Math.trunc(precision)) : 0;
}

/** Split a formatted display into the digits the model works on. */
function split(text: string, sep: number, precision: number, digits: string) {
  let int = '';
  let frac = '';
  for (let i = 0; i < text.length; i++) {
    const d = digitOf(text[i], digits);
    if (d < 0) continue;
    if (sep !== -1 && i > sep) frac += d;
    else int += d;
  }
  return {
    negative: text.startsWith('-'),
    int,
    // The fraction is a fixed row of slots, so a display that is short of digits
    // (never one we rendered — but a consumer can hand us anything) is padded up
    // rather than indexed out of range.
    frac: precision > 0 ? frac.padEnd(precision, '0').slice(0, precision) : ''
  };
}

/** Translate a character offset in `text` into a digit slot. */
function anchorAt(text: string, sep: number, pos: number, digits: string): Anchor {
  if (sep !== -1 && pos > sep) return { region: 'frac', index: pos - sep - 1 };
  let index = 0;
  for (let i = 0; i < pos && i < text.length; i++) if (digitOf(text[i], digits) >= 0) index++;
  return { region: 'int', index };
}

/** Translate an integer-digit slot back into a character offset in `display`. */
function offsetOfIntDigit(display: string, intEnd: number, slot: number, digits: string): number {
  let seen = 0;
  for (let i = 0; i < intEnd; i++) {
    if (digitOf(display[i], digits) < 0) continue;
    // Slot 0 means "before the first digit", which is after a leading sign.
    if (slot === 0) return i;
    seen++;
    if (seen === slot) return i + 1;
  }
  return intEnd;
}

interface Change {
  /** Where the change starts in `previous`. */
  head: number;
  /** Where it ends in `previous`. */
  removedEnd: number;
  /** What went in at `head`. */
  inserted: string;
}

/**
 * Recover what the browser did, from the text alone.
 *
 * The caret is the sharper of the two readings available: the run behind it is
 * untouched, which fixes where the change ends, and the text before the first
 * difference fixes where it starts. That is what tells a `2` typed *in front of*
 * `2.233` from one typed behind it — the browser leaves the same string either
 * way, and only the near reading has the new digit in it.
 *
 * But it rests on the caret sitting at the end of the change, which a drop, an
 * autofill or a composition commit does not honour. So the reading is checked
 * against `next`, and where it fails to reconstruct it the plain prefix/suffix
 * diff — which says nothing about a caret but is always right about the content
 * — takes over.
 */
function readEdit(
  previous: string,
  next: string,
  caret: number,
  replaced: CurrencyEdit['replaced']
): Change {
  if (replaced) {
    const [start, end] = replaced;
    const inserted = next.slice(start, Math.max(start, next.length - (previous.length - end)));
    if (previous.slice(0, start) + inserted + previous.slice(end) === next) {
      return { head: start, removedEnd: end, inserted };
    }
  }

  const untouchedTail = next.length - caret;
  const removedEnd = Math.max(0, previous.length - untouchedTail);
  const limit = Math.min(caret, removedEnd);
  let head = 0;
  while (head < limit && next[head] === previous[head]) head++;
  const inserted = next.slice(head, caret);
  if (previous.slice(0, head) + inserted + previous.slice(removedEnd) === next) {
    return { head, removedEnd, inserted };
  }

  return diff(previous, next);
}

/** The shortest change that turns `previous` into `next`. */
function diff(previous: string, next: string): Change {
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) {
    prefix++;
  }
  let suffix = 0;
  const room = Math.min(previous.length, next.length) - prefix;
  while (
    suffix < room &&
    previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix++;
  }
  return {
    head: prefix,
    removedEnd: previous.length - suffix,
    inserted: next.slice(prefix, next.length - suffix)
  };
}

/**
 * What a write without a keystroke replaced, for {@link CurrencyEdit.replaced}.
 * Autofill and scripts write the whole field, and that text is read on its own.
 * A keypad that calls `setRangeText`, or a key pressed before hydration, edits
 * the masked text, and that has to be read against the rest: `15,00` is what one
 * deleted digit leaves of `15,000` yen.
 *
 * @param caret `selectionStart` where an event carried it. A write of the whole
 * field leaves it at the end.
 */
export function writtenRange(
  previous: string,
  next: string,
  caret?: number
): CurrencyEdit['replaced'] {
  if (caret !== undefined && caret < next.length) return undefined;
  const { head, removedEnd, inserted } = diff(previous, next);
  const removed = previous.slice(head, removedEnd);
  const masked = inserted.length + removed.length === 1 || /^\p{Nd}*$/u.test(removed + inserted);
  const edited =
    caret === undefined
      ? masked || (inserted === '' && next !== '')
      : masked && removedEnd === previous.length;
  return edited ? [head, removedEnd] : [0, previous.length];
}

interface Amount {
  /** Where the number ends in the inserted text; what follows is not read. */
  end: number;
  /** Index of the character that opens the fraction, or `-1`. */
  point: number;
  /** The separators were all read as grouping. */
  grouped: boolean;
}

/**
 * What ends a number (`85.50 €/m2`, `85.50 (1)`, the next spreadsheet cell).
 * Anything else between two digits is skipped, because a copied amount can hold
 * any apostrophe, space or invisible mark there.
 */
const NUMBER_END = /[\p{L}\p{Sc}\p{Sm}\p{Ps}\p{Pe}\t\r\n/:;%*"]/u;

function isSeparator(ch: string, mask: CurrencyMask): boolean {
  return ch === '.' || ch === ',' || ch === mask.decimal;
}

/**
 * Find the number in an inserted text and decide which separator in it is the
 * decimal one.
 *
 * `.` and `,` are both read, whichever of them the locale writes: dropping the
 * other one moves the cents into the integer part, a silent ×100. The locale's
 * decimal separator keeps its meaning. The other one groups where the digits
 * form a thousands group (`1.234`) and is the decimal separator otherwise
 * (`85.50`, `0.567`, `1234.567`). Behind complete groups of the locale's
 * decimal separator it is the decimal one too (`1,234.56` under `de`).
 *
 * @param left The text in front of the insertion. Its separators are the mask's
 * own, so it only contributes the digits the insertion continues.
 */
function readAmount(
  mask: CurrencyMask,
  precision: number,
  digits: string,
  left: string,
  inserted: string
): Amount {
  let start = left.length;
  while (start > 0 && digitOf(left[start - 1], digits) >= 0) start--;
  const continued = [...left.slice(0, start)].some((ch) => digitOf(ch, digits) >= 0);

  const marks: { at: number; ch: string }[] = [];
  const groups = [[...left.slice(start)].map((ch) => digitOf(ch, digits)).join('')];
  let begun = false;
  let end = 0;
  for (; end < inserted.length; end++) {
    const ch = inserted[end];
    const digit = digitOf(ch, digits);
    if (digit >= 0) {
      groups[groups.length - 1] += digit;
      begun = true;
    } else if (isSeparator(ch, mask)) {
      let next = end + 1;
      while (next < inserted.length && isSeparator(inserted[next], mask)) next++;
      // In front of the digits a separator counts in `.5` and when just typed,
      // not as the dot of an abbreviation (`Rs.500`, `ca. 500`).
      const counts =
        begun ||
        ((next === inserted.length || digitOf(inserted[next], digits) >= 0) &&
          !(end > 0 && /\p{L}/u.test(inserted[end - 1])) &&
          (precision > 0 || groups[0] !== ''));
      for (; end < next; end++) {
        if (!counts) continue;
        marks.push({ at: end, ch: inserted[end] });
        groups.push('');
      }
      end--;
    } else if (begun) {
      // Two digits behind a separator are complete cents: the next digit is
      // another number's (`85,50 1,000`).
      const cents = marks.length > 0 && groups[groups.length - 1].length === 2;
      if (cents || NUMBER_END.test(ch)) break;
    }
  }
  if (marks.length === 0) return { end, point: -1, grouped: false };

  // A separator with nothing behind it (`1.234.` out of a sentence) says
  // nothing about the ones in front of it.
  let count = marks.length;
  while (count > 1 && groups[count] === '') count--;
  const trailing = marks.at(count);

  const lead = continued ? groups[0] : groups[0].replace(/^0+(?=\d)/, '');
  const canLead = lead.length >= 1 && lead.length <= 3 && (continued || lead !== '0');
  /** Whether the first `n` separators group the digits; `12,34,567` is Indian. */
  const groupsDigits = (n: number) =>
    canLead &&
    marks.slice(0, n).every((mark) => mark.ch === marks[0].ch) &&
    groups.slice(1, n).every((group) => group.length === 2 || group.length === 3) &&
    groups[n].length === 3;

  // One separator in front of three digits is ambiguous where the currency has
  // three places itself; there only the locale's own grouping separator groups.
  // Without any places the locale's decimal separator has nothing to open.
  const first = marks[0].ch;
  const oneGroups =
    precision === 0 || (first !== mask.decimal && (first === mask.group || precision < 3));
  if (groupsDigits(count) && (count > 1 || oneGroups)) {
    return { end, point: trailing?.at ?? -1, grouped: !trailing };
  }

  const last = marks[count - 1];
  if (count > 1 && last.ch !== mask.decimal && groupsDigits(count - 1)) {
    return { end, point: last.at, grouped: false };
  }
  const own = marks.slice(0, count).find((mark) => mark.ch === mask.decimal);
  return { end, point: (own ?? marks[0]).at, grouped: false };
}

/**
 * Apply one browser edit to the mask. It covers every operation a text field
 * performs — typing, backspace, forward delete, replacing a selection, cut,
 * paste, drop, autofill — without the engine having to know which one it was,
 * which is what lets the component stay on a single `input` handler.
 */
export function applyEdit(mask: CurrencyMask, edit: CurrencyEdit): CurrencyEditResult {
  const deletion = edit.deletion ?? 'backward';
  const { previous, run } = edit;
  // The field writes its sign as `-`. `Intl` writes U+2212 in `sv`, `nb`, `fi`
  // and others, so an amount copied from a page carries that one.
  const next = edit.next.replaceAll('\u2212', '-');
  const caret = Math.max(0, Math.min(edit.caret, next.length));
  const change = readEdit(previous, next, caret, edit.replaced);
  const live = run && run.display === previous ? run : null;

  if (change.inserted === '') {
    const { grouped: _, ...result } = applyChange(mask, previous, change, deletion);
    // Backspace keeps the run when the field now shows what the run spells
    // without its last character, so a corrected `1.2⌫234` still reads `1.234`.
    if (live && deletion === 'backward' && live.inserted.length > 1) {
      const shorter = { ...live, inserted: live.inserted.slice(0, -1) };
      const replay = applyChange(mask, live.previous, shorter, deletion);
      if (replay.display === result.display && replay.caret === result.caret) {
        return { ...result, run: { ...shorter, display: result.display, caret: result.caret } };
      }
    }
    return { ...result, run: null };
  }

  const key = change.inserted.length === 1 ? change.inserted : null;
  const typing = live && change.head === live.caret && change.removedEnd === live.caret;
  const isDigit = (ch: string) => digitOf(ch, digitsOf(mask)) >= 0;
  const isSign = key === '-' && ![...previous.slice(0, change.head)].some(isDigit);
  if (key && !isSign && !isSeparator(key, mask) && !isDigit(key)) {
    // A key the field rejects leaves no trace on screen, so it leaves none in
    // the run either: `85m,50` is `85,50`. A `-` behind a digit is one of them.
    const { grouped: _, ...result } = applyChange(
      mask,
      previous,
      { ...change, inserted: '' },
      'exact'
    );
    return { ...result, run: typing ? live : null };
  }

  const base = typing ? live.previous : previous;
  const typed = typing
    ? { head: live.head, removedEnd: live.removedEnd, inserted: live.inserted + change.inserted }
    : change;
  const { grouped, ...result } = applyChange(mask, base, typed, deletion);
  // The locale's decimal separator typed behind the other one settles it: no
  // digit that follows turns the dot of `85.,` back into grouping. Behind three
  // digits it says the opposite, that the other one was grouping (`1.234,5`).
  const settled =
    typing &&
    key === mask.decimal &&
    [...live.inserted].some((ch) => ch !== key && isSeparator(ch, mask)) &&
    !endsInGroup(live.inserted, mask);
  // A complete group ends the run: the field now shows `1.234,00`, and the next
  // digit appends to that. So does a paste, which arrives complete.
  const open = key && !grouped && !settled;
  return {
    ...result,
    run: open ? { ...typed, previous: base, display: result.display, caret: result.caret } : null
  };
}

/** Whether a text ends in a separator and exactly three digits. */
function endsInGroup(text: string, mask: CurrencyMask): boolean {
  const [mark, ...group] = text.slice(-4);
  return (
    group.length === 3 &&
    isSeparator(mark, mask) &&
    group.every((ch) => digitOf(ch, digitsOf(mask)) >= 0)
  );
}

/** Apply one change to the field `previous` shows. */
function applyChange(
  mask: CurrencyMask,
  previous: string,
  { head, removedEnd, inserted }: Change,
  deletion: DeletionKind
): Omit<CurrencyEditResult, 'run'> & { grouped: boolean } {
  const precision = fractionDigits(mask.precision);
  const digits = digitsOf(mask);
  const removedLength = removedEnd - head;

  const sep = precision > 0 ? previous.indexOf(mask.decimal) : -1;
  const anchor = anchorAt(previous, sep, head, digits);

  const model = split(previous, sep, precision, digits);
  const intDigits = model.int.split('');
  const frac = model.frac.split('');
  const dropped = new Set<number>();
  let negative = model.negative;

  // ── What the edit removed ────────────────────────────────────────────────
  // The removed run starts at `head`, so every integer digit it covers sits at
  // or after the anchor — which is what lets the anchor stay valid for the
  // insertion below even though the integer digits shift.
  let intSlot = anchor.region === 'int' ? anchor.index : intDigits.length;
  let removedDigits = 0;
  let removedSign = false;
  for (let i = head; i < removedEnd; i++) {
    const ch = previous[i];
    if (digitOf(ch, digits) >= 0) {
      if (sep !== -1 && i > sep) frac[i - sep - 1] = '0';
      else dropped.add(intSlot++);
      removedDigits++;
    } else if (ch === '-') {
      negative = false;
      removedSign = true;
    }
    // Separators fall through: they belong to the mask, not to the amount.
  }

  let caretAnchor = anchor;
  if (removedLength > 0 && inserted === '' && anchor.region === 'frac' && removedDigits === 1) {
    // A fraction slot is zeroed where it stands rather than pulled left, so a
    // forward delete that stayed on it would keep deleting the same digit.
    if (deletion === 'forward') caretAnchor = { region: 'frac', index: anchor.index + 1 };
  } else if (removedLength > 0 && removedDigits === 0 && !removedSign && inserted === '') {
    // The user deleted punctuation and nothing else. The decimal separator is
    // structural — removing it would multiply the amount by 10^precision — so
    // the caret hops over it and the value stands. A grouping separator is pure
    // decoration that the next reformat puts back, so the keypress takes the
    // digit it was aimed at instead of doing nothing at all — unless nothing
    // was aimed at, which is what a cut or a drag-out is.
    if (sep !== -1 && head === sep) {
      caretAnchor = deletion === 'forward' ? { region: 'frac', index: 0 } : anchor;
    } else if (anchor.region === 'int' && deletion !== 'exact') {
      const target = deletion === 'forward' ? anchor.index : anchor.index - 1;
      if (target >= 0 && target < intDigits.length) {
        dropped.add(target);
        caretAnchor = { region: 'int', index: target };
      }
    }
  }

  // ── What the edit inserted ───────────────────────────────────────────────
  let int = intDigits.filter((_, i) => !dropped.has(i)).join('');
  let fraction = frac.join('');
  let region = caretAnchor.region;
  let slot = caretAnchor.index;
  // In the fraction there is nothing left to open.
  const { end, point, grouped } =
    region === 'int'
      ? readAmount(mask, precision, digits, previous.slice(0, head), inserted)
      : { end: inserted.length, point: -1, grouped: false };
  // Behind the decimal separator of a currency that has no places.
  let closed = false;

  for (let i = 0; i < end; i++) {
    const ch = inserted[i];
    const digit = digitOf(ch, digits);
    if (digit >= 0) {
      if (closed) continue;
      if (region === 'frac') {
        // Past the last slot the digit is dropped: a fixed scale truncates,
        // it never rounds — `1,999` at precision 2 is 199 minor units, not 200.
        if (slot < precision) {
          fraction = fraction.slice(0, slot) + digit + fraction.slice(slot + 1);
          slot++;
        }
        continue;
      }
      const grown = `${int.slice(0, slot)}${digit}${int.slice(slot)}`;
      // Beyond 2^53 an integer amount silently stops being itself, so the digit
      // is refused rather than accepted into a wrong number.
      if (!Number.isSafeInteger(Number(grown + fraction))) continue;
      int = grown;
      slot++;
      continue;
    }
    if (i === point) {
      if (precision === 0) {
        closed = true;
        continue;
      }
      // Opening the fraction with nothing to the left of it means `0,…`, so the
      // separator the user typed has something to sit behind.
      if (int === '') int = '0';
      region = 'frac';
      slot = 0;
      continue;
    }
    // A minus only reads as a sign where a sign can stand, and there it flips
    // the one already on the field rather than stacking a second one.
    if (ch === '-' && region === 'int' && slot === 0) negative = !negative;
    // Anything else — a grouping separator, a second decimal separator, a stray
    // letter — is not content and is dropped.
  }

  // ── The amount ───────────────────────────────────────────────────────────
  // An integer part the user emptied leaves no amount behind, even though the
  // fraction slots still hold their zeros: that is what clearing the field
  // looks like from the inside.
  const empty = int === '' && !/[1-9]/.test(fraction);
  const magnitude = empty ? null : Number(int + fraction);
  const value = magnitude === null ? null : negative && magnitude !== 0 ? -magnitude : magnitude;

  // A negative that has not reached a non-zero digit yet (`-`, `-0,00`) has no
  // number to carry its sign, so the display carries it until one arrives.
  let display = value === null ? '' : mask.format(value);
  if (negative && !display.startsWith('-')) display = `-${display}`;

  // ── The caret ────────────────────────────────────────────────────────────
  const displaySep = precision > 0 ? display.indexOf(mask.decimal) : -1;
  let position: number;
  if (region === 'frac' && displaySep !== -1) {
    position = displaySep + 1 + slot;
  } else {
    const intEnd = displaySep === -1 ? display.length : displaySep;
    let rendered = 0;
    for (let i = 0; i < intEnd; i++) if (digitOf(display[i], digits) >= 0) rendered++;
    // An integer part the user emptied is still rendered as `0`, and the caret
    // belongs *behind* that zero: the next digit typed then replaces the
    // placeholder (`0` → `3`) instead of landing in front of it and reading as
    // thirty. Otherwise: formatting drops leading zeros (`007` renders as `7`),
    // and a caret counted in digits has to drop them too or it sits one to the
    // right of where the user left it.
    const target =
      int === '' && rendered > 0
        ? rendered
        : Math.max(0, slot - Math.max(0, int.length - rendered));
    position = offsetOfIntDigit(display, intEnd, target, digits);
  }

  return { value, display, caret: Math.max(0, Math.min(position, display.length)), grouped };
}
