import { AccessibilitySystem, Circle, Container, EventBoundary, Rectangle, SystemRunner, type Point } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({}) as any);

// FocusManagerPlugin transitively imports Application → Pixi display graph. Stub it.
vi.mock('../../core', () => ({ coreFunctionRegistry: {}, coreSignalRegistry: {} }));
vi.mock('../../core/Application', () => ({ Application: { getInstance: () => app } }));
vi.mock('../../utils/env', async (original) => ({ ...(await original<object>()), isDev: true }));

// Pixi adds these to its Container when an app starts.
import 'pixi.js/accessibility';
import 'pixi.js/events';
import '../../mixins/factory/const';
import { Focusable } from '../../mixins/focus';
import { Logger } from '../../utils';
import { FocusManagerPlugin } from './FocusManagerPlugin';

const PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'pointertap'];
const HOVER = ['pointerover', 'mouseover'];
const FocusableContainer = Focusable(Container);

let plugin: FocusManagerPlugin;
let stage: Container;

/** A renderer with Pixi's real accessibility system and event boundary, and nothing that draws. */
function start(config = {}) {
  stage = new Container();
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const renderer: any = {
    canvas,
    view: { canvas },
    resolution: 1,
    screen: new Rectangle(0, 0, 800, 600),
    width: 800,
    height: 600,
    renderingToScreen: true,
    lastObjectRendered: stage,
    runners: { prerender: new SystemRunner('prerender'), postrender: new SystemRunner('postrender') },
    events: {
      domElement: canvas,
      rootBoundary: new EventBoundary(stage),
      mapPositionToPoint: (point: Point, x: number, y: number) => point.set(x, y),
    },
  };
  renderer.accessibility = new AccessibilitySystem(renderer);
  Object.assign(app, {
    config: { focus: {}, ...config },
    renderer,
    canvas,
    popups: { view: stage.addChild(new Container()), current: undefined },
    scenes: { onSceneChangeStart: { connect: vi.fn() } },
    ticker: { addOnce: vi.fn(), add: vi.fn(), remove: vi.fn() },
    focus: (plugin = new FocusManagerPlugin()),
  });
  plugin.initialize({}, app);
}

const frame = () => {
  app.renderer.runners.prerender.emit();
  app.renderer.runners.postrender.emit();
};
const buttons = () => Array.from(document.querySelectorAll<HTMLElement>('.caper-page-buttons > *'));
const names = () =>
  buttons()
    .filter((div) => div.style.display !== 'none')
    .map((div) => div.getAttribute('aria-label'));
const button = (name: string) => buttons().find((div) => div.getAttribute('aria-label') === name)!;
const key = (target: EventTarget, type: string, name: string, init = {}) =>
  target.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true, ...init }));
const press = (target: EventTarget, name = 'Enter') => {
  key(target, 'keydown', name);
  key(target, 'keyup', name);
};

function add<T extends Container>(control: T, name: string, parent = stage): T {
  control.eventMode = 'static';
  control.accessibleTitle = name;
  parent.addChildAt(control, parent === stage ? stage.children.length - 1 : parent.children.length);
  return control;
}
/** A plain object with `accessible = true`, and the list of events it gets. */
function plain(name: string, parent?: Container) {
  const control = add(new Container(), name, parent);
  control.accessible = true;
  const events: string[] = [];
  for (const type of [...HOVER, 'pointerout', 'mouseout', ...PRESS, 'pointerupoutside']) {
    control.on(type as 'click', () => events.push(type));
  }
  return { control, events };
}
const focusable = (name: string, parent?: Container) => add(new FocusableContainer(), name, parent);

beforeEach(() => start());
afterEach(() => {
  plugin.destroy();
  document.body.innerHTML = '';
});

