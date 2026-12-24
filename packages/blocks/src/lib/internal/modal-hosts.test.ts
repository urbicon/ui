// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  enterModalHosts,
  followModalHosts,
  isModalHost,
  nextModalHost,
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

  it('knows its own dialogs from others', () => {
    const [a, b] = [dialog(), dialog()];
    const entry = enterModalHosts(a);
    expect(isModalHost(a)).toBe(true);
    expect(isModalHost(b)).toBe(false);
    entry.leave();
    expect(isModalHost(a)).toBe(false);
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
