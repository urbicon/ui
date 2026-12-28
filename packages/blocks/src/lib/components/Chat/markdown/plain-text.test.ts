import { describe, expect, it } from 'vitest';
import { markdownToText } from './plain-text';

describe('markdownToText', () => {
  it.each([
    ['## Ergebnis\n\nDas ist **wichtig** und `so`.', 'Ergebnis\nDas ist wichtig und so.'],
    ['Siehe [die Doku](https://example.com/a?b=c).', 'Siehe die Doku.'],
    ['![Ein Hund](https://example.com/h.png)', 'Ein Hund'],
    ['- eins\n- zwei\n  - drei', 'eins\nzwei\ndrei'],
    ['- [x] Backup\n- [ ] Umzug', '[x] Backup\n[ ] Umzug'],
    ['3. drei\n4. vier', '3. drei\n4. vier'],
    ['> zitiert\n\n---\n\nEnde', 'zitiert\nEnde'],
    ['| Ort | Preis |\n|---|---|\n| Köln | 10 € |', 'Ort, Preis\nKöln, 10 €'],
    ['| Paket | Alt | Neu |\n|---|---|---|\n| auth | | 8.56 |', 'Paket, Alt, Neu\nauth, –, 8.56'],
    ['```ts\nconst a = 1;\n```', 'const a = 1;'],
    ['', '']
  ])('%j', (source, text) => {
    expect(markdownToText(source)).toBe(text);
  });

  it('leaves out the citations it is told about', () => {
    const options = { citationIds: new Set(['s1']) };
    expect(markdownToText('So ist es【s1】 [s1], [0].', options)).toBe('So ist es , [0].');
  });
});