describe('names and state', () => {
  it('reads the title, or else the text in the control, and keeps up with changes', () => {
    const { control } = plain('');
    const label = control.addChild(Object.assign(new Container(), { text: 'Sound:\n on' }));
    plain('Inner', control).control.addChild(Object.assign(new Container(), { text: 'not part of it' }));
    frame();
    expect(names()).toEqual(['Sound: on', 'Inner']);
    label.text = 'Sound: off';
    control.accessibleHint = 'Turns the music off too';
    frame();
    // A hint that Pixi would read instead of the name is the description here.
    expect(button('Turns the music off too')).toBeTruthy();
    control.accessibleTitle = 'Sound';
    frame();
    expect(button('Sound').title).toBe('Turns the music off too');
  });

  it('leaves out text that is marked as not for screen readers, such as what a player typed', () => {
    const { control } = plain('');
    control.addChild(Object.assign(new Container(), { text: 'Password' }));
    const typed = control.addChild(new Container({ accessibleChildren: false }));
    typed.addChild(Object.assign(new Container(), { text: 'secret' }));
    frame();
    expect(names()).toEqual(['Password']);
  });

  it('warns once about the controls without a name', () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    const unnamed = [plain('').control, plain('').control];
    frame();
    frame();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('accessibleTitle'), ...unnamed);
    warn.mockRestore();
  });

  it('marks a disabled control and ignores presses on it', () => {
    const { control, events } = plain('Continue');
    Object.assign(control, { enabled: false });
    frame();
    expect(button('Continue').getAttribute('aria-disabled')).toBe('true');
    expect(button('Continue').tabIndex).toBe(-1);
    button('Continue').click();
    press(button('Continue'));
    expect(events).toEqual([]);
  });

  it('never catches the mouse, and lets the Tab key stop at controls only', () => {
    plain('Play').control.accessiblePointerEvents = 'auto';
    const text = new Container({ accessible: true, accessibleType: 'p', accessibleTitle: 'Three lives left' });
    stage.addChild(text);
    frame();
    expect(button('Play').style.pointerEvents).toBe('none');
    expect(button('Play').getAttribute('tabindex')).toBe('0');
    const paragraph = document.querySelector('p')!;
    expect([paragraph.textContent, paragraph.hasAttribute('tabindex')]).toEqual(['Three lives left', false]);
  });

  it('lets a finger find the buttons while a screen reader is in use', () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'], now: 10_000 });
    const { events } = plain('Play');
    frame();
    const point = (type: string, pointerType: string) =>
      button('Play').dispatchEvent(new PointerEvent(type, { pointerType, bubbles: true }));
    const catches = () => {
      frame();
      return button('Play').style.pointerEvents;
    };
    // TalkBack presses like a mouse that never moved.
    const readerPress = () => {
      vi.advanceTimersByTime(1000);
      point('pointerdown', 'mouse');
      button('Play').click();
    };
    readerPress();
    expect(catches()).toBe('auto');

    // A real drag after the screen reader was switched off has no click. A tap soon after it still counts once, no
    // matter how long it takes, and the next one goes to the game.
    vi.advanceTimersByTime(1000);
    events.length = 0;
    point('pointerdown', 'touch');
    vi.advanceTimersByTime(80);
    point('pointerup', 'touch');
    vi.advanceTimersByTime(900);
    point('pointerdown', 'touch');
    vi.advanceTimersByTime(3000);
    expect(catches()).toBe('auto');
    point('pointerup', 'touch');
    vi.advanceTimersByTime(300);
    expect(catches()).toBe('auto');
    button('Play').click();
    expect(events.filter((type) => type === 'click')).toHaveLength(1);
    expect(catches()).toBe('none');

    readerPress();
    point('pointerdown', 'touch');
    vi.advanceTimersByTime(80);
    point('pointercancel', 'touch');
    vi.advanceTimersByTime(1100);
    // At once, because a paused game draws no frame.
    expect(button('Play').style.pointerEvents).toBe('none');

    readerPress();
    expect(catches()).toBe('auto');
    point('pointermove', 'mouse');
    expect(catches()).toBe('none');
    vi.useRealTimers();
  });

  it('puts a round hit area where it is', () => {
    const { control } = plain('Coin');
    control.hitArea = new Circle(0, 0, 20);
    control.position.set(100, 50);
    frame();
    const { left, top, width, height } = button('Coin').style;
    expect([left, top, width, height]).toEqual(['80px', '30px', '40px', '40px']);
  });

  it('puts the hit area of a mirrored or turned control where it is, and uses what is drawn for a custom one', () => {
    const [mirrored, turned, custom] = [plain('Mirrored').control, plain('Turned').control, plain('Custom').control];
    for (const control of [mirrored, turned]) control.hitArea = new Rectangle(0, 0, 40, 20);
    mirrored.position.set(100, 50);
    mirrored.scale.x = -1;
    turned.position.set(200, 50);
    turned.angle = 90;
    custom.hitArea = { contains: () => true };
    custom.boundsArea = new Rectangle(0, 0, 40, 20);
    custom.position.set(3000, 50);
    frame();
    const box = (name: string) => {
      const { left, top, width, height } = button(name).style;
      return [left, top, width, height].map((value) => Math.round(parseFloat(value)));
    };
    expect([box('Mirrored'), box('Turned'), box('Custom')]).toEqual([
      [60, 50, 40, 20],
      [180, 50, 20, 40],
      [799, 50, 1, 20],
    ]);
  });

  it('keeps a control that is off the screen in the list, at the edge, so that the page does not scroll to it', () => {
    for (const [x, y] of [
      [3000, 50],
      [-3000, 50],
      [100, 3000],
      [780, 50],
    ]) {
      const { control } = plain(`${x},${y}`);
      control.hitArea = new Rectangle(0, 0, 40, 40);
      control.position.set(x, y);
    }
    frame();
    const box = ({ style }: HTMLElement) => [style.left, style.top, style.width, style.height].map(parseFloat);
    expect(buttons().map(box)).toEqual([
      [799, 50, 1, 40],
      [0, 50, 1, 40],
      [100, 599, 40, 1],
      [780, 50, 20, 40],
    ]);
  });
});

