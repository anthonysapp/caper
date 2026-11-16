import { Container, defineEntity, Focusable, Interactive } from '@caperjs/core';
import { gsap } from 'gsap';
import { Graphics } from 'pixi.js';

export const entity = defineEntity({
  id: 'actor',
  active: true,
});

export type ActorProps = { color?: number };

const _Actor = Focusable(Interactive(Container));

export class Actor extends _Actor {
  private _view: Graphics;
  private color: number;
  private _hop?: gsap.core.Tween;

  constructor(props?: ActorProps) {
    super();
    this.color = props?.color ?? 0xffffff;
  }

  focusIn() {
    this.alpha = 1;
  }

  focusOut() {
    this.alpha = 0.5;
  }

  /** Enter or Space on a focused actor: it hops until it loses focus. */
  click() {
    this._hop?.kill();
    this._hop = gsap.to(this._view, { y: -30, yoyo: true, repeat: -1, duration: 0.4, ease: 'sine.out' });
  }

  blur() {
    this._hop?.kill();
    this._view.y = 0;
  }

  getFocusPosition() {
    return { x: -this._view.width * 0.5 - 15, y: -this._view.height * 0.5 - 15 };
  }

  getFocusArea() {
    // custom boundary
    const bounds = this._view.getBounds();
    bounds.width += 30;
    bounds.height += 30;
    bounds.x -= 15;
    bounds.y -= 15;
    return bounds;
  }

  destroy() {
    this._hop?.kill();
    super.destroy({ children: true });
  }

  added() {
    this.eventMode = 'static';
    this.accessibleType = 'div';
    this.accessibleChildren = true;

    this._view = this.add.graphics().circle(0, 0, 50).fill({ color: 'white' });
    this._view.tint = this.color;

    this.alpha = 0.5;
  }

  setTint(color: number = 0xffffff) {
    this.color = color;
    this._view.tint = color;
  }
}

export default Actor;
