import type { DestroyOptions, PointerEvents } from 'pixi.js';
import { Container } from 'pixi.js';
import type { Constructor, PointLike } from '../utils';

import { Application } from '../core/Application';
import type { IFocusable } from '../plugins';
import { Signal } from '../signals';

/**
 * The Focusable function is a higher-order function that adds focus-related functionality to a given class.
 *
 * @param {TBase extends Constructor<Container>} Base - The base class to add focus functionality to.
 *
 * @returns {TBase & Constructor<IFocusable>} The modified class with focus functionality.
 */
export function Focusable<TBase extends Constructor<Container>>(Base: TBase): TBase & Constructor<IFocusable> {
  return class extends Base implements IFocusable {
    _accessibleDiv: HTMLElement;
    isFocused = false;
    isKeyDown = false;
    focusEnabled = true;
    tabIndex = 0;
    // pixi accessibility options
    /** Screen readers and the Tab key find the control. Set it to false for one that only looks like a control. */
    accessible = true;
    accessibleType: keyof HTMLElementTagNameMap | undefined = 'button';
    accessibleTitle = '';
    accessibleHint = '';
    accessiblePointerEvents: PointerEvents = 'auto';
    accessibleChildren = true;
    // signals
    onFocus = new Signal<(focusable: IFocusable) => void>();
    onFocusIn = new Signal<(focusable: IFocusable) => void>();
    onFocusOut = new Signal<(focusable: IFocusable) => void>();
    onBlur = new Signal<(focusable: IFocusable) => void>();

    constructor(...args: any[]) {
      super(...args);
      this.eventMode = 'static';
      this.on('mouseover', this._onMouseOver);
      this.on('click', this._handleClick);
      this.on('tap', this._handleClick);
    }

    get app() {
      return Application.getInstance();
    }

    public destroy(options?: DestroyOptions): void {
      this.off('mouseover', this._onMouseOver);
      this.off('click', this._handleClick);
      this.off('tap', this._handleClick);
      super.destroy(options);
    }

    public focusIn() {
      if (this.app.focus.active) {
        // @ts-expect-error Argument of type { type: string; } is not assignable to parameter of type FederatedPointerEvent
        this.emit('pointerover', { type: 'pointerover' });
      }
    }

    public blur() {
      if (!this.isKeyDown) {
        window.removeEventListener('keyup', this._handleKeyUp.bind(this));
      }
    }

    public focusOut() {
      if (!this.isKeyDown) {
        window.removeEventListener('keyup', this._handleKeyUp.bind(this));
      }
      if (this.app.focus.active) {
        // @ts-expect-error Argument of type { type: string; } is not assignable to parameter of type FederatedPointerEvent
        this.emit('pointerout', { type: 'pointerout' });
      }
    }

    public click() {}

    public getFocusPosition() {
      return null;
    }

    public getFocusArea() {
      return this.getBounds();
    }

    public getFocusSize(): PointLike | null {
      return [this.getFocusArea().width, this.getFocusArea().height];
    }

    protected _onMouseOver(_e: MouseEvent) {
      // A control can come to lie under a mouse that rests. That must not take the focus from a player
      // who uses the keyboard. When the mouse really moves, the keyboard is no longer active.
      if (!this.app.focus.keyboardActive) this.app.focus.setFocus(this);
    }

    protected _handleClick() {
      this.click();
    }

    protected _handleKeyUp(_e: KeyboardEvent) {}
  } as unknown as TBase & Constructor<IFocusable>;
}

Focusable.INITTED = false;
