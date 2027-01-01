import { DestroyOptions, ParticleContainerOptions, ParticleContainer as PIXIParticleContainer, Ticker } from 'pixi.js';

import { WithLifecycle } from '../mixins/lifecycle';
import { WithSignals } from '../mixins/signals';
import { Signal } from '../signals';
import type { AppTypeOverrides, Size } from '../utils';
import { bindAllMethods } from '../utils';

/**
 * Configuration for the ParticleContainer class.
 */
export interface ParticleContainerConfig extends ParticleContainerOptions {
  autoResize: boolean;
  autoUpdate: boolean;
  priority: number;
}

export const ParticleContainerConfigKeys = ['autoResize', 'autoUpdate', 'priority'] as const satisfies readonly (keyof ParticleContainerConfig)[];

const defaultConfig: ParticleContainerConfig = { autoResize: true, autoUpdate: true, priority: 0 };

export interface IParticleContainer {
  app: AppTypeOverrides['App'];

  onDestroy: Signal<() => void>;

  destroy(options?: DestroyOptions): void;

  added(): Promise<void> | void;

  removed(): Promise<void> | void;

  resize(size?: Size): void;

  update(ticker?: Ticker | number): void;
}

/**
 * The ParticleContainer class extends PIXI's ParticleContainer with Caper's
 * shared lifecycle (the `added` / `removed` / `resize` / `update` hooks and
 * their auto-connections) and signal-connection tracking. It does not get the
 * Factory mixin — a particle container holds particles, not display children.
 *
 * Pixi sends the position of every particle each frame, and nothing else. To
 * change more than that while particles fly, list it when you create the
 * container: `dynamicProperties: { color: true, vertex: true, rotation: true,
 * uvs: true }` (tint and alpha, size, rotation, texture). After a one-off
 * change, call `update()` with no argument.
 */
export class ParticleContainer extends WithLifecycle(WithSignals(PIXIParticleContainer)) implements IParticleContainer {
  /**
   * The constructor for the ParticleContainer class.
   * @param config - The configuration for the container.
   */
  constructor(config: Partial<ParticleContainerConfig> = {}) {
    super(config);
    const { autoResize, autoUpdate, priority }: ParticleContainerConfig = { ...defaultConfig, ...config };
    // Bind all methods of this class to the current instance.
    bindAllMethods(this);
    // Wire up the shared lifecycle (adds the 'added' / 'removed' listeners).
    this._initLifecycle({ autoResize, autoUpdate, resizePriority: priority, updatePriority: priority });
  }

  /**
   * With no ticker, flag static particle buffers for re-upload. Ticker calls
   * leave them alone so Pixi only sends properties marked dynamic.
   * @param ticker
   */
  public update(ticker?: Ticker | number) {
    if (ticker === undefined) PIXIParticleContainer.prototype.update.call(this);
  }
}
