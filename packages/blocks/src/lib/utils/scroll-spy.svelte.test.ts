// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollSpy } from './scroll-spy.svelte';

let addSpy: ReturnType<typeof vi.spyOn>;
let removeSpy: ReturnType<typeof vi.spyOn>;

let frames: FrameRequestCallback[] = [];
const nextFrame = () => {
  for (const frame of frames.splice(0)) frame(0);
  flushSync();
};

const scrollCalls = (calls: unknown[][]) => calls.filter((call) => call[0] === 'scroll').length;

/** Registered scroll listeners minus removed ones. */
const liveScrollListeners = () =>
  scrollCalls(addSpy.mock.calls as unknown[][]) - scrollCalls(removeSpy.mock.calls as unknown[][]);

/** Places `id` at `top` px so the 30%-of-viewport rule is decidable. */
function section(id: string, top: number) {
  const el = document.createElement('div');
  el.id = id;
  el.getBoundingClientRect = () => ({ top }) as DOMRect;
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  addSpy = vi.spyOn(window, 'addEventListener');
  removeSpy = vi.spyOn(window, 'removeEventListener');
  window.innerHeight = 1000; // trigger line = 300
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ScrollSpy — the listener follows the readers', () => {
  it('attaches no listener while nobody reads `active`', () => {
    const cleanup = $effect.root(() => {
      const spy = new ScrollSpy(() => ['a']);
      $effect(() => {
        // deliberately reads something else
        void spy;
      });
    });
    flushSync();
    expect(liveScrollListeners()).toBe(0);
    cleanup();
  });

  it('attaches once an effect reads `active`, and detaches when it is destroyed', () => {
    section('a', 100);
    const cleanup = $effect.root(() => {
      const spy = new ScrollSpy(() => ['a']);
      $effect(() => {
        void spy.active;
      });
    });
    flushSync();
    expect(liveScrollListeners()).toBe(1);

    cleanup();
    flushSync();
    expect(liveScrollListeners()).toBe(0);
  });

  it('two readers share ONE listener', () => {
    section('a', 100);
    const cleanup = $effect.root(() => {
      const spy = new ScrollSpy(() => ['a']);
      $effect(() => void spy.active);
      $effect(() => void spy.active);
    });
    flushSync();
    expect(liveScrollListeners()).toBe(1);
    cleanup();
  });

  it('a scroll event makes the reader recompute', () => {
    // The property the rest of this file cannot see: every test above either
    // counts listeners or reads `active` directly, so the whole notification
    // path — onScroll → rAF → `update()` → invalidate the readers — was
    // untested. Measured: replacing `requestAnimationFrame(update)` with
    // `requestAnimationFrame(() => {})` left all eight of them green.
    const a = section('a', 900); // below the 300 line
    const seen: string[] = [];
    const cleanup = $effect.root(() => {
      const spy = new ScrollSpy(() => ['a']);
      // As a component reads it, which renders again only when the value changes.
      const active = $derived(spy.active);
      $effect(() => {
        seen.push(active);
      });
    });
    flushSync();
    expect(seen).toEqual(['']);

    nextFrame();
    expect(seen).toEqual(['']);

    // The reader scrolls; nothing about the spy's inputs changed, only geometry.
    a.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
    window.dispatchEvent(new Event('scroll'));
    nextFrame();

    expect(seen).toEqual(['', 'a']);
    cleanup();
  });

  // No companion test for "stops recomputing after cleanup": it cannot fail.
  // A destroyed effect does not re-run whatever the listener does, so such a
  // test asserts a Svelte property, not a ScrollSpy one — it stayed green with
  // the teardown's `off()` commented out. The listener count above catches that
  // sabotage, and is the honest place for it.
});

