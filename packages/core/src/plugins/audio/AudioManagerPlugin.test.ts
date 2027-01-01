import { sound } from '@pixi/sound';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// AudioManagerPlugin -> Plugin.ts transitively imports Application → Pixi display graph. Stub it.
vi.mock('../../core', () => ({
  coreFunctionRegistry: {},
  coreSignalRegistry: {},
}));
vi.mock('../../core/Application', () => ({
  Application: { getInstance: () => ({ ticker: { addOnce: () => {} } }) },
}));

import { AudioManagerPlugin } from './AudioManagerPlugin';

describe('AudioManagerPlugin', () => {
  it('destroy() disconnects onChannelMuted along with the other signals', () => {
    const manager = new AudioManagerPlugin();
    const handler = vi.fn();
    manager.onChannelMuted.connect(handler);

    manager.destroy();

    manager.onChannelMuted.emit({ channel: {} as never, muted: true });
    expect(handler).not.toHaveBeenCalled();
  });

  it('caches a resolved sound id under the original id so probing is not repeated', () => {
    const exists = vi.spyOn(sound, 'exists').mockImplementation((id: string) => id === 'foo.mp3');
    const manager = new AudioManagerPlugin();

    const resolved = (manager as any)._verifySoundId('foo');
    expect(resolved).toBe('foo.mp3');
    expect(((manager as any)._idMap as Map<string, string>).get('foo')).toBe('foo.mp3');

    exists.mockClear();
    expect((manager as any)._verifySoundId('foo')).toBe('foo.mp3');
    expect(exists).not.toHaveBeenCalled();

    exists.mockRestore();
  });
});

describe('AudioManagerPlugin when the tab is hidden', () => {
  function setup() {
    let playing = true;
    vi.spyOn(sound, 'pauseAll').mockImplementation(() => ((playing = false), sound));
    vi.spyOn(sound, 'resumeAll').mockImplementation(() => ((playing = true), sound));
    const manager = new AudioManagerPlugin();
    manager.masterVolume = 0.7;
    return { manager, isPlaying: () => playing };
  }

  function holdAudioContext() {
    let release = () => {};
    const resume = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    vi.spyOn(sound, 'context', 'get').mockReturnValue({ audioContext: { resume } } as never);
    return () => release();
  }

  beforeEach(() => {
    vi.spyOn(sound, 'context', 'get').mockReturnValue({ audioContext: { resume: async () => {} } } as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it('hide and show plays again at the same volume', async () => {
    const { manager, isPlaying } = setup();
    manager.suspend();
    expect(isPlaying()).toBe(false);
    expect(manager.masterVolume).toBe(0);

    await manager.restore();

    expect(isPlaying()).toBe(true);
    expect(manager.masterVolume).toBe(0.7);
  });

  it('a paused game stays paused after hide and show, at its old volume', async () => {
    const { manager, isPlaying } = setup();
    manager.pause();
    manager.suspend();

    await manager.restore();

    expect(isPlaying()).toBe(false);
    expect(manager.paused).toBe(true);
    expect(manager.masterVolume).toBe(0.7);

    manager.resume();
    expect(isPlaying()).toBe(true);
  });

  it('resume while hidden stays silent until shown', async () => {
    const { manager, isPlaying } = setup();
    manager.pause();
    manager.suspend();
    manager.resume();
    expect(isPlaying()).toBe(false);

    await manager.restore();

    expect(isPlaying()).toBe(true);
  });

  it('pause while hidden stays paused when shown', async () => {
    const { manager, isPlaying } = setup();
    manager.suspend();
    manager.pause();

    await manager.restore();

    expect(isPlaying()).toBe(false);
  });

  it('keeps its volume and stays silent when hidden again while the sound wakes up', async () => {
    const { manager, isPlaying } = setup();
    const release = holdAudioContext();
    manager.suspend();
    const restoring = manager.restore();
    manager.suspend();
    release();
    await restoring;
    expect(isPlaying()).toBe(false);
    expect(manager.masterVolume).toBe(0);

    const restoringAgain = manager.restore();
    release();
    await restoringAgain;

    expect(isPlaying()).toBe(true);
    expect(manager.masterVolume).toBe(0.7);
  });

  it('a second restore does not bring back an old volume', async () => {
    const { manager } = setup();
    manager.suspend();
    await manager.restore();
    manager.masterVolume = 0.3;

    await manager.restore();

    expect(manager.masterVolume).toBe(0.3);
  });
});
