// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import type { Component } from 'svelte';
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import ConfirmDialog from '../primitives/ConfirmDialog/ConfirmDialog.svelte';
import Dialog from '../primitives/Dialog/Dialog.svelte';
import Drawer from '../primitives/Drawer/Drawer.svelte';

// Which part of a surface its `aria-describedby` names. What a browser makes of
// the ids is its own; jsdom has no layout, so the scrolling body gets its sizes
// here.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.restoreAllMocks();
  document.head.replaceChildren();
  document.body.replaceChildren();
});

type Props = Record<string, unknown>;

async function show(component: unknown, html: string, props: Props = {}) {
  const children = createRawSnippet(() => ({ render: () => `<div>${html}</div>` }));
  const instance = mount(component as Component<Props>, {
    target: document.body,
    props: { open: true, title: 'Title', children, ...props }
  });
  dispose = () => unmount(instance);
  flushSync();
  await tick();
  await tick();
}

const surface = () => screen.getByRole('dialog', { hidden: true });
const ids = () => surface().getAttribute('aria-describedby')?.split(' ') ?? [];
const described = () => ids().map((id) => document.getElementById(id)?.textContent?.trim());

describe.each([
  ['Dialog', Dialog],
  ['Drawer', Drawer]
])('%s (description)', (_, component) => {
  it('is the body while that is a message, links and buttons included', async () => {
    await show(component, '<p>The draft is lost.</p><a href="#">Why?</a> <button>Keep</button>');
    expect(described()).toEqual(['The draft is lost.Why? Keep']);
  });

  it('stays the body with a link or a button that brings its own Tab stop', async () => {
    await show(
      component,
      '<p>Text</p><a href="#" tabindex="0">Why?</a><span role="button" tabindex="0">Tag</span>'
    );
    expect(described()).toEqual(['TextWhy?Tag']);
  });

  it.each([
    ['a field', '<label>Name <input /></label>'],
    ['a select', '<select><option>One</option></select>'],
    ['a widget built from buttons', '<button role="switch" aria-checked="false">On</button>'],
    ['a stop of its own', '<div role="slider" tabindex="0"></div>'],
    ['a table', '<table><tbody><tr><td>One</td></tr></tbody></table>'],
    ['a table built from other elements', '<div role="table"><div role="row">One</div></div>'],
    ['a grid', '<div role="grid"><div role="row">One</div></div>'],
    ['a navigation', '<nav><a href="#">Home</a></nav>'],
    ['a navigation by role', '<div role="navigation"><a href="#">Home</a></div>']
  ])('is not a body with %s', async (_, html) => {
    await show(component, `<p>Text</p>${html}`);
    expect(surface().hasAttribute('aria-describedby')).toBe(false);
  });

  it('leaves when a form takes the place of the message', async () => {
    await show(component, '<p id="late">Loading</p>');
    expect(described()).toEqual(['Loading']);

    (document.getElementById('late') as HTMLElement).innerHTML = '<input />';
    await vi.waitFor(() => expect(surface().hasAttribute('aria-describedby')).toBe(false));
  });

  it('is not a body that scrolls, from the moment the surface is shown', async () => {
    // Sizes exist once the `<dialog>` is open, as in a browser. The observer
    // stub never reports, so what is asserted is the look taken at that moment.
    document.head.innerHTML = '<style>[role="group"] { overflow-y: auto }</style>';
    const inBody = (el: Element, size: number) =>
      el.matches('dialog[open] [role="group"]') ? size : 0;
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return inBody(this, 900);
    });
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return inBody(this, 300);
    });

    await show(component, '<p>Terms</p>');
    expect(surface().hasAttribute('aria-describedby')).toBe(false);
  });

  it('keeps a consumer id next to a form', async () => {
    await show(component, '<p id="hint">All fields are optional.</p><input />', {
      'aria-describedby': 'hint'
    });
    expect(described()).toEqual(['All fields are optional.']);
  });

  it.each([
    ['hidden', '<p id="hint" style="display: none">Only heard.</p>'],
    ['invisible', '<p id="hint" style="visibility: hidden">Only heard.</p>'],
    ['hidden by a parent', '<div style="display: none"><p id="hint">Only heard.</p></div>'],
    ['hidden from the tree', '<p id="hint" aria-hidden="true">Only heard.</p>']
  ])('names a sentence of the message that is %s', async (_, html) => {
    // jsdom has none; its computed `visibility` inherits, its `display` does not.
    Element.prototype.checkVisibility = function (this: Element) {
      if (getComputedStyle(this).visibility === 'hidden') return false;
      for (let el: Element | null = this; el; el = el.parentElement)
        if (getComputedStyle(el).display === 'none') return false;
      return true;
    };
    onTestFinished(() => {
      Reflect.deleteProperty(Element.prototype, 'checkVisibility');
    });
    await show(component, `<p>The draft is lost.</p>${html}`, { 'aria-describedby': 'hint' });
    expect(ids()).toHaveLength(2);
    expect(ids()[1]).toBe('hint');
  });

  it('does not name a part of the message twice', async () => {
    document.body.insertAdjacentHTML('beforeend', '<p id="outside">Outside</p>');
    await show(component, '<p id="inside">The draft is lost.</p>', {
      'aria-describedby': 'inside outside'
    });
    expect(described()).toEqual(['The draft is lost.', 'Outside']);
  });
});

describe('Dialog (description)', () => {
  it('stays when a title comes and goes, which changes the layout', async () => {
    const props = $state<{ title?: string }>({});
    const children = createRawSnippet(() => ({ render: () => '<p>The draft is lost.</p>' }));
    const instance = mount(Dialog, {
      target: document.body,
      props: {
        open: true,
        children,
        'aria-label': 'Draft',
        get title() {
          return props.title;
        }
      }
    });
    dispose = () => unmount(instance);
    flushSync();
    await tick();
    const body = document.getElementById(ids()[0]);
    for (const title of ['Draft', undefined]) {
      props.title = title;
      flushSync();
      await tick();
      expect(described()).toEqual(['The draft is lost.']);
    }
    expect(document.getElementById(ids()[0])).not.toBe(body);
  });
});

describe('ConfirmDialog (description)', () => {
  const confirm = (html: string, props: Props = {}) =>
    show(ConfirmDialog, html, { description: 'This cannot be undone.', ...props });

  it('is everything it says, once', async () => {
    await confirm('Three files');
    expect(described()).toEqual(['This cannot be undone. Three files']);
  });

  it('keeps its `description` when it also asks for something', async () => {
    document.body.insertAdjacentHTML('beforeend', '<p id="outside">Outside</p>');
    await confirm('<label>Type DELETE <input /></label>', { 'aria-describedby': 'outside' });
    expect(described()).toEqual(['This cannot be undone.', 'Outside']);
  });
});
