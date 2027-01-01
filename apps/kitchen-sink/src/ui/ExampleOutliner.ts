import { Front } from '@/theme';
import { FocusOutliner, type FocusOutlinerConfig, type IFocusable } from '@caperjs/core';

/**
 * Set on focusables that draw their own focus state (the Front kit: cards, pills, chips, links,
 * slider, toggle). The outliner skips them, so the ring is never drawn twice and Label surfaces
 * keep their Ink ring (never Caper green on Label).
 */
export interface DrawsOwnFocusRing {
  ownFocusRing?: boolean;
}

/** `outline-offset: 4px` in the boards. */
const OFFSET = 4;
const WIDTH = 3;

/**
 * Keyboard focus ring for everything else: one plain 3px Caper green ring, 4px outside the target's
 * bounds. Those targets sit on Brine / Deep brine (legacy demos, demo stages), where Caper is right.
 */
export class ExampleOutliner extends FocusOutliner {
  constructor(config?: Partial<FocusOutlinerConfig>) {
    super({ color: Front.caper, lineWidth: WIDTH, radius: 6, shape: 'rounded rectangle', ...config });
  }

  draw(focusTarget: IFocusable): void {
    this.clear();
    if (!focusTarget || (focusTarget as IFocusable & DrawsOwnFocusRing).ownFocusRing) {
      return;
    }
    this.setFocusTarget(focusTarget);
    this.updatePosition();
    if (!this.parent) {
      return;
    }
    // Bounds are global; draw in the outliner's parent space so a scaled stage still lines up.
    const b = this.focusBounds;
    const tl = this.parent.toLocal({ x: b.x, y: b.y });
    const br = this.parent.toLocal({ x: b.x + b.width, y: b.y + b.height });
    const o = OFFSET + WIDTH / 2;
    this._graphics
      .roundRect(-o, -o, br.x - tl.x + o * 2, br.y - tl.y + o * 2, (this._config.radius ?? 0) + OFFSET)
      .stroke({ width: this._config.lineWidth ?? WIDTH, color: this._config.color });
  }

  /** Follows the target's bounds (not its origin), so anchored targets are ringed where they draw. */
  updatePosition(): void {
    if (!this.focusTarget || !this.parent) {
      return;
    }
    const b = this.focusTarget.getFocusArea();
    this.position.copyFrom(this.parent.toLocal({ x: b.x, y: b.y }));
  }
}