describe('a press', () => {
  it('sends what a mouse would send, once, for a screen reader and for a key', () => {
    const { events } = plain('Play');
    frame();
    button('Play').click();
    expect(events).toEqual([...HOVER, ...PRESS]);
    for (const name of ['Enter', ' ']) {
      events.length = 0;
      press(button('Play'), name);
      expect(events).toEqual(PRESS);
    }
  });

  it('counts once on an iPhone, where the screen reader touches the game and then clicks the button', () => {
    const [play, quit] = [plain('Play'), plain('Quit')];
    play.control.hitArea = new Rectangle(0, 0, 40, 40);
    quit.control.hitArea = new Rectangle(100, 0, 40, 40);
    frame();
    const touch = (x: number) => {
      for (const type of ['pointerdown', 'pointerup']) {
        const init = { pointerType: 'touch', bubbles: true, clientX: x, clientY: 20 };
        app.canvas.dispatchEvent(new PointerEvent(type, init));
      }
    };
    // The game got this touch itself, from Pixi.
    touch(20);
    button('Play').click();
    expect(play.events).not.toContain('click');
    // From now on a finger finds the buttons, so the next touch is on the button and not in the game.
    expect(button('Play').style.pointerEvents).toBe('auto');
    for (const type of ['pointerdown', 'pointerup']) {
      button('Quit').dispatchEvent(new PointerEvent(type, { pointerType: 'touch', bubbles: true }));
    }
    button('Quit').click();
    expect(quit.events.filter((type) => type === 'click')).toHaveLength(1);
    expect(button('Play').style.pointerEvents).toBe('auto');
    quit.events.length = 0;
    // A press that only comes a moment later is another one.
    vi.useFakeTimers();
    touch(20);
    vi.advanceTimersByTime(200);
    button('Play').click();
    vi.useRealTimers();
    expect(play.events.filter((type) => type === 'click')).toHaveLength(1);
    play.events.length = 0;
    // This one went to something else, for example because the control is covered.
    touch(20);
    button('Quit').click();
    expect(quit.events.filter((type) => type === 'click')).toHaveLength(1);
    button('Play').click();
    expect(play.events.filter((type) => type === 'click')).toHaveLength(1);
  });

  it('stays down while the key is held, and is hidden from the shortcuts of the game', () => {
    const shortcut = vi.fn();
    document.addEventListener('keydown', shortcut);
    document.addEventListener('keyup', shortcut);
    const { events } = plain('Play');
    frame();
    button('Play').focus();
    events.length = 0;
    key(button('Play'), 'keydown', 'Enter');
    key(button('Play'), 'keydown', 'Enter', { repeat: true });
    expect(events).toEqual(['pointerdown', 'mousedown']);
    key(button('Play'), 'keyup', 'Enter');
    expect(events).toEqual(PRESS);
    expect(shortcut).not.toHaveBeenCalled();
    key(button('Play'), 'keydown', 'ArrowDown');
    expect(shortcut).toHaveBeenCalledOnce();
    document.removeEventListener('keydown', shortcut);
    document.removeEventListener('keyup', shortcut);
  });

  it('is cancelled when the focus moves before the key is up', () => {
    const play = plain('Play');
    const quit = plain('Quit');
    frame();
    button('Play').focus();
    key(button('Play'), 'keydown', 'Enter');
    button('Quit').focus();
    key(button('Quit'), 'keyup', 'Enter');
    expect(play.events).not.toContain('click');
    expect(play.events).toContain('pointerupoutside');
    expect(quit.events).toEqual(HOVER);
    press(button('Quit'));
    expect(quit.events).toEqual([...HOVER, ...PRESS]);
  });

  it('stops when the control is destroyed, disabled, hidden or removed by it', () => {
    const { control } = plain('Play');
    frame();
    control.on('pointerdown', () => control.destroy());
    expect(() => button('Play').click()).not.toThrow();

    const stops: ((control: Container) => void)[] = [
      (control) => Object.assign(control, { enabled: false }),
      (control) => (control.visible = false),
      (control) => control.removeFromParent(),
    ];
    for (const stop of stops) {
      const { control, events } = plain('Quit');
      frame();
      control.on('pointerdown', () => stop(control));
      button('Quit').click();
      expect(events).toEqual([...HOVER, 'pointerdown', 'mousedown', 'pointerupoutside']);
      control.destroy();
      frame();
    }
  });

  it('works again when the last key was let go in another window', () => {
    const { events } = plain('Play');
    frame();
    button('Play').focus();
    events.length = 0;
    key(button('Play'), 'keydown', 'Enter');
    press(button('Play'));
    expect(events).toEqual(['pointerdown', 'mousedown', 'pointerupoutside', ...PRESS]);
  });

  it('leaves a shortcut such as Ctrl+Enter to the game', () => {
    const shortcut = vi.fn();
    document.addEventListener('keydown', shortcut);
    const { events } = plain('Play');
    frame();
    button('Play').focus();
    events.length = 0;
    key(button('Play'), 'keydown', 'Enter', { ctrlKey: true });
    expect(shortcut).toHaveBeenCalledOnce();
    expect(events).toEqual([]);
    document.removeEventListener('keydown', shortcut);
  });
});

