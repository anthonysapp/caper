import { describe, expect, it, vi } from 'vitest';

// Button transitively imports Application → Pixi display graph. Stub it — these
// tests drive the press-state machine directly and never touch the app singleton.
vi.mock('../core/Application', () => ({
  Application: { getInstance: () => ({ renderer: { layout: { update: () => {} } }, action: vi.fn() }) },
}));

import '../mixins/factory/const';
import { Button, resolveButtonShortcuts } from './Button';
import { Container } from '../display/Container';
import { Signal } from '../signals';
import { Texture } from 'pixi.js';

describe('Button shortcuts', () => {
  it('uses text and action shortcuts while preserving explicit label and click props', () => {
    const button = resolveButtonShortcuts({ text: 'Play', action: 'play', textLabel: { style: { fill: 'red' } }, actions: {} });
    expect(button.textLabel?.text).toBe('Play');
    expect(button.actions?.click).toEqual({ id: 'play' });
    const callback = vi.fn();
    const explicit = resolveButtonShortcuts({ text: 'Other', action: 'play', textLabel: { text: 'Ready' }, actions: { click: callback } });
    expect(explicit.textLabel?.text).toBe('Ready');
    expect(explicit.actions?.click).toBe(callback);
    expect(resolveButtonShortcuts({ text: '' }).textLabel).toBeUndefined();
  });

  it('resolves shortcuts in the constructor', () => {
    const layout = Object.getOwnPropertyDescriptor(Button.prototype, 'layout');
    Object.defineProperty(Button.prototype, 'layout', {
      configurable: true,
      get: () => ({ style: { transformOrigin: 'top left' } }),
      set: () => {},
    });
    const addLabel = vi.spyOn(Button.prototype, 'addLabel').mockImplementation(() => undefined as any);
    try {
      const config = { textures: { default: Texture.EMPTY }, text: 'Play', action: 'play' };
      const parent = new Container();
      const buttons = [new Button(config), parent.make.button(config), parent.add.button(config)];
      expect(addLabel).toHaveBeenCalledTimes(3);
      for (const button of buttons) {
        expect((button as any).config.actions.click).toEqual({ id: 'play' });
        expect(button.accessible).toBe(true);
      }
      expect(parent.add.button({ ...config, accessible: false }).accessible).toBe(false);
    } finally {
      addLabel.mockRestore();
      if (layout) Object.defineProperty(Button.prototype, 'layout', layout);
      else delete (Button.prototype as any).layout;
    }
  });
});

/**
 * Builds a Button instance without running the real constructor (which drags in
 * Factory/Interactive/Focusable mixin construction and a real Pixi Sprite). Only
 * the fields the handlers under test actually touch are hand-initialized.
 */
function makeButton() {
  const button = Object.create(Button.prototype) as Button;

  // Pixi's Container (via eventemitter3) normally initializes these in its own
  // constructor, which this hand-rolled instance never runs; `on`/`off` throw
  // without them.
  (button as any)._events = Object.create(null);
  (button as any)._eventsCount = 0;

  (button as any).config = {
    id: 'button',
    textures: { default: '' },
    sheet: undefined,
    enabled: true,
    cursor: 'default',
    disabledCursor: 'not-allowed',
  };

  (button as any)._enabled = true;
  button.isDown = false;
  button.isOver = false;
  (button as any)._pointerId = undefined;
  (button as any).isKeyDown = false;
  (button as any).cursor = 'default';
  (button as any).focusEnabled = true;

  (button as any).view = { texture: undefined };
  (button as any).make = { texture: vi.fn(() => 'texture') };
  (button as any)._isDownCallbacks = new Map();
  (button as any)._isDownListenerAdded = false;

  button.onDown = new Signal();
  button.onUp = new Signal();
  button.onUpOutside = new Signal();
  button.onOut = new Signal();
  button.onOver = new Signal();
  button.onClick = new Signal();
  button.onEnabled = new Signal();
  button.onDisabled = new Signal();
  button.onKeyboardEvent = new Signal();
  button.onDestroy = new Signal();

  return button;
}

