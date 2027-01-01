import { describe, expect, it, vi } from 'vitest';

vi.mock('../core/Application', async () => {
  const { Signal } = await import('../signals');
  const app = {
    focus: { onFocusChange: new Signal() },
    onResize: new Signal(),
    ticker: { add: vi.fn(), remove: vi.fn(), addOnce: vi.fn() },
    animation: { killAll: vi.fn() },
  };
  return { Application: { getInstance: () => app } };
});

import '../mixins/factory/const';
import { Container as PixiContainer } from 'pixi.js';
import { Container } from '../display/Container';
import { Signal } from '../signals';
import { ScrollBox } from './ScrollBox';

function makeBox() {
  const box = Object.create(ScrollBox.prototype) as ScrollBox;
  const ticker = { add: vi.fn(), remove: vi.fn(), addOnce: vi.fn() };
  const focus = { keyboardActive: true };
  Object.defineProperty(box, 'app', { value: { ticker, focus }, configurable: true });
  (box as any)._config = { direction: 'vertical', drag: true, dragThreshold: 8 };
  (box as any)._viewWidth = 100;
  (box as any)._viewHeight = 100;
  (box as any)._contentSize = 300;
  (box as any)._scroll = 0;
  (box as any)._velocity = 0;
  (box as any)._pressedPointer = undefined;
  (box as any)._dragging = false;
  (box as any)._inertiaRunning = false;
  (box as any)._restorePending = false;
  (box as any)._clipMask = null;
  (box as any).content = { interactiveChildren: true, position: { x: 0, y: 0 } };
  (box as any).toLocal = (point: { x: number; y: number }) => point;
  box.onScroll = new Signal();
  return { box, ticker, focus };
}

describe('ScrollBox', () => {
  it('is available through the add and make factories', () => {
    const parent = new Container();
    const added = parent.add.scrollBox({ width: 100, height: 100, clip: false });
    const made = parent.make.scrollBox({ width: 80, height: 80, clip: false });
    expect(added.parent).toBe(parent);
    expect(made.parent).toBeNull();
    made.destroy();
    parent.destroy({ children: true });
  });

  it('measures content beyond the default clip and clamps its scroll', () => {
    const box = new ScrollBox({ width: 100, height: 100 });
    box.content.add.graphics().rect(0, 0, 100, 240).fill(0xffffff);
    box.refresh();
    expect(box.maxScroll).toBe(140);
    box.scroll = 200;
    expect(box.scroll).toBe(140);
    box.destroy();
  });

  it('includes a positioned child in the scroll extent', () => {
    const box = new ScrollBox({ width: 100, height: 100 });
    const child = box.content.add.graphics();
    child.rect(0, 0, 100, 20).fill(0xffffff);
    child.y = 180;
    box.refresh();
    expect(box.maxScroll).toBe(100);
    box.destroy();
  });

  it('refreshes after a direct layout child completes a pass', () => {
    const box = new ScrollBox({ width: 100, height: 100 });
    const child = new PixiContainer() as PixiContainer & { onLayoutComplete: Signal<() => void> };
    child.onLayoutComplete = new Signal();
    box.content.addChild(child);
    const refresh = vi.spyOn(box, 'refresh');

    (box as any).runRefresh();
    child.onLayoutComplete.emit();
    (box as any).runRefresh();
    expect(refresh).toHaveBeenCalledTimes(2);
    box.destroy();
  });

  it('turns a press into a drag only past the threshold and restores child input after release', () => {
    const { box, ticker } = makeBox();
    const event = (y: number) => ({ pointerId: 1, global: { x: 0, y } });

    (box as any).handlePointerDown(event(50));
    (box as any).handlePointerMove(event(45));
    expect(box.content.interactiveChildren).toBe(true);
    expect(box.scroll).toBe(0);

    (box as any).handlePointerMove(event(30));
    expect(box.content.interactiveChildren).toBe(false);
    expect(box.scroll).toBe(20);

    (box as any).handlePointerUp(event(30));
    expect(box.content.interactiveChildren).toBe(false);
    expect(ticker.addOnce).toHaveBeenCalled();
    const restore = ticker.addOnce.mock.calls.at(-1)?.[0];
    restore.call(box);
    expect(box.content.interactiveChildren).toBe(true);
  });

  it('moves as far for a wheel that counts in lines or pages', () => {
    const { box } = makeBox();
    const wheel = (deltaY: number, deltaMode: number) => {
      box.scroll = 0;
      (box as any).handleWheel({ global: { x: 10, y: 10 }, deltaX: 0, deltaY, deltaMode });
      return box.scroll;
    };
    expect([wheel(100, 0), wheel(3, 1), wheel(1, 2)]).toEqual([100, 120, 100]);
  });

  it('re-clamps the current scroll when the viewport grows', () => {
    const { box } = makeBox();
    box.scroll = 190;
    box.setSize(100, 240);
    expect(box.maxScroll).toBe(60);
    expect(box.scroll).toBe(60);
  });

  it('follows a focused descendant but ignores unrelated focus', () => {
    const { box } = makeBox();
    const child = { parent: box.content };
    const other = { parent: null };
    const reveal = vi.spyOn(box, 'scrollIntoView').mockImplementation(() => {});

    (box as any).handleFocusChange({ focusable: child });
    (box as any).handleFocusChange({ focusable: other });
    expect(reveal).toHaveBeenCalledOnce();
    expect(reveal).toHaveBeenCalledWith(child);
  });

  it('stays where it is when the mouse or a finger gives a child the focus', () => {
    const { box, focus } = makeBox();
    const reveal = vi.spyOn(box, 'scrollIntoView').mockImplementation(() => {});
    focus.keyboardActive = false;
    (box as any).handleFocusChange({ focusable: { parent: box.content } });
    expect(reveal).not.toHaveBeenCalled();
  });
});
