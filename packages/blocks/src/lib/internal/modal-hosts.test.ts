// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  enterModalHosts,
  followModalHosts,
  guestInFront,
  nextModalHost,
  registerClosableGuest,
  topModalHost
} from './modal-hosts';

const dialog = () => document.createElement('dialog');

describe('modal hosts', () => {
  it('names the topmost dialog, whatever the order they leave in', () => {
    const [a, b] = [dialog(), dialog()];
    const lower = enterModalHosts(a);
    const upper = enterModalHosts(b);
    expect(topModalHost()).toBe(b);

    lower.leave();
    expect(topModalHost()).toBe(b);
    upper.leave();
    expect(topModalHost()).toBeNull();
  });

  it('looks past a closing dialog for what is on top next, while that one is still on top', () => {
    const [a, b] = [dialog(), dialog()];
    const lower = enterModalHosts(a);
    const upper = enterModalHosts(b);

    upper.setClosing(true);
    expect(topModalHost()).toBe(b);
    expect(nextModalHost()).toBe(a);

    upper.setClosing(false);
    expect(nextModalHost()).toBe(b);

    upper.leave();
    lower.leave();
    expect(nextModalHost()).toBeNull();
  });

  it('names a dialog that is shown again as the topmost, and tells it once', () => {
    const [a, b] = [dialog(), dialog()];
    const lower = enterModalHosts(a);
    const upper = enterModalHosts(b);
    const follow = vi.fn();
    const stop = followModalHosts(follow);

    lower.raise();
    expect(topModalHost()).toBe(a);
    lower.raise();
    expect(follow).toHaveBeenCalledTimes(1);

    stop();
    lower.leave();
    lower.raise();
    expect(topModalHost()).toBe(b);
    upper.leave();
  });

  it('asks the guests who is in front, for the dialog that is to close', () => {
    const [a, b] = [dialog(), dialog()];
    let inFront = true;
    const guest = {
      isInFrontOf: (host: HTMLDialogElement) => host === a && inFront,
      close: () => {}
    };
    const unregister = registerClosableGuest(guest);
    expect(guestInFront(a)).toBe(guest);
    expect(guestInFront(b)).toBeUndefined();
    expect(guestInFront(undefined)).toBeUndefined();
    inFront = false;
    expect(guestInFront(a)).toBeUndefined();
    inFront = true;
    unregister();
    expect(guestInFront(a)).toBeUndefined();
  });

  it('tells its followers of every change once, synchronously, until they stop', () => {
    const follow = vi.fn();
    const stop = followModalHosts(follow);
    const entry = enterModalHosts(dialog());
    expect(follow).toHaveBeenCalledTimes(1);
    entry.setClosing(true);
    entry.setClosing(true);
    expect(follow).toHaveBeenCalledTimes(2);
    entry.leave();
    entry.leave();
    entry.setClosing(false);
    expect(follow).toHaveBeenCalledTimes(3);

    stop();
    enterModalHosts(dialog()).leave();
    expect(follow).toHaveBeenCalledTimes(3);
  });
});
