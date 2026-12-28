// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChatMessageData } from '../chat.types';
import ChatMessageList from './ChatMessageList.svelte';
import type { ChatMessageListItemContext } from './index';

// jsdom implements neither Element.scrollTo nor real layout metrics — stub the
// scroll write and drive the metrics per test via defineMetrics().
beforeAll(() => {
  Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    if (typeof options === 'object' && options?.top !== undefined) {
      this.scrollTop = options.top;
    }
  } as Element['scrollTo'];
});

function defineMetrics(el: Element, { scrollHeight = 1000, clientHeight = 400 } = {}) {
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
}

function msg(id: string, overrides: Partial<ChatMessageData> = {}): ChatMessageData {
  return {
    id,
    role: 'assistant',
    parts: [{ type: 'text', text: `Message ${id}` }],
    ...overrides
  };
}

// Renders each message as a plain marker div — keeps these tests focused on
// the list engine instead of ChatMessage's markup.
const marker = createRawSnippet((ctx: () => ChatMessageListItemContext) => ({
  render: () => `<div data-testid="msg" data-id="${ctx().message.id}">${ctx().message.id}</div>`
}));

let cleanup: (() => void) | undefined;

function mountList(props: Record<string, unknown>) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  // Never spread a $state props object here — spreading reads the proxy once
  // and severs reactivity. The marker snippet is written INTO the object so
  // reactive callers keep their proxy identity.
  if (!('message' in props)) props.message = marker;
  const instance = mount(ChatMessageList, { target, props: props as never });
  flushSync();
  cleanup = () => {
    unmount(instance);
    target.remove();
  };
  return { target, instance };
}

function viewportOf(target: HTMLElement): HTMLElement {
  const viewport = target.querySelector<HTMLElement>('[role="region"]');
  if (!viewport) throw new Error('viewport not rendered');
  return viewport;
}

function userScroll(viewport: HTMLElement, to: number) {
  viewport.scrollTop = to;
  viewport.dispatchEvent(new Event('scroll'));
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
});

describe('ChatMessageList — structure & a11y', () => {
  it('renders a focusable named scroll region containing an aria-live-off log', () => {
    const { target } = mountList({ messages: [msg('a')] });
    const viewport = viewportOf(target);
    expect(viewport.getAttribute('aria-label')).toBe('Conversation');
    expect(viewport.getAttribute('tabindex')).toBe('0');
    const log = target.querySelector('[role="log"]');
    expect(log).not.toBeNull();
    expect(log?.getAttribute('aria-live')).toBe('off');
  });

  it('renders the default empty state and swaps it for the empty snippet', () => {
    const { target } = mountList({ messages: [], emptyTitle: 'Nothing here' });
    expect(target.textContent).toContain('Nothing here');
    cleanup?.();
    cleanup = undefined;

    const custom = createRawSnippet(() => ({ render: () => '<p>custom empty</p>' }));
    const { target: t2 } = mountList({ messages: [], empty: custom });
    expect(t2.textContent).toContain('custom empty');
  });

  it('renders messages through the message snippet with stable keyed identity', () => {
    const props = $state({ messages: [msg('a'), msg('b')] });
    const { target } = mountList(props);
    const before = target.querySelector('[data-id="a"]');
    expect(before).not.toBeNull();

    flushSync(() => {
      props.messages = [...props.messages, msg('c')];
    });
    expect(target.querySelectorAll('[data-testid="msg"]')).toHaveLength(3);
    expect(target.querySelector('[data-id="a"]')).toBe(before);
  });
});