describe('a focusable control in no layer', () => {
  it('is in the page and takes the focus, unless the game opts out', () => {
    const [play, quit, picture] = [focusable('Play'), focusable('Quit'), focusable('Picture')];
    picture.accessible = false;
    frame();
    expect(names()).toEqual(['Play', 'Quit']);
    button('Play').focus();
    expect([play.isFocused, plugin.active]).toEqual([true, true]);
    expect(button('Play').style.outline).toContain('none');
    plugin.setFocus(quit);
    expect([play.isFocused, quit.isFocused, document.activeElement]).toEqual([false, true, button('Quit')]);
  });

  it('is where the first Tab goes when the mouse was on it, unless it is behind a popup', () => {
    const play = focusable('Play');
    frame();
    plugin.setFocus(play);
    const popup = app.popups.view.addChild(new Container());
    frame();
    expect(key(document.body, 'keydown', 'Tab')).toBe(true);
    expect(play.isFocused).toBe(false);
    app.popups.view.removeChild(popup);
    frame();
    expect(key(document.body, 'keydown', 'Tab')).toBe(false);
    expect(document.activeElement).toBe(button('Play'));
  });

  it('follows its layer once it is in one', () => {
    plugin.addFocusLayer('game', true, focusable('Play'));
    plugin.addFocusLayer('menu', false, focusable('Quit'));
    frame();
    expect(names()).toEqual(['Play']);
    plugin.setFocusLayer('menu');
    frame();
    expect(names()).toEqual(['Quit']);
  });

  it('keeps its own setting for accessible while layers come and go', () => {
    const [play, picture] = [focusable('Play'), focusable('Picture')];
    plugin.addFocusLayer('game', true, [play, picture]);
    picture.accessible = false;
    plugin.addFocusLayer('menu', true, focusable('Quit'));
    plugin.setFocusLayer('game');
    frame();
    expect(names()).toEqual(['Play']);
    plugin.removeFocusable(play);
    plugin.removeAllFocusLayers();
    frame();
    expect(names()).toEqual(['Play', 'Quit']);
  });

  it('takes the focus of the page to the new layer', () => {
    const quit = focusable('Quit');
    plugin.addFocusLayer('game', true, focusable('Play'));
    plugin.addFocusLayer('menu', false, [focusable('Help'), quit]);
    frame();
    button('Play').focus();
    plugin.layers.get('menu')!.defaultFocusable = quit;
    plugin.setFocusLayer('menu');
    frame();
    expect([document.activeElement, quit.isFocused]).toEqual([button('Quit'), true]);
  });
});

