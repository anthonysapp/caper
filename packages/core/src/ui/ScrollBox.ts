import { gsap } from 'gsap';
import type { DestroyOptions, FederatedPointerEvent, FederatedWheelEvent, Ticker } from 'pixi.js';
import { Container as PixiContainer, Graphics, Rectangle } from 'pixi.js';
import { Container } from '../display/Container';
import { Signal, type SignalConnection } from '../signals';
import { clampScroll, maxScroll, scrollToReveal, stepInertia } from './scrollMath';

/** How far one line of a mouse wheel scrolls, in pixels. */
const LINE_HEIGHT = 40;

export interface ScrollBoxConfig {
  width: number;
  height: number;
  direction?: 'vertical' | 'horizontal';
  clip?: boolean;
  drag?: boolean;
  wheel?: boolean;
  followFocus?: boolean;
  dragThreshold?: number;
}

/** A one-axis viewport. Add children through `content`, then call `refresh()` after size changes. */
export class ScrollBox extends Container {
  public readonly content: Container;
  public onScroll = new Signal<(scroll: number) => void>();

  private _config: Required<ScrollBoxConfig>;
  private _viewWidth: number;
  private _viewHeight: number;
  private _contentSize = 0;
  private _scroll = 0;
  private _clipMask: Graphics | null = null;
  private _pressedPointer: number | undefined;
  private _startGlobal = 0;
  private _startCoord = 0;
  private _lastCoord = 0;
  private _lastMoveTime = 0;
  private _dragging = false;
  private _velocity = 0;
  private _inertiaRunning = false;
  private _refreshPending = false;
  private _restorePending = false;
  private _scrollTween: gsap.core.Tween | null = null;
  private _layoutConnections = new Map<PixiContainer, SignalConnection>();

  constructor(config: ScrollBoxConfig) {
    super();
    this._config = {
      direction: 'vertical', clip: true, drag: true, wheel: true,
      followFocus: true, dragThreshold: 8, ...config,
    };
    this._viewWidth = config.width;
    this._viewHeight = config.height;
    this.content = this.add.container();
    this.eventMode = 'static';
    this.hitArea = new Rectangle(0, 0, config.width, config.height);

    if (this._config.clip) {
      this._clipMask = this.add.graphics();
      this.drawClip();
      this.content.mask = this._clipMask;
    }

    this.content.on('childAdded', this.handleChildAdded);
    this.content.on('childRemoved', this.handleChildRemoved);

    if (this._config.drag) {
      this.on('pointerdown', this.handlePointerDown);
      this.on('globalpointermove', this.handlePointerMove);
      this.on('pointerup', this.handlePointerUp);
      this.on('pointerupoutside', this.handlePointerUp);
      this.on('pointercancel', this.handlePointerUp);
    }
    if (this._config.wheel) this.on('wheel', this.handleWheel);
    if (this._config.followFocus) {
      this.addSignalConnection(this.app.focus.onFocusChange.connect(this.handleFocusChange));
    }
  }

  get scroll(): number { return this._scroll; }

  set scroll(pos: number) {
    const next = clampScroll(pos, this._contentSize, this.viewSize);
    if (next === this._scroll) return;
    this._scroll = next;
    if (this._config.direction === 'vertical') this.content.position.y = -next;
    else this.content.position.x = -next;
    this.onScroll.emit(next);
  }

  get maxScroll(): number { return maxScroll(this._contentSize, this.viewSize); }

  private get viewSize(): number {
    return this._config.direction === 'vertical' ? this._viewHeight : this._viewWidth;
  }

  setSize(width: number, height: number): void {
    this._viewWidth = width;
    this._viewHeight = height;
    this.hitArea = new Rectangle(0, 0, width, height);
    this.drawClip();
    this.scroll = this._scroll;
  }

  refresh(): void {
    if (this.destroyed) return;
    // Pixi intersects local bounds with the mask. Measure the full content,
    // then restore the clip before the next render.
    const mask = this.content.mask;
    if (mask) this.content.mask = null;
    const bounds = this.content.getLocalBounds();
    if (mask) this.content.mask = mask;
    this._contentSize = Math.max(0, this._config.direction === 'vertical'
      ? bounds.y + bounds.height : bounds.x + bounds.width);
    this.scroll = this._scroll;
  }

  scrollTo(pos: number, animate = false): void {
    this._scrollTween?.kill();
    this._scrollTween = null;
    this.stopInertia();
    const target = clampScroll(pos, this._contentSize, this.viewSize);
    if (animate && target !== this._scroll) {
      this._scrollTween = gsap.to(this, {
        scroll: target, duration: 0.25, ease: 'power2.out',
        onComplete: () => { this._scrollTween = null; },
      });
    } else this.scroll = target;
  }

  scrollIntoView(child: PixiContainer, padding = 0): void {
    if (!this.containsContentChild(child)) return;
    const bounds = child.getLocalBounds();
    const vertical = this._config.direction === 'vertical';
    const first = this.content.toLocal(child.toGlobal({ x: bounds.x, y: bounds.y }));
    const last = this.content.toLocal(child.toGlobal({ x: bounds.x + bounds.width, y: bounds.y + bounds.height }));
    const start = vertical ? Math.min(first.y, last.y) : Math.min(first.x, last.x);
    const end = vertical ? Math.max(first.y, last.y) : Math.max(first.x, last.x);
    this.scrollTo(scrollToReveal(start, end, this._scroll, this.viewSize, padding));
  }