describe('ChatMessageList — stick engine', () => {
  it('starts stuck and shows no jump button', () => {
    const { target } = mountList({ messages: [msg('a')] });
    expect(target.querySelector('button')).toBeNull();
    expect((target.firstElementChild as HTMLElement).dataset.stuck).toBe('true');
  });

  it('unsticks on upward scroll, counts appended messages, and re-sticks via the button', () => {
    const onStickChange = vi.fn();
    const reactive = $state({ messages: [msg('a'), msg('b')], onStickChange });
    const { target } = mountList(reactive);
    const viewport = viewportOf(target);
    defineMetrics(viewport, { scrollHeight: 1000, clientHeight: 400 });

    // establish a downward baseline, then scroll up beyond the bottom zone
    userScroll(viewport, 600);
    userScroll(viewport, 200);
    expect(onStickChange).toHaveBeenLastCalledWith(false);

    flushSync(() => {
      reactive.messages = [...reactive.messages, msg('c'), msg('d')];
    });
    const button = target.querySelector('button');
    expect(button).not.toBeNull();
    expect(button?.getAttribute('aria-label')).toBe('2 New messages');

    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    flushSync();
    expect(onStickChange).toHaveBeenLastCalledWith(true);
    expect(target.querySelector('button')).toBeNull();
    // focus moves to the viewport instead of dropping to <body> (WCAG 2.4.3)
    expect(document.activeElement).toBe(viewport);
  });

  it('does not unstick on downward scroll (programmatic follow)', () => {
    const onStickChange = vi.fn();
    const { target } = mountList({ messages: [msg('a')], onStickChange });
    const viewport = viewportOf(target);
    defineMetrics(viewport, { scrollHeight: 1000, clientHeight: 400 });

    userScroll(viewport, 100);
    userScroll(viewport, 300);
    expect(onStickChange).not.toHaveBeenCalledWith(false);
  });

  it('re-sticks when the user scrolls back into the bottom zone', () => {
    const onStickChange = vi.fn();
    const { target } = mountList({ messages: [msg('a')], onStickChange });
    const viewport = viewportOf(target);
    defineMetrics(viewport, { scrollHeight: 1000, clientHeight: 400 });

    userScroll(viewport, 500);
    userScroll(viewport, 100);
    expect(onStickChange).toHaveBeenLastCalledWith(false);

    userScroll(viewport, 590);
    expect(onStickChange).toHaveBeenLastCalledWith(true);
  });

  it('counts in-place pushes (idiomatic stream appends) while unstuck', () => {
    const reactive = $state({ messages: [msg('a'), msg('b')] });
    const { target } = mountList(reactive);
    const viewport = viewportOf(target);
    defineMetrics(viewport, { scrollHeight: 1000, clientHeight: 400 });

    userScroll(viewport, 500);
    userScroll(viewport, 100);

    flushSync(() => {
      reactive.messages.push(msg('c'));
    });
    const button = target.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('1 New messages');
  });

  it('does not count trailing deletion (truncate) as new messages', () => {
    const reactive = $state({ messages: [msg('a'), msg('b'), msg('c')] });
    const { target } = mountList(reactive);
    const viewport = viewportOf(target);
    defineMetrics(viewport, { scrollHeight: 1000, clientHeight: 400 });

    userScroll(viewport, 500);
    userScroll(viewport, 100);

    flushSync(() => {
      reactive.messages = reactive.messages.slice(0, 2);
    });
    const button = target.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Scroll to bottom');
  });

  it('does not count prepended history as new messages', () => {
    const reactive = $state({ messages: [msg('c'), msg('d')] });
    const { target } = mountList(reactive);
    const viewport = viewportOf(target);
    defineMetrics(viewport, { scrollHeight: 1000, clientHeight: 400 });

    userScroll(viewport, 500);
    userScroll(viewport, 100);

    flushSync(() => {
      reactive.messages = [msg('a'), msg('b'), ...reactive.messages];
    });
    const button = target.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Scroll to bottom');
  });
});