describe('the focus manager', () => {
  it('follows the focus of the page, and leaves with it', () => {
    const play = focusable('Play');
    const click = vi.spyOn(play, 'click');
    plugin.addFocusLayer('menu', true, play);
    frame();
    button('Play').focus();
    expect([play.isFocused, plugin.active]).toEqual([true, true]);
    press(button('Play'));
    expect(click).toHaveBeenCalledOnce();
    button('Play').blur();
    expect(play.isFocused).toBe(false);
  });

  it('moves the focus of the page when the game moves the focus', () => {
    const [play, quit] = [focusable('Play'), focusable('Quit')];
    plugin.addFocusLayer('menu', true, [play, quit]);
    frame();
    plugin.setFocus(quit);
    expect(document.activeElement).toBe(document.body);
    button('Play').focus();
    plugin.setFocus(quit);
    expect(document.activeElement).toBe(button('Quit'));
    // A control that is not in the page yet gets the focus as soon as it is.
    const late = focusable('Late');
    plugin.addFocusable(late);
    plugin.setFocus(late);
    frame();
    expect(document.activeElement).toBe(button('Late'));
  });

  it('starts at the control the game chose, from a page where nothing has the focus', () => {
    const [play, quit] = [focusable('Play'), focusable('Quit')];
    plugin.addFocusLayer('menu', true, [play, quit]);
    plugin.setFocus(quit);
    frame();
    expect(key(document.body, 'keydown', 'Tab')).toBe(false);
    expect(document.activeElement).toBe(button('Quit'));
    // From here on the Tab key is the browser's.
    expect(key(button('Quit'), 'keydown', 'Tab')).toBe(true);
  });

  it('puts the controls in the order of the layer, between the others', () => {
    plain('Help');
    const [a, b, c] = [focusable('A'), focusable('B'), focusable('C')];
    plain('Credits');
    plugin.addFocusLayer('menu', true, [c, a]);
    plugin.addFocusable(b, 'menu', true);
    frame();
    expect(names()).toEqual(['Help', 'B', 'C', 'A', 'Credits']);
  });

  it('follows a control that moves to another place among the others', () => {
    plain('A');
    const last = plain('B').control;
    frame();
    stage.setChildIndex(last, 0);
    frame();
    expect(names()).toEqual(['B', 'A']);
  });

  it('does not move the button that has the focus', () => {
    plain('B');
    const last = plain('C').control;
    frame();
    button('B').focus();
    const before = vi.spyOn(button('B'), 'before');
    const first = plain('A').control;
    stage.addChildAt(first, 0);
    stage.addChildAt(last, 1);
    frame();
    expect(names()).toEqual(['A', 'C', 'B']);
    expect(document.activeElement).toBe(button('B'));
    expect(before).toHaveBeenCalled();
  });

  it('lists a control that is in the current layer and in another one', () => {
    const [shared, play] = [focusable('Shared'), focusable('Play')];
    plugin.addFocusLayer('game', true, [shared, play]);
    plugin.addFocusLayer('dialog', true, shared);
    frame();
    expect(names()).toEqual(['Shared']);
  });

  it('keeps the focus of the page while the mouse moves, and drops it on a click', () => {
    const play = focusable('Play');
    plugin.addFocusLayer('menu', true, play);
    frame();
    button('Play').focus();
    document.dispatchEvent(Object.assign(new MouseEvent('mousemove'), { movementX: 5 }));
    expect([plugin.active, document.activeElement === button('Play')]).toEqual([false, true]);
    press(button('Play'));
    expect(plugin.active).toBe(true);
    document.dispatchEvent(new PointerEvent('pointerdown'));
    expect([plugin.active, document.activeElement === document.body]).toEqual([false, true]);
  });

  it('drops the focus before a touch reaches the game, so that the touch is not cancelled', () => {
    const control = focusable('Play');
    frame();
    button('Play').focus();
    const blur = vi.spyOn(control, 'blur');
    const before = vi.fn(() => expect(blur).toHaveBeenCalled());
    app.canvas.addEventListener('pointerdown', before);
    app.canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
    expect(before).toHaveBeenCalledOnce();
  });
});