describe('ScrollSpy — which section is active', () => {
  it('the last section above the trigger line wins', () => {
    section('a', 100);
    section('b', 200);
    section('c', 800); // below the 300 line
    const spy = new ScrollSpy(() => ['a', 'b', 'c']);
    expect(spy.active).toBe('b');
  });

  it('forgets the section when everything moves below the line', () => {
    const a = section('a', 100);
    const spy = new ScrollSpy(() => ['a']);
    expect(spy.active).toBe('a');

    a.getBoundingClientRect = () => ({ top: 900 }) as DOMRect;
    expect(spy.active).toBe('');
  });

  describe('at the end of the page', () => {
    // 1000 of 1500 px visible, so the page scrolls by 500 and nothing below 800 gets up to
    // the line at 300.
    const tops = { a: 100, b: 700, c: 1200, d: 1300 };
    const ids = Object.keys(tops);

    beforeEach(() => {
      const page = document.documentElement;
      let scrolled = 0;
      vi.spyOn(page, 'scrollTop', 'get').mockImplementation(() => scrolled);
      vi.spyOn(page, 'scrollTop', 'set').mockImplementation((to) => {
        scrolled = to;
      });
      vi.spyOn(page, 'scrollHeight', 'get').mockReturnValue(1500);
      for (const [id, top] of Object.entries(tops)) {
        section(id, top).getBoundingClientRect = () => ({ top: top - scrolled }) as DOMRect;
      }
    });

    afterEach(() => {
      history.replaceState(null, '', location.pathname);
    });

    const activeAt = (scrolled: number, hash = '') => {
      document.documentElement.scrollTop = scrolled;
      history.replaceState(null, '', location.pathname + hash);
      return new ScrollSpy(() => ids).active;
    };

    it('gives each section its turn, the last one at the very end', () => {
      const seen = Array.from({ length: 501 }, (_, scrolled) => activeAt(scrolled));
      expect([...new Set(seen)]).toEqual(ids);
      expect(seen.lastIndexOf('b')).toBeGreaterThan(400);
      expect(seen.indexOf('d')).toBeGreaterThan(490);
    });

    it('marks the section a link leads to, though the page cannot scroll to it', () => {
      // `c` would have to go up to 0 and stops at 700, where the last one is active.
      expect(activeAt(500)).toBe('d');
      expect(activeAt(500, '#c')).toBe('c');
      expect(activeAt(500, '#d')).toBe('d');
    });

    it('marks the target of a link however short its section, until the reader scrolls', () => {
      section('a2', 150).getBoundingClientRect = () =>
        ({ top: 150 - document.documentElement.scrollTop }) as DOMRect;
      const spy = () => new ScrollSpy(() => ['a', 'a2', 'b']).active;
      activeAt(100, '#a');
      expect(spy()).toBe('a');
      activeAt(110, '#a');
      expect(spy()).toBe('a2');
    });

    it('forgets the target of a link once the reader has scrolled on', () => {
      const link = document.createElement('a');
      link.href = '#c';
      document.body.append(link);
      const cleanup = $effect.root(() => {
        const spy = new ScrollSpy(() => ids);
        const active = $derived(spy.active);
        let seen = '';
        $effect(() => {
          seen = active;
        });
        const at = (scrolled: number) => {
          document.documentElement.scrollTop = scrolled;
          window.dispatchEvent(new Event('scroll'));
          nextFrame();
          return seen;
        };
        flushSync();
        history.replaceState(null, '', '#c');
        expect(at(500)).toBe('c');
        expect(at(0)).toBe('a');
        expect(at(500)).toBe('d');

        // The same link once more, which changes no address.
        link.click();
        nextFrame();
        expect(seen).toBe('c');
      });
      cleanup();
      link.remove();
    });

    it('takes an address it cannot decode for none', () => {
      expect(activeAt(0, '#%')).toBe('a');
    });
  });

  it('measures against the box that scrolls the text', () => {
    // A box of 200 px at 500: its line is at 560, where the page's would be at 300.
    const box = document.createElement('div');
    box.style.overflowY = 'auto';
    vi.spyOn(box, 'clientHeight', 'get').mockReturnValue(200);
    vi.spyOn(box, 'scrollHeight', 'get').mockReturnValue(2000);
    box.getBoundingClientRect = () => ({ top: 500 }) as DOMRect;
    document.body.append(box);
    box.append(section('a', 550), section('b', 570));
    expect(new ScrollSpy(() => ['a', 'b']).active).toBe('a');
  });

  it('is empty before any section crosses the line', () => {
    section('a', 900);
    const spy = new ScrollSpy(() => ['a']);
    expect(spy.active).toBe('');
  });

  it('looks again once a text that is rendered after the list is in the page', () => {
    const cleanup = $effect.root(() => {
      const spy = new ScrollSpy(() => ['a']);
      const seen: string[] = [];
      const active = $derived(spy.active);
      $effect(() => {
        seen.push(active);
      });
      flushSync();
      expect(seen).toEqual(['']);

      section('a', 100);
      nextFrame();
      expect(seen).toEqual(['', 'a']);
      // The same list asks for no further look.
      expect(frames).toEqual([]);
    });
    cleanup();
  });

  it('tracks a reactive id list without the call site voiding it', () => {
    section('a', 100);
    section('b', 200);
    const cleanup = $effect.root(() => {
      let ids = $state<string[]>(['a']);
      const spy = new ScrollSpy(() => ids);
      const seen: string[] = [];
      const active = $derived(spy.active);
      $effect(() => {
        seen.push(active);
      });
      flushSync();
      expect(seen).toEqual(['a']);

      ids = ['a', 'b'];
      flushSync();
      expect(seen).toEqual(['a', 'b']);
    });
    cleanup();
  });
});

describe('ScrollSpy — SSR', () => {
  it('reading `active` without a DOM neither throws nor listens', () => {
    const doc = globalThis.document;
    // @ts-expect-error deliberately removing the DOM to model the server
    delete globalThis.document;
    try {
      const spy = new ScrollSpy(() => ['a']);
      expect(spy.active).toBe('');
      expect(liveScrollListeners()).toBe(0);
    } finally {
      globalThis.document = doc;
    }
  });
});
