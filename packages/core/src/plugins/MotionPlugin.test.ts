import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../core', () => ({ coreFunctionRegistry: {}, coreSignalRegistry: {} }));
vi.mock('../core/Application', () => ({ Application: { getInstance: () => ({}) } }));
import { MotionPlugin } from './MotionPlugin';

describe('MotionPlugin', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('defaults off and emits only when the resolved boolean changes', () => {
    const motion = new MotionPlugin();
    const changed = vi.fn();
    motion.onChange.connect(changed);
    motion.initialize();
    expect(motion.reduced).toBe(false);
    motion.reduced = false;
    motion.reduced = true;
    motion.reduced = true;
    expect(changed).toHaveBeenCalledExactlyOnceWith(true);
    motion.destroy();
  });

  it('follows and releases the system listener', () => {
    const listeners = new Set<(event: { matches: boolean }) => void>();
    const media = { matches: true, addEventListener: vi.fn((_name, fn) => listeners.add(fn)), removeEventListener: vi.fn((_name, fn) => listeners.delete(fn)) };
    vi.stubGlobal('matchMedia', () => media);
    const motion = new MotionPlugin();
    const changed = vi.fn();
    motion.onChange.connect(changed);
    motion.initialize({ reduced: 'system' });
    expect(motion.reduced).toBe(true);
    listeners.forEach((fn) => fn({ matches: false }));
    expect(motion.reduced).toBe(false);
    motion.reduced = true;
    expect(listeners.size).toBe(0);
    expect(changed.mock.calls).toEqual([[true], [false], [true]]);
    motion.destroy();
    expect(media.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it('treats a missing matchMedia as not reduced', () => {
    vi.stubGlobal('matchMedia', undefined);
    const motion = new MotionPlugin();
    motion.initialize({ reduced: 'system' });
    expect(motion.reduced).toBe(false);
    motion.destroy();
  });
});
