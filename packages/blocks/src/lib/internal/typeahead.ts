/**
 * How long a search waits for its next letter. A native `<select>` waits as
 * long in Chromium, Firefox and WebKit: a second letter after 900 ms still
 * extends the search, one after 1100 ms starts a new one.
 */
const PAUSE_MS = 1000;

/**
 * Finds an option by the letters its label starts with, for a list whose keys
 * are handled by another element. The rules are a native `<select>`'s: letters
 * in quick succession spell a prefix, one letter pressed again goes on to the
 * next label that starts with it, and the search wraps at the end.
 */
export function createTypeahead() {
  let typed = '';
  let typedAt = 0;

  const running = () => typed !== '' && performance.now() - typedAt < PAUSE_MS;

  return {
    /** While a search runs, a space is its next character rather than a key of its own. */
    get running() {
      return running();
    },

    /** Ends the search: the cursor was moved, or something was chosen, by other means. */
    reset() {
      typed = '';
    },

    /**
     * Adds `key` to the search and returns the index of the label it finds,
     * `-1` for none. `from` is the index the cursor is on, `-1` without one.
     *
     * Case and accents do not matter ("a" finds "Äpfel", in a locale where the
     * two are one letter), except that a typed accent prefers a label with it:
     * "ö" goes to "Österreich" past an "Oman" that stands before it.
     */
    find(key: string, labels: readonly string[], from: number, locale: string): number {
      typed = running() ? typed + key : key;
      typedAt = performance.now();

      const repeated = typed === key.repeat(typed.length);
      const prefix = (repeated ? key : typed).normalize();
      const start = repeated ? from + 1 : Math.max(from, 0);
      const accented = /\p{M}/u.test(prefix.normalize('NFD'));

      for (const sensitivity of accented ? (['accent', 'base'] as const) : (['base'] as const)) {
        const { compare } = new Intl.Collator(locale, { sensitivity });
        for (let step = 0; step < labels.length; step++) {
          const index = (start + step) % labels.length;
          const label = labels[index].normalize().trimStart();
          if (compare(label.slice(0, prefix.length), prefix) === 0) return index;
        }
      }
      return -1;
    }
  };
}

/** Whether a keydown types a character, as opposed to a shortcut or a named key. */
export function typesCharacter(event: KeyboardEvent): boolean {
  if (event.key.length !== 1 || event.metaKey) return false;
  // Windows reports AltGr as Ctrl+Alt, and "ł" or "@" need it on some layouts.
  return event.getModifierState('AltGraph') || (!event.ctrlKey && !event.altKey);
}
