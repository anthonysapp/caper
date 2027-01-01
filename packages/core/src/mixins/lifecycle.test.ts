import { Container as PIXIContainer } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ParticleContainer } from '../display/ParticleContainer';
import { Signal } from '../signals';
import type { Size } from '../utils';

class Probe extends ParticleContainer {
  public calls = 0;

  public resize() {
    this.calls++;
  }
}

describe('WithLifecycle resize connection', () => {
  let onResize: Signal<(size: Size) => void>;
  let original: PropertyDescriptor | undefined;

  beforeEach(() => {
    onResize = new Signal<(size: Size) => void>();
    const app = { onResize, ticker: { add: vi.fn(), remove: vi.fn() } };
    original = Object.getOwnPropertyDescriptor(ParticleContainer.prototype, 'app');
    Object.defineProperty(ParticleContainer.prototype, 'app', { get: () => app, configurable: true });
  });

  afterEach(() => {
    if (original) Object.defineProperty(ParticleContainer.prototype, 'app', original);
    else delete (ParticleContainer.prototype as any).app;
  });

  it('keeps later listeners when an already-removed object is destroyed', () => {
    const stage = new PIXIContainer();
    const old = new Probe();
    stage.addChild(old);
    stage.removeChild(old);

    const popup = new Probe();
    stage.addChild(popup);
    old.destroy();

    onResize.emit({ width: 100, height: 50 });

    expect(popup.calls).toBe(1);
    expect(old.calls).toBe(0);
  });

  it('resizes once per event after leaving the stage and coming back', () => {
    const stage = new PIXIContainer();
    const probe = new Probe();
    stage.addChild(probe);
    stage.removeChild(probe);
    onResize.emit({ width: 1, height: 1 });
    stage.addChild(probe);
    onResize.emit({ width: 100, height: 50 });

    expect(probe.calls).toBe(1);
    expect(onResize.getConnectionsCount()).toBe(1);
  });
});