describe('a popup', () => {
  /** Opens a popup the way PopupManagerPlugin does: in its view first, and current when its entrance is over. */
  const open = () => {
    const popup = app.popups.view.addChild(new Container());
    const close = plain('Close', popup);
    frame();
    app.popups.current = popup;
    frame();
    return { popup, close };
  };
  const shut = (popup: Container) => {
    app.popups.view.removeChild(popup);
    app.popups.current = undefined;
    frame();
  };

  it('hides the controls behind it, takes the focus and gives it back', () => {
    plain('Play');
    plain('Shop');
    frame();
    button('Shop').focus();
    const { popup } = open();
    expect(names()).toEqual(['Close']);
    expect(document.activeElement).toBe(button('Close'));
    shut(popup);
    expect(names()).toEqual(['Play', 'Shop']);
    expect(document.activeElement).toBe(button('Shop'));
  });

  it('leaves the focus alone while the player types in a form next to the game', () => {
    const chat = document.body.appendChild(document.createElement('input'));
    const play = focusable('Play');
    plugin.addFocusLayer('menu', true, play);
    frame();
    button('Play').focus();
    chat.focus();
    const { popup } = open();
    plugin.setFocus(play);
    shut(popup);
    expect(document.activeElement).toBe(chat);
    expect(play.isFocused).toBe(false);
  });

  it('leaves the focus alone for a player with a mouse', () => {
    plain('Play');
    frame();
    const { popup } = open();
    expect(document.activeElement).toBe(document.body);
    shut(popup);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('accessibility: false', () => {
  it('makes no page buttons, and the focus manager follows the Tab key itself', () => {
    plugin.destroy();
    start({ accessibility: false });
    const [play, quit] = [focusable('Play'), focusable('Quit')];
    plugin.addFocusLayer('menu');
    plugin.addFocusable([play, quit], 'menu', true);
    frame();
    expect(buttons()).toEqual([]);
    expect(key(window, 'keydown', 'Tab')).toBe(false);
    expect(play.isFocused).toBe(true);
    key(window, 'keydown', 'Tab');
    expect(quit.isFocused).toBe(true);
  });
});
