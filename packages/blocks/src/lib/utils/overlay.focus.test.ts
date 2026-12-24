// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeDialogModal,
  enclosingReturnPath,
  focusFirstControl,
  focusReturnPath,
  returnFocus,
  setFocusReturnPath
} from './overlay';

// Where focus goes when a modal surface opens and when it closes, isolated from
// any component (internal/modal-surface.svelte.test.ts asserts the same through
// a mounted Dialog and Drawer, e2e/overlay-focus.spec.ts in a browser). What the
// browser decides stays out of here: which elements jsdom reports as Tab stops
// is jsdom's answer, not Safari's.

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function add<T extends HTMLElement = HTMLElement>(html: string, parent: Element = document.body) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const el = template.content.firstElementChild as T;
  parent.append(el);
  return el;
}

describe('focusFirstControl', () => {
  const panelWith = (html: string) => add(`<div tabindex="-1">${html}</div>`);

  it('focuses the first control', () => {
    const panel = panelWith('<p>static</p><button>close</button><input />');
    focusFirstControl(panel);
    expect(document.activeElement).toBe(panel.querySelector('button'));
  });

  it('moves on from the panel, where Chromium and WebKit put focus on showModal()', () => {
    const panel = panelWith('<input />');
    panel.focus();
    focusFirstControl(panel);
    expect(document.activeElement).toBe(panel.querySelector('input'));
  });

  it('passes over what cannot take focus', () => {
    const panel = panelWith(
      '<button disabled>a</button><h2 tabindex="-1">b</h2><fieldset disabled><input /></fieldset>' +
        '<div style="display: none"><button>c</button></div><button id="d">d</button>'
    );
    focusFirstControl(panel);
    expect((document.activeElement as HTMLElement).id).toBe('d');
  });

  it('counts an iframe and an editing host as controls', () => {
    const frame = panelWith('<iframe title="map"></iframe><button>ok</button>');
    focusFirstControl(frame);
    expect(document.activeElement).toBe(frame.querySelector('iframe'));
  });

  it('takes the panel itself when it holds text only', () => {
    const panel = panelWith('<p>static only</p>');
    focusFirstControl(panel);
    expect(document.activeElement).toBe(panel);
  });

  it('leaves focus the consumer has placed inside the panel, tabindex="-1" included', () => {
    const panel = panelWith('<button>ok</button><h2 tabindex="-1">Heading</h2>');
    const heading = panel.querySelector('h2') as HTMLElement;
    heading.focus();
    focusFirstControl(panel);
    expect(document.activeElement).toBe(heading);
  });

  it('takes focus from an element outside the panel', () => {
    add('<button>trigger</button>').focus();
    const panel = panelWith('<button>inside</button>');
    focusFirstControl(panel);
    expect(document.activeElement).toBe(panel.querySelector('button'));
  });
});

describe('return path', () => {
  it('starts at the focused element and goes outwards, layer by layer', () => {
    const outerTrigger = add('<button>outer</button>');
    const outer = add('<div></div>');
    const innerTrigger = add('<button>inner</button>', outer);
    const inner = add('<div></div>', outer);
    const opener = add('<button>open</button>', inner);
    setFocusReturnPath(outer, () => [outerTrigger]);
    setFocusReturnPath(inner, () => [innerTrigger, ...enclosingReturnPath(inner.parentElement)]);

    opener.focus();
    expect(focusReturnPath()).toEqual([opener, innerTrigger, outerTrigger]);
  });

  it('takes the open auto popover for the layer when nothing has focus', () => {
    // Safari: a click focuses no button, so the opener is not the active element.
    const trigger = add('<button>pop</button>');
    const panel = add('<div popover="auto"></div>');
    setFocusReturnPath(panel, () => [trigger]);

    expect(focusReturnPath()).toEqual([]);
    panel.showPopover();
    expect(focusReturnPath()).toEqual([trigger]);
  });

  it('focuses the first target that can still take it', () => {
    const gone = add('<button>gone</button>');
    gone.remove();
    const hidden = add('<div style="display: none"><button>hidden</button></div>');
    const next = add('<button>next</button>');
    const last = add('<button>last</button>');

    returnFocus([gone, hidden.querySelector('button') as HTMLElement, next, last]);
    expect(document.activeElement).toBe(next);
  });
});

describe('closeDialogModal', () => {
  it('leaves focus on a guest that `release` takes out of the dialog', () => {
    const opener = add('<button>open</button>');
    const dialog = add<HTMLDialogElement>('<dialog><button id="in">in</button></dialog>');
    const guest = add('<div><button>undo</button></div>', dialog);
    dialog.showModal();
    const undo = guest.querySelector('button') as HTMLElement;
    undo.focus();

    closeDialogModal(dialog, [opener], () => document.body.append(guest));

    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(undo);
  });

  it('returns focus otherwise, also from a guest that had none', () => {
    const opener = add('<button>open</button>');
    const dialog = add<HTMLDialogElement>('<dialog><button id="in">in</button></dialog>');
    const guest = add('<div><button>undo</button></div>', dialog);
    dialog.showModal();
    (dialog.querySelector('#in') as HTMLElement).focus();

    closeDialogModal(dialog, [opener], () => document.body.append(guest));

    expect(document.activeElement).toBe(opener);
  });

  it('closes a dialog that is open inside it', () => {
    const outer = add<HTMLDialogElement>('<dialog></dialog>');
    const inner = add<HTMLDialogElement>('<dialog></dialog>', outer);
    outer.showModal();
    inner.showModal();

    closeDialogModal(outer, []);

    expect(inner.open).toBe(false);
  });
});