  private containsContentChild(child: PixiContainer): boolean {
    let node: PixiContainer | null = child;
    while (node) {
      if (node === this.content) return true;
      node = node.parent;
    }
    return false;
  }

  private drawClip(): void {
    this._clipMask?.clear().rect(0, 0, this._viewWidth, this._viewHeight).fill(0xffffff);
  }

  private handleChildAdded(child: PixiContainer): void {
    const layoutChild = child as PixiContainer & { onLayoutComplete?: Signal<() => void> };
    if (layoutChild.onLayoutComplete) {
      this._layoutConnections.set(child, layoutChild.onLayoutComplete.connect(this.scheduleRefresh));
    }
    this.scheduleRefresh();
  }

  private handleChildRemoved(child: PixiContainer): void {
    this._layoutConnections.get(child)?.disconnect();
    this._layoutConnections.delete(child);
    this.scheduleRefresh();
  }

  private scheduleRefresh(): void {
    if (this._refreshPending || this.destroyed) return;
    this._refreshPending = true;
    this.app.ticker.addOnce(this.runRefresh);
  }

  private runRefresh(): void {
    this._refreshPending = false;
    this.refresh();
  }

  private handleFocusChange({ focusable }: { focusable: unknown }): void {
    // A hover or a touch gives the focus too. Then the content must not move away under it.
    if (!this.app.focus.keyboardActive) return;
    if (focusable && typeof focusable === 'object' && this.containsContentChild(focusable as PixiContainer)) {
      this.scrollIntoView(focusable as PixiContainer);
    }
  }

  private axis(point: { x: number; y: number }): number {
    return this._config.direction === 'vertical' ? point.y : point.x;
  }

  private insideView(point: { x: number; y: number }): boolean {
    const local = this.toLocal(point);
    return local.x >= 0 && local.x <= this._viewWidth && local.y >= 0 && local.y <= this._viewHeight;
  }

  private handlePointerDown(event: FederatedPointerEvent): void {
    if (this._pressedPointer !== undefined || !this.insideView(event.global)) return;
    this._scrollTween?.kill();
    this._scrollTween = null;
    this.stopInertia();
    this._pressedPointer = event.pointerId;
    this._startGlobal = this.axis(event.global);
    this._startCoord = this.axis(this.toLocal(event.global));
    this._lastCoord = this._startCoord;
    this._lastMoveTime = Date.now();
    this._velocity = 0;
    this._dragging = false;
  }

  private handlePointerMove(event: FederatedPointerEvent): void {
    if (this._pressedPointer !== event.pointerId) return;
    const coord = this.axis(this.toLocal(event.global));
    if (!this._dragging) {
      if (Math.abs(this.axis(event.global) - this._startGlobal) <= this._config.dragThreshold) return;
      this._dragging = true;
      this.content.interactiveChildren = false;
    }
    const delta = coord - this._lastCoord;
    const now = Date.now();
    this._velocity = -delta / Math.max(16, now - this._lastMoveTime);
    this._lastCoord = coord;
    this._lastMoveTime = now;
    this.scroll -= delta;
  }

  private handlePointerUp(event: FederatedPointerEvent): void {
    if (this._pressedPointer !== event.pointerId) return;
    this._pressedPointer = undefined;
    if (!this._dragging) return;
    this._dragging = false;
    // A flick that stopped before release must not fling.
    if (Date.now() - this._lastMoveTime > 50) this._velocity = 0;
    if (!this._restorePending) {
      this._restorePending = true;
      this.app.ticker.addOnce(this.restoreChildInput);
    }
    if (Math.abs(this._velocity) > 0.01) {
      this._inertiaRunning = true;
      this.app.ticker.add(this.stepInertia);
    }
  }

  private restoreChildInput(): void {
    this._restorePending = false;
    // A new drag may have started in the same frame: leave children off until it ends.
    if (this._dragging) return;
    this.content.interactiveChildren = true;
  }

  private handleWheel(event: FederatedWheelEvent): void {
    if (!this.insideView(event.global)) return;
    // A plain mouse wheel only sends deltaY, so a horizontal box falls back to it.
    const delta = this._config.direction === 'vertical' ? event.deltaY : event.deltaX || event.deltaY;
    // Firefox counts in lines or pages, not in pixels.
    const unit = [1, LINE_HEIGHT, this.viewSize][event.deltaMode] ?? 1;
    this.scrollTo(this._scroll + delta * unit);
  }

  private stepInertia(ticker: Ticker): void {
    const before = this._scroll;
    this.scroll += this._velocity * ticker.deltaMS;
    this._velocity = stepInertia(this._velocity, ticker.deltaMS);
    if (this._scroll === before || Math.abs(this._velocity) <= 0.01) this.stopInertia();
  }

  private stopInertia(): void {
    if (this._inertiaRunning) this.app.ticker.remove(this.stepInertia);
    this._inertiaRunning = false;
    this._velocity = 0;
  }

  destroy(options?: DestroyOptions): void {
    this._scrollTween?.kill();
    this.stopInertia();
    if (this._refreshPending) this.app.ticker.remove(this.runRefresh);
    if (this._restorePending) this.app.ticker.remove(this.restoreChildInput);
    this.content.interactiveChildren = true;
    this.content.off('childAdded', this.handleChildAdded);
    this.content.off('childRemoved', this.handleChildRemoved);
    for (const connection of this._layoutConnections.values()) connection.disconnect();
    this._layoutConnections.clear();
    super.destroy(options);
  }
}
