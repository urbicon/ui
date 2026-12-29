// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollSpy } from './scroll-spy.svelte';

let addSpy: ReturnType<typeof vi.spyOn>;
let removeSpy: ReturnType<typeof vi.spyOn>;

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
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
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
      $effect(() => {
        seen.push(spy.active);
      });
    });
    flushSync();
    expect(seen).toEqual(['']);

    // The reader scrolls; nothing about the spy's inputs changed, only geometry.
    a.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
    window.dispatchEvent(new Event('scroll'));
    flushSync();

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

  it('sticks at the last match when everything moves below the line', () => {
    const a = section('a', 100);
    const spy = new ScrollSpy(() => ['a']);
    expect(spy.active).toBe('a');

    a.getBoundingClientRect = () => ({ top: 900 }) as DOMRect;
    expect(spy.active).toBe('a'); // latched, not reset to ''
  });

  it('gives the last, short section its turn at the end of the page', () => {
    // 1000 of 1500 px visible, so the page scrolls by 500 and `b` never gets above 700.
    const page = document.documentElement;
    const scroll = vi.spyOn(page, 'scrollTop', 'get').mockReturnValue(0);
    vi.spyOn(page, 'scrollHeight', 'get').mockReturnValue(1500);
    const a = section('a', 100);
    const b = section('b', 1200);
    const spy = new ScrollSpy(() => ['a', 'b']);
    expect(spy.active).toBe('a');

    scroll.mockReturnValue(250); // half the way: the line is at 650
    a.getBoundingClientRect = () => ({ top: -150 }) as DOMRect;
    b.getBoundingClientRect = () => ({ top: 950 }) as DOMRect;
    expect(spy.active).toBe('a');

    scroll.mockReturnValue(500);
    a.getBoundingClientRect = () => ({ top: -400 }) as DOMRect;
    b.getBoundingClientRect = () => ({ top: 700 }) as DOMRect;
    expect(spy.active).toBe('b');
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

  it('tracks a reactive id list without the call site voiding it', () => {
    section('a', 100);
    section('b', 200);
    const cleanup = $effect.root(() => {
      let ids = $state<string[]>(['a']);
      const spy = new ScrollSpy(() => ids);
      const seen: string[] = [];
      $effect(() => {
        seen.push(spy.active);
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