describe('Button press-state machine', () => {
  it('reports a release inside when the focus was dropped just before the press', () => {
    const button = makeButton();
    const [onUp, onUpOutside] = [vi.fn(), vi.fn()];
    button.onUp.connect(onUp);
    button.onUpOutside.connect(onUpOutside);
    (button as any).handlePointerDown({ pointerId: 1 });
    (button as any).handlePointerUp({ pointerId: 1 });
    window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1 }));
    expect(onUp).toHaveBeenCalledOnce();
    expect(onUpOutside).not.toHaveBeenCalled();
  });

  it('recovers from a press that is disabled mid-press', () => {
    const button = makeButton();
    const onDown = vi.fn();
    button.onDown.connect(onDown);

    (button as any).handlePointerDown({ pointerId: 1 });
    expect(button.isDown).toBe(true);

    button.enabled = false;
    expect(button.isDown).toBe(false);
    expect((button as any)._pointerId).toBeUndefined();

    button.enabled = true;
    (button as any).handlePointerDown({ pointerId: 2 });

    expect(onDown).toHaveBeenCalledTimes(2);
    expect(button.isDown).toBe(true);
  });

  it('clears press state on pointerupoutside while disabled and does not emit onUpOutside', () => {
    const button = makeButton();
    const onUpOutside = vi.fn();
    button.onUpOutside.connect(onUpOutside);

    // Arm a stale press, then disable without going through the enabled setter,
    // to exercise the handler's own cleanup path directly.
    button.isDown = true;
    (button as any)._pointerId = 1;
    (button as any)._enabled = false;

    (button as any).handlePointerUpOutside({ pointerId: 1 });

    expect(button.isDown).toBe(false);
    expect((button as any)._pointerId).toBeUndefined();
    expect(onUpOutside).not.toHaveBeenCalled();
  });

  it('removes the window pointerup listener on destroy', () => {
    const button = makeButton();
    (button as any).handlePointerDown({ pointerId: 1 });

    // Stub out the real mixin chain's destroy() (Focusable → Interactive →
    // WithSignals → Factory → real Pixi Container.destroy) so this test isolates
    // Button.destroy()'s own added cleanup without needing a fully-constructed
    // Container underneath.
    const superDestroy = vi
      .spyOn(Object.getPrototypeOf(Button.prototype), 'destroy')
      .mockImplementation(() => {});
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    button.destroy();

    expect(removeSpy).toHaveBeenCalledWith('pointerup', (button as any).handlePointerUpOutside);
    expect(superDestroy).toHaveBeenCalled();
    expect(button.isDown).toBe(false);
    expect((button as any)._pointerId).toBeUndefined();

    removeSpy.mockRestore();
    superDestroy.mockRestore();
  });

  it('does not click after a cancelled press (disabled then re-enabled)', () => {
    const button = makeButton();
    const onClick = vi.fn();
    button.onClick.connect(onClick);

    (button as any).handlePointerDown({ pointerId: 1 });
    button.enabled = false;
    button.enabled = true;

    // A real pointer-driven click event carries the same pointerId as the press.
    (button as any).handleClick({ pointerId: 1 });

    expect(onClick).not.toHaveBeenCalled();
  });

  it('clicks normally after a press', () => {
    const button = makeButton();
    const onClick = vi.fn();
    button.onClick.connect(onClick);

    (button as any).handlePointerDown({ pointerId: 1 });
    (button as any).handleClick({ pointerId: 1 });

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('dispatches a click action with no data without throwing, attaching the button to the payload', () => {
    const button = makeButton();
    (button as any).config.actions = { click: { id: 'foo' } };
    const action = vi.fn();
    Object.defineProperty(button, 'app', { value: { action }, configurable: true });

    (button as any).handlePointerDown({ pointerId: 1 });
    expect(() => (button as any).handleClick({ pointerId: 1 })).not.toThrow();

    expect(action).toHaveBeenCalledWith('foo', { button });
  });

  it('still clicks for a synthetic keyboard activation (no pointerId)', () => {
    const button = makeButton();
    const onClick = vi.fn();
    button.onClick.connect(onClick);

    // Mimics FocusManagerPlugin's synthetic pointerdown on Enter/Space keydown.
    (button as any).handlePointerDown({ type: 'pointerdown' });
    (button as any).handleClick();

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('suppresses a cancelled pointer-driven click even without a prior press in this test', () => {
    const button = makeButton();
    const onClick = vi.fn();
    button.onClick.connect(onClick);

    // isDown is false (no press) — a click event carrying a pointerId must be treated
    // as a cancelled press and suppressed.
    (button as any).handleClick({ pointerId: 5 });

    expect(onClick).not.toHaveBeenCalled();
  });

  it('fires onClick for each of two distinct accessibility activations', () => {
    const button = makeButton();
    const onClick = vi.fn();
    button.onClick.connect(onClick);

    (button as any).handleClick({ type: 'click' });
    (button as any).handleClick({ type: 'click' });

    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('fires onClick for every real press even though Pixi recycles one pooled event object for all clicks', async () => {
    const button = makeButton();
    const onClick = vi.fn();
    button.onClick.connect(onClick);
    (button as any).isOver = true;

    // EventBoundary.mapPointerUp takes its 'click' event from a pool
    // (clonePointerEvent -> dispatch -> freeEvent), so consecutive clicks arrive as
    // the SAME object. That must not make the second press look like the first one.
    const pooledClick = { type: 'click', pointerId: 1 };
    for (let press = 0; press < 3; press++) {
      (button as any).handlePointerDown({ type: 'pointerdown', pointerId: 1 });
      (button as any).handlePointerUp({ type: 'pointerup', pointerId: 1 });
      (button as any).handleClick(pooledClick);
      await Promise.resolve(); // each real press is its own task
    }

    expect(onClick).toHaveBeenCalledTimes(3);
    expect(button.isDown).toBe(false);
  });

  it('toggles the ticker listener on for the first isDown callback and off when the last is removed', () => {
    const button = makeButton();
    const add = vi.fn();
    const remove = vi.fn();
    Object.defineProperty(button, 'app', { value: { ticker: { add, remove } }, configurable: true });

    button.addIsDownCallback('a', () => {});
    button.addIsDownCallback('b', () => {});

    expect(add).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();

    button.removeIsDownCallback('a');
    expect(remove).not.toHaveBeenCalled();

    button.removeIsDownCallback('b');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('removes the ticker listener on destroy when one is active', () => {
    const button = makeButton();
    const add = vi.fn();
    const remove = vi.fn();
    Object.defineProperty(button, 'app', { value: { ticker: { add, remove } }, configurable: true });

    button.addIsDownCallback('a', () => {});

    const superDestroy = vi
      .spyOn(Object.getPrototypeOf(Button.prototype), 'destroy')
      .mockImplementation(() => {});

    button.destroy();

    expect(remove).toHaveBeenCalledTimes(1);

    superDestroy.mockRestore();
  });
});
