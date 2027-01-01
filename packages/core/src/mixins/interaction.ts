import type { AllFederatedEventMap, DestroyOptions } from 'pixi.js';
import { Container, FederatedEvent } from 'pixi.js';
import { Signal } from '../signals';

import { type Constructor } from '../utils';

// gets all the event names from the PIXI event map
type InteractionEventName = keyof AllFederatedEventMap;

export type InteractionSignal = Signal<(event: FederatedEvent) => void>;

/**
 * Represents an interactive element.
 */
export interface IInteractive {
  onInteraction: (eventName: InteractionEventName) => InteractionSignal;
}

/**
 * Adds interactive functionality to a container.
 *
 * @param {Constructor<Container>} Base - The base container class.
 * @returns {Constructor<IInteractive>} - The extended container class with interactive functionality.
 */
export function Interactive<TBase extends Constructor<Container>>(Base: TBase): TBase & Constructor<IInteractive> {
  return class extends Base implements IInteractive {
    private _signals: Map<InteractionEventName, InteractionSignal> = new Map();
    private _signalHandlers: Map<InteractionEventName, (event: FederatedEvent) => void> = new Map();

    constructor(...args: any[]) {
      super(...args);
      this.eventMode = 'static';
    }

    /**
     * Handles interaction events and returns the corresponding signal.
     *
     * @param {InteractionEventName} eventName - The name of the interaction event.
     * @return {InteractionSignal} The signal associated with the interaction event.
     */
    public onInteraction(eventName: InteractionEventName) {
      if (!this._signals.has(eventName)) {
        const signal = new Signal<(event: FederatedEvent) => void>();
        this._signals.set(eventName, signal);
        const handler = (event: FederatedEvent) => this._emitSignal(eventName, event);
        this._signalHandlers.set(eventName, handler);
        this.on(eventName, handler);
      }
      return this._signals.get(eventName) as InteractionSignal;
    }

    public destroy(options: DestroyOptions): void {
      for (const [eventName, handler] of this._signalHandlers) {
        this.off(eventName, handler);
      }
      this._signalHandlers.clear();
      this._signals.clear();
      super.destroy(options);
    }

    /**
     * Emits the signal for the event's own type, which is not always the name listened for: Pixi
     * sends a touch as 'tap' and 'pointertap' with the type 'click'.
     *
     * Pixi's accessibility layer sends a press as 'click', 'pointertap' and 'tap' with no type at
     * all. Only its 'click' counts, so a press gives one signal however many names are listened for.
     */
    private _emitSignal(eventName: InteractionEventName, event: FederatedEvent) {
      if (!event.type && eventName !== 'click') return;

      this._signals.get((event.type || eventName) as InteractionEventName)?.emit(event);
    }
  } as unknown as TBase & Constructor<IInteractive>;
}