describe('ChatMessageList — prepend anchoring', () => {
  // 100 px per rendered message, plus whatever `grown` adds below them, so a
  // prepend changes scrollHeight the way layout would.
  function measureByMessages(viewport: HTMLElement, grown = () => 0) {
    Object.defineProperty(viewport, 'scrollHeight', {
      configurable: true,
      get: () => 100 * viewport.querySelectorAll('[data-testid="msg"]').length + grown()
    });
    Object.defineProperty(viewport, 'clientHeight', { value: 200, configurable: true });
  }

  const recent = () => ['e', 'f', 'g', 'h', 'i'].map((id) => msg(id));
  const older = () => ['b', 'c', 'd'].map((id) => msg(id));

  it('moves the view down by the height the older messages add above it', () => {
    const reactive = $state({ messages: recent() });
    const { target } = mountList(reactive);
    const viewport = viewportOf(target);
    measureByMessages(viewport);
    userScroll(viewport, 300);
    userScroll(viewport, 100);

    flushSync(() => {
      reactive.messages = [...older(), ...reactive.messages];
    });

    expect(viewport.scrollTop).toBe(400);
  });

  it('counts content that grew without a scroll, as its resize reports it', () => {
    const resizeCallbacks: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resizeCallbacks.push(callback);
        }
        observe() {}
        disconnect() {}
      }
    );
    try {
      let grown = 0;
      const reactive = $state({ messages: recent() });
      const { target } = mountList(reactive);
      const viewport = viewportOf(target);
      measureByMessages(viewport, () => grown);
      userScroll(viewport, 300);
      userScroll(viewport, 100);
      flushSync();

      grown = 50;
      for (const callback of resizeCallbacks) callback();
      flushSync(() => {
        reactive.messages = [...older(), ...reactive.messages];
      });

      expect(viewport.scrollTop).toBe(400);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('ChatMessageList — screen-reader announcements', () => {
  it('announces generation start and the completed text once', () => {
    const reactive = $state({
      messages: [msg('u', { role: 'user' }), msg('a1', { status: 'streaming', parts: [] })]
    });
    const { target } = mountList(reactive);
    const status = target.querySelector('[role="status"]');
    expect(status?.textContent).toBe('Generating response…');

    flushSync(() => {
      reactive.messages = [
        reactive.messages[0],
        {
          ...reactive.messages[1],
          status: 'complete',
          parts: [{ type: 'text', text: 'Final answer.' }]
        }
      ];
    });
    expect(status?.textContent).toBe('Final answer.');
  });

  it('never announces user messages', () => {
    const reactive = $state({ messages: [msg('u', { role: 'user', status: 'streaming' })] });
    const { target } = mountList(reactive);
    expect(target.querySelector('[role="status"]')?.textContent).toBe('');
  });

  it('replaces the generating label when a textless stream errors or aborts', () => {
    const reactive = $state({
      messages: [msg('a1', { status: 'streaming', parts: [] })] as ChatMessageData[]
    });
    const { target } = mountList(reactive);
    const status = target.querySelector('[role="status"]');
    expect(status?.textContent).toBe('Generating response…');

    flushSync(() => {
      reactive.messages = [{ ...reactive.messages[0], status: 'error' }];
    });
    expect(status?.textContent).toBe('Something went wrong');
  });

  it('announces a reply that arrives already settled (no streaming phase)', () => {
    const reactive = $state({ messages: [msg('u', { role: 'user' })] });
    const { target } = mountList(reactive);
    const status = target.querySelector('[role="status"]');
    expect(status?.textContent).toBe('');

    flushSync(() => {
      reactive.messages = [
        ...reactive.messages,
        msg('a1', { status: 'complete', parts: [{ type: 'text', text: 'Instant answer.' }] })
      ];
    });
    expect(status?.textContent).toBe('Instant answer.');
  });

  it('announces what a reply shows, not its markdown', () => {
    const reactive = $state({ messages: [msg('u', { role: 'user' })] });
    const { target } = mountList(reactive);
    flushSync(() => {
      reactive.messages = [
        ...reactive.messages,
        msg('a1', {
          status: 'complete',
          parts: [
            { type: 'text', text: '**Fertig**: siehe [die Doku](https://example.com/_next) [s1].' },
            { type: 'source', id: 's1', title: 'Doku' }
          ]
        })
      ];
    });
    expect(target.querySelector('[role="status"]')?.textContent).toBe('Fertig: siehe die Doku .');
  });

  it('announces the same reply again when it comes a second time', () => {
    const reactive = $state({ messages: [msg('u', { role: 'user' })] });
    const { target } = mountList(reactive);
    const status = target.querySelector('[role="status"]');
    const reply = (id: string) =>
      msg(id, { status: 'complete', parts: [{ type: 'text', text: 'Erledigt.' }] });

    flushSync(() => {
      reactive.messages = [...reactive.messages, reply('a1')];
    });
    const first = status?.firstElementChild;
    expect(first?.textContent).toBe('Erledigt.');

    flushSync(() => {
      reactive.messages = [...reactive.messages, reply('a2')];
    });
    // The region announces what is added to it, so the text has to be a new node.
    expect(status?.firstElementChild).not.toBe(first);
    expect(status?.textContent).toBe('Erledigt.');
  });

  it('does not read mounted history aloud on conversation open', () => {
    const { target } = mountList({
      messages: [msg('a1', { status: 'complete' }), msg('a2', { status: 'complete' })]
    });
    expect(target.querySelector('[role="status"]')?.textContent).toBe('');
  });
});

describe('ChatMessageList — a message nested deeper than the renderer goes', () => {
  // Through the real ChatMessage: what one message holds decides whether the
  // list mounts at all.
  const nested = ['- ', '> ', '- [ ] ', '*a '].map((prefix) => `${prefix.repeat(1_000)}x`);

  it('shows the whole conversation', () => {
    const { target } = mountList({
      message: undefined,
      messages: [
        msg('first'),
        ...nested.map((text, i) => msg(`n${i}`, { parts: [{ type: 'text', text }] })),
        msg('last')
      ]
    });
    expect(target.textContent).toContain('Message first');
    expect(target.textContent).toContain('Message last');
    expect(target.querySelectorAll('blockquote')).toHaveLength(32);
  });

  it('keeps showing it while the nesting streams in', () => {
    const stream = (length: number): ChatMessageData =>
      msg('s', { status: 'streaming', parts: [{ type: 'text', text: `${'- '.repeat(length)}x` }] });
    const reactive = $state({ message: undefined, messages: [msg('first'), stream(1)] });
    const { target } = mountList(reactive);
    for (const length of [31, 32, 33, 200, 1_000]) {
      flushSync(() => {
        reactive.messages = [reactive.messages[0], stream(length)];
      });
      expect(target.querySelectorAll('ul')).toHaveLength(Math.min(length, 32));
    }
    flushSync(() => {
      reactive.messages = [...reactive.messages, msg('last')];
    });
    expect(target.textContent).toContain('Message last');
  });
});

// A backend that numbers turns hands a question and its answer over under one id,
// and a history merged from two sources repeats what both hold. Each case also
// runs with an id per message: what is asked here is what the list does anyway.
describe.each<[string, (name: string) => string]>([
  ['an id each', (name) => name],
  ['one id', () => 'x']
])('ChatMessageList — messages with %s', (_ids, idOf) => {
  const named = (name: string, overrides: Partial<ChatMessageData> = {}): ChatMessageData =>
    msg(idOf(name), { parts: [{ type: 'text', text: `Message ${name}` }], ...overrides });
  const texts = (target: HTMLElement) =>
    [...target.querySelectorAll('[data-testid="msg"]')].map((el) => el.textContent);
  /** Shows the text and holds a focus target; `named` above gives each a text of its own. */
  const focusable = createRawSnippet((ctx: () => ChatMessageListItemContext) => {
    const text = () =>
      ctx()
        .message.parts.map((p) => (p.type === 'text' ? p.text : ''))
        .join();
    return {
      render: () => `<button data-testid="msg">${text()}</button>`,
      setup: (el) => {
        $effect(() => {
          el.textContent = text();
        });
      }
    };
  });

  function mountNamed(messages: ChatMessageData[]) {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const reactive = $state<{ messages: ChatMessageData[]; message: unknown }>({
      messages,
      message: focusable
    });
    const { target } = mountList(reactive);
    const find = (name: string) =>
      [...target.querySelectorAll<HTMLElement>('[data-testid="msg"]')].find(
        (el) => el.textContent === `Message ${name}`
      );
    return { reactive, target, find };
  }

  it('shows every one', () => {
    const { target } = mountNamed(['a', 'b', 'c'].map((name) => named(name)));
    expect(texts(target)).toEqual(['Message a', 'Message b', 'Message c']);
  });

  it.each<[string, (messages: ChatMessageData[]) => ChatMessageData[], string[]]>([
    ['appended', (all) => [...all, named('new')], ['a', 'b', 'new']],
    ['prepended', (all) => [named('new'), ...all], ['new', 'a', 'b']],
    [
      'prepended by a reload that brings new objects',
      (all) => [named('new'), ...all.map((m) => ({ ...m, parts: [...m.parts] }))],
      ['new', 'a', 'b']
    ],
    ['put in between', (all) => [all[0], named('new'), all[1]], ['a', 'new', 'b']]
  ])('keeps the elements and the focus when another is %s', (_how, change, order) => {
    const { reactive, target, find } = mountNamed([named('a'), named('b')]);
    const [a, b] = [find('a'), find('b')];
    b?.focus();
    flushSync(() => {
      reactive.messages = change(reactive.messages);
    });
    expect(texts(target)).toEqual(order.map((name) => `Message ${name}`));
    expect(find('a')).toBe(a);
    expect(find('b')).toBe(b);
    expect(document.activeElement).toBe(b);
  });

  it('keeps the elements while one of them streams and another arrives', () => {
    const { reactive, target, find } = mountNamed([named('a'), named('b')]);
    const [a, b] = [find('a'), find('b')];
    for (const text of ['b1', 'b2', 'b3']) {
      flushSync(() => {
        reactive.messages = reactive.messages.map((m, i) =>
          i === 1 ? { ...m, parts: [{ type: 'text', text: `Message ${text}` }] } : m
        );
      });
      expect(find(text)).toBe(b);
    }
    flushSync(() => {
      reactive.messages.push(named('new'));
    });
    expect(texts(target)).toEqual(['Message a', 'Message b3', 'Message new']);
    expect(find('a')).toBe(a);
    expect(find('b3')).toBe(b);
  });

  it('holds the view when one is prepended, and does not count it as new', () => {
    const { reactive, target } = mountNamed(['a', 'b', 'c', 'd', 'e'].map((name) => named(name)));
    const viewport = viewportOf(target);
    Object.defineProperty(viewport, 'scrollHeight', {
      configurable: true,
      get: () => 100 * target.querySelectorAll('[data-testid="msg"]').length
    });
    Object.defineProperty(viewport, 'clientHeight', { value: 200, configurable: true });
    userScroll(viewport, 300);
    userScroll(viewport, 100);

    flushSync(() => {
      reactive.messages = [named('older'), ...reactive.messages];
    });
    expect(viewport.scrollTop).toBe(200);
    expect(target.querySelector('button:not([data-testid])')?.getAttribute('aria-label')).toBe(
      'Scroll to bottom'
    );
  });

  it('announces the one that settles, next to one that has', () => {
    const { reactive, target } = mountNamed([
      named('question', { role: 'user' }),
      named('first', { status: 'complete' }),
      named('second', { status: 'streaming', parts: [] })
    ]);
    const status = target.querySelector('[role="status"]');
    expect(status?.textContent).toBe('Generating response…');

    flushSync(() => {
      reactive.messages = [...reactive.messages, named('aside', { role: 'user' })];
    });
    expect(status?.textContent).toBe('Generating response…');

    flushSync(() => {
      reactive.messages = reactive.messages.map((m) =>
        m.status === 'streaming'
          ? { ...m, status: 'complete', parts: [{ type: 'text', text: 'The answer.' }] }
          : m
      );
    });
    expect(status?.textContent).toBe('The answer.');
  });

  it('hands the message itself to onRetry', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onRetry = vi.fn();
    const messages = ['a', 'b'].map((name) => named(name, { status: 'error' }));
    const { target } = mountList({ message: undefined, messages, onRetry });
    const retry = [...target.querySelectorAll('button')].filter((b) =>
      /retry/i.test(b.ariaLabel ?? b.textContent ?? '')
    );
    expect(retry).toHaveLength(2);
    for (const [i, button] of retry.entries()) {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(onRetry.mock.lastCall?.[0]).toBe(messages[i]);
    }
  });
});

describe('ChatMessageList — the warning about a shared id', () => {
  it('names the ids once, however the conversation goes on', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const reactive = $state({ messages: [msg('a'), msg('b')] });
    mountList(reactive);
    expect(warn).not.toHaveBeenCalled();

    for (const id of ['a', 'c', 'd']) {
      flushSync(() => {
        reactive.messages = [...reactive.messages, msg(id)];
      });
    }
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('["a"]');
  });
});

describe('ChatMessageList — instance API', () => {
  it('exposes scrollToBottom that re-sticks and scrolls', () => {
    const onStickChange = vi.fn();
    const { target, instance } = mountList({ messages: [msg('a')], onStickChange });
    const viewport = viewportOf(target);
    defineMetrics(viewport, { scrollHeight: 1000, clientHeight: 400 });

    userScroll(viewport, 500);
    userScroll(viewport, 100);
    expect(onStickChange).toHaveBeenLastCalledWith(false);

    (instance as { scrollToBottom: (b?: ScrollBehavior) => void }).scrollToBottom();
    flushSync();
    expect(onStickChange).toHaveBeenLastCalledWith(true);
    expect(viewport.scrollTop).toBe(1000);
  });
});
