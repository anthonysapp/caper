import type { Container, EventSystem, Rectangle } from 'pixi.js';
import { Bounds, EventBoundary, FederatedPointerEvent, HTMLText, Matrix, Point } from 'pixi.js';
import type { IApplication } from '../../core';
import { isDev, Logger } from '../../utils';

/** A game object that Pixi made a page button for. */
type Control = Container & {
  _accessibleDiv?: HTMLElement | null;
  /** False on a control that does nothing now, such as a disabled `Button`. */
  enabled?: boolean;
  focusEnabled?: boolean;
  /** The real text field that an `Input` opens while the player types. */
  domElement?: HTMLElement | null;
};

/** The parts of Pixi's accessibility system that it does not make public. */
type PixiAccessibility = {
  _children: Control[];
  _div: HTMLElement;
  _canvasObserver: { updateTranslation: () => void };
  _deactivateOnMouseMove: boolean;
  _isMobileAccessibility: boolean;
  _androidUpdateFrequency: number;
  _destroyTouchHook(): void;
  _updateAccessibleObjects(container: Container): void;
  _capHitArea(box: Rectangle): void;
  setAccessibilityEnabled(enabled: boolean): void;
};

export type PageButtonsHost = {
  /** The controls of the current focus layer, in order. */
  focusables(): readonly Container[];
  /** The controls of the other focus layers. They are not listed. */
  unreachable(): ReadonlySet<Container>;
  /** True when the focus manager shows the focus of this control. Other objects get the browser's outline. */
  shows(control: Container): boolean;
  /** True while the player uses the keyboard or a screen reader. */
  byKeys(): boolean;
  /** The player moved to this control. */
  enter(control: Container): void;
  /** The player moved out of the game's controls. */
  leave(): void;
};

const POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
/** The click of a tap comes within this time after the finger is up, in milliseconds. */
const TAP_TIME = 1000;
/** No finger is this fast, in milliseconds. The iPhone's screen reader is. */
const SHORTEST_TAP = 20;
/** The iPhone's screen reader touches and clicks in one go: well within this time, in milliseconds. */
const SAME_PRESS = 100;

/**
 * Keeps Pixi's page buttons truthful.
 *
 * Pixi puts an invisible, real button in the page for every object with `accessible = true`. Browsers and screen
 * readers understand those. This class gives them the right name, state, order and place, hides the ones behind a
 * popup, ties them to the focus manager, and turns a key or screen reader press into one normal press in the game.
 * They do not catch the mouse or a finger, except while a screen reader is in use: it only finds a button under the
 * finger when that button would catch a touch.
 */
export class PageButtons {
  private readonly _pixi: PixiAccessibility;
  private readonly _layer: HTMLElement;
  /** The control whose page button has the focus. An `Input` keeps it while its text field is open. */
  private _current?: Control;
  /** The control that gets the focus as soon as its page button is there. */
  private _wanted?: Control;
  /** The object that was told the pointer is over it, because the focus manager does not show its focus. */
  private _hovered?: Control;
  private _held?: { control: Control; key: string; cancelled: boolean };
  /** The controls that Pixi met in this frame, in the order of the scene. */
  private _scene: Control[] = [];
  /** Every control in page order, and what that order was made from. */
  private _sorted: Control[] = [];
  private _sortedFrom: Container[][] = [[], []];
  /** Each open popup, where the focus was before it, and whether the focus went in. */
  private _popups = new Map<Container, { from?: Control; entered: boolean }>();
  private _unnamed = new WeakSet<Container>();
  /** True when the page buttons catch a touch: from a press by a screen reader on, until a real mouse or finger. */
  private _catching = false;
  private _catchTimer?: ReturnType<typeof setTimeout>;
  private _pointerTime = -Infinity;
  private _downTime = -Infinity;
  /** What a touch hit in the game a moment ago, and everything around it. */
  private _touched: Container[] = [];
  private _place = { x: 0, y: 0, transform: '' };

  constructor(
    private readonly _app: IApplication,
    private readonly _host: PageButtonsHost,
  ) {
    this._pixi = _app.renderer.accessibility as unknown as PixiAccessibility;
    // On phones Pixi adds a red button to the page that has to be found first.
    this._pixi._destroyTouchHook();
    this._pixi._isMobileAccessibility = false;
    // On Android Pixi updates its buttons only twice a second.
    this._pixi._androidUpdateFrequency = 0;
    // Off first: Pixi does not follow the game when it was switched on before the canvas was in the page.
    this._pixi.setAccessibilityEnabled(false);
    this._pixi._deactivateOnMouseMove = false;
    this._pixi.setAccessibilityEnabled(true);
    this._layer = this._pixi._div;
    this._layer.className = 'caper-page-buttons';
    this._layer.style.transformOrigin = '0 0';
    this._pixi._canvasObserver.updateTranslation = () => this._placeLayer();
    // Pixi walks the scene in every frame, and calls this for each object it meets.
    const visit = this._pixi._updateAccessibleObjects;
    this._pixi._updateAccessibleObjects = (container) => {
      if (container.accessible && container.visible && container.accessibleChildren) this._scene.push(container);
      visit.call(this._pixi, container);
    };
    this._pixi._capHitArea = (box) => this._keepInside(box);
    _app.renderer.runners.prerender.add(this);
    _app.renderer.runners.postrender.add(this);

    // All in the capture phase, so that Pixi's own listeners on the buttons do not run as well.
    this._layer.addEventListener('focus', this._onFocus, true);
    this._layer.addEventListener('focusout', this._onFocusOut, true);
    this._layer.addEventListener('keydown', this._onKeyDown, true);
    this._layer.addEventListener('click', this._onClick, true);
    this._layer.parentNode?.addEventListener('keydown', this._onFieldKeyDown, true);
    this._layer.parentNode?.addEventListener('blur', this._onFieldBlur, true);
    for (const type of POINTER_EVENTS) window.addEventListener(type, this._onPointer, true);
  }

  destroy(): void {
    this._app.renderer.runners.prerender.remove(this);
    this._app.renderer.runners.postrender.remove(this);
    this._layer.removeEventListener('focus', this._onFocus, true);
    this._layer.removeEventListener('focusout', this._onFocusOut, true);
    this._layer.removeEventListener('keydown', this._onKeyDown, true);
    this._layer.removeEventListener('click', this._onClick, true);
    this._layer.parentNode?.removeEventListener('keydown', this._onFieldKeyDown, true);
    this._layer.parentNode?.removeEventListener('blur', this._onFieldBlur, true);
    window.removeEventListener('keyup', this._onKeyUp, true);
    for (const type of POINTER_EVENTS) window.removeEventListener(type, this._onPointer, true);
    clearTimeout(this._catchTimer);
    this._pixi.setAccessibilityEnabled(false);
  }

  /** True when another part of the page has the focus, such as a form or a chat box next to the game. */
  get isFocusElsewhere(): boolean {
    let at = document.activeElement;
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
    if (!at || at === document.body || at === this._app.renderer.canvas) return false;
    return !at.contains(this._layer) && !this._layer.contains(at) && !this._ownerOf(at);
  }

  /** True when the player can move to this control now: it is in the page, and not behind a popup. */
  has(control: Container): boolean {
    const div = (control as Control)._accessibleDiv;
    return !!div && div.style.display !== 'none';
  }

  /** Moves the focus of the page to this control, now or as soon as it has a page button. */
  focus(control: Container): void {
    this._wanted = control as Control;
    this._moveFocus();
  }

  /** Takes the focus of the page away from the game's controls. */
  blur(): void {
    this._wanted = undefined;
    this._current?._accessibleDiv?.blur();
    this._left();
  }

  /** Runs before each frame, when reading positions costs the browser no extra layout. */
  prerender(): void {
    this._scene = [];
    this._placeLayer();
  }

  private _placeLayer(): void {
    const canvas = this._app.renderer.canvas as HTMLCanvasElement;
    if (!this._layer.isConnected) return;
    const parent = canvas.parentElement;
    // The page can scale the game's element. The layer is inside it, so it gets that scale for free.
    const pageScale = (parent && parent.getBoundingClientRect().width / parent.offsetWidth) || 1;
    const target = canvas.getBoundingClientRect();
    const layer = this._layer.getBoundingClientRect();
    const [dx, dy] = [target.left - layer.left, target.top - layer.top];
    if (Math.abs(dx) > 0.01) this._place.x += dx / pageScale;
    if (Math.abs(dy) > 0.01) this._place.y += dy / pageScale;
    const { width, height } = this._app.renderer.screen;
    const transform =
      `translate(${this._place.x}px, ${this._place.y}px) ` +
      `scale(${target.width / pageScale / width}, ${target.height / pageScale / height})`;
    if (transform !== this._place.transform) {
      this._place.transform = this._layer.style.transform = transform;
    }
  }

  /** Runs after each frame, right after Pixi added, moved and removed its page buttons. */
  postrender(): void {
    if (!this._app.renderer.renderingToScreen) return;
    const popup = this._topPopup();
    const unreachable = this._host.unreachable();
    const unnamed: Control[] = [];
    for (const control of this._pixi._children) {
      const div = control._accessibleDiv;
      if (!div) continue;
      if (!this._describe(control, div) && !this._unnamed.has(control)) unnamed.push(control);
      this._fitHitArea(control, div);
      const hidden = (popup !== undefined && !isInside(control, popup)) || unreachable.has(control);
      if (hidden && control === this._current) {
        div.blur();
        this._left();
      }
      setStyle(div, 'display', hidden ? 'none' : '');
      setStyle(div, 'outline', this._host.shows(control) ? 'none' : '');
    }
    if (isDev && unnamed.length) {
      for (const control of unnamed) this._unnamed.add(control);
      Logger.warn('A screen reader has no name to say for these controls. Set their accessibleTitle.', ...unnamed);
    }
    this._sort(this._host.focusables());
    if (this._current && !this._current._accessibleDiv) this._left();
    this._enterPopup(popup);
    this._moveFocus();
  }

  /** Returns the name of the control. */
  private _describe(control: Control, div: HTMLElement): string {
    const name = control.accessibleTitle || control.accessibleText || control.accessibleHint || visibleText(control);
    if (div.tagName === 'BUTTON') {
      setAttribute(div, 'aria-label', name);
    } else if (div.textContent !== name) {
      div.textContent = name;
    }
    const hint = control.accessibleHint;
    setAttribute(div, 'title', hint && hint !== name ? hint : null);
    setAttribute(div, 'aria-live', null);
    setAttribute(div, 'aria-disabled', control.enabled === false ? 'true' : null);
    // Text to read, such as a <p>, is not a stop for the Tab key. Safari skips a button that has no tabindex at all.
    const isStop = div.tagName === 'BUTTON' || control.isInteractive();
    setAttribute(
      div,
      'tabindex',
      !isStop ? null : control.enabled === false || control.focusEnabled === false ? '-1' : '0',
    );
    setStyle(div, 'pointerEvents', this._catching ? 'auto' : 'none');
    // Otherwise it is wider than its control: a browser gives a button room around its text.
    setStyle(div, 'padding', '0px');
    setStyle(div, 'overflow', 'hidden');
    return name;
  }

  /** Pixi reads every hit area as an upright rectangle from its top left. This is where it really is. */
  private _fitHitArea(control: Container, div: HTMLElement): void {
    if (!control.hitArea) return;
    const area = (control.hitArea as { getBounds?(): Rectangle }).getBounds?.();
    // An area made by the game only says what is inside it, so the page button covers what is drawn.
    const bounds = area ? new Bounds() : control.getBounds();
    if (area) bounds.addRect(area, control.getGlobalTransform(new Matrix(), false));
    const box = bounds.rectangle;
    this._keepInside(box);
    div.style.left = `${box.x}px`;
    div.style.top = `${box.y}px`;
    div.style.width = `${box.width}px`;
    div.style.height = `${box.height}px`;
  }

  /**
   * A control that is off the screen stays in the list, with its page button at the edge of the game. Further out,
   * the browser would scroll the page to it, and the game would slide away.
   */
  private _keepInside(box: Rectangle): void {
    const { width, height } = this._app.renderer.screen;
    const right = Math.min(Math.max(box.x + box.width, 1), width);
    const bottom = Math.min(Math.max(box.y + box.height, 1), height);
    box.x = Math.min(Math.max(box.x, 0), width - 1);
    box.y = Math.min(Math.max(box.y, 0), height - 1);
    box.width = right - box.x;
    box.height = bottom - box.y;
  }

  /** Puts the page buttons in the order of the scene, and the ones of the focus layer in the order of the layer. */
  private _sort(layered: readonly Container[]): void {
    const scene = this._scene;
    if (isSame(this._sortedFrom[0], scene) && isSame(this._sortedFrom[1], layered)) return;
    this._sortedFrom = [scene, [...layered]];

    const found = new Set<Container>(scene);
    const inLayer = layered.filter((control) => found.has(control)) as Control[];
    const layerSet = new Set<Container>(inLayer);
    let next = 0;
    this._sorted = scene.map((control) => (layerSet.has(control) ? inLayer[next++] : control));

    // A page button that is moved loses the focus. So the one that has it stays, and the others go around it.
    const divs = this._sorted.map((control) => control._accessibleDiv!);
    const fixed = Math.max(0, this._current ? this._sorted.indexOf(this._current) : 0);
    for (let i = fixed - 1; i >= 0; i--) {
      if (divs[i].nextSibling !== divs[i + 1]) divs[i + 1].before(divs[i]);
    }
    for (let i = fixed + 1; i < divs.length; i++) {
      if (divs[i].previousSibling !== divs[i - 1]) divs[i - 1].after(divs[i]);
    }
  }

  /** The popup in front, from the start of its entrance to the end of its exit. */
  private _topPopup(): Container | undefined {
    const view = this._app.popups?.view;
    for (const [popup, { from }] of this._popups) {
      if (popup.parent === view && !popup.destroyed) continue;
      this._popups.delete(popup);
      if (from && !from.destroyed) this._wanted = from;
    }
    const top = view?.children[view.children.length - 1] as Container | undefined;
    if (top && !this._popups.has(top)) this._popups.set(top, { from: this._current, entered: false });
    return top;
  }

  /** Moves the focus into a popup that just opened, unless the focus manager already did. */
  private _enterPopup(popup: Container | undefined): void {
    const state = popup && this._popups.get(popup);
    if (!state || state.entered || (this._app.popups.current as unknown) !== popup) return;
    if (!this._host.byKeys() || (this._current && isInside(this._current, popup))) {
      state.entered = true;
    } else if (!this._wanted || !isInside(this._wanted, popup)) {
      this._wanted = this._sorted.find((control) => isInside(control, popup) && control._accessibleDiv?.tabIndex === 0);
    }
  }

  private _moveFocus(): void {
    const control = this._wanted;
    if (!control) return;
    if (control.destroyed || !this._host.byKeys()) {
      this._wanted = undefined;
      return;
    }
    const div = control._accessibleDiv;
    if (!div || div.style.display === 'none') return;
    this._wanted = undefined;
    if ((this._layer.getRootNode() as Document | ShadowRoot).activeElement === div) return;
    div.focus({ preventScroll: true });
    // The browser sends no focus event while its window is in the background.
    this._enter(control);
  }

  private _enter(control: Control): void {
    this._wanted = undefined;
    this._current = control;
    this._host.enter(control);
    this._hover(this._host.shows(control) ? undefined : control);
  }

  private _left(): void {
    if (!this._current) return;
    this._cancelPress();
    this._current = undefined;
    this._hover(undefined);
    this._host.leave();
  }

  /** Lets an object that is not focusable show its hover look while it has the focus. */
  private _hover(control: Control | undefined): void {
    const before = this._hovered;
    if (before === control) return;
    this._hovered = control;
    if (before) this._send(before, 'pointerout', 'mouseout');
    if (control) this._send(control, 'pointerover', 'mouseover');
  }

  private _onFocus = (event: FocusEvent): void => {
    event.stopPropagation();
    const control = controlOf(event);
    if (control) this._enter(control);
  };

  private _onFocusOut = (event: FocusEvent): void => {
    event.stopPropagation();
    const to = event.relatedTarget as HTMLElement | null;
    this._cancelPress();
    // To another control, which gets its own event, or to the text field of this one.
    if (to && (this._layer.contains(to) || to === this._current?.domElement)) return;
    this._left();
  };

  private _onKeyDown = (event: KeyboardEvent): void => {
    const control = controlOf(event);
    if (!control || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    // A shortcut of the game, such as Ctrl+Enter.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // One press does one thing: the page button takes it, and the game's own shortcuts do not see it.
    event.stopPropagation();
    if (event.repeat || !this._canPress(control)) return;
    // The key was let go where the page could not see it, for example in another window.
    if (this._held?.key === event.key) this._cancelPress();
    if (this._held && !this._held.cancelled) return;
    this._enter(control);
    this._held = { control, key: event.key, cancelled: false };
    window.addEventListener('keyup', this._onKeyUp, true);
    this._send(control, 'pointerdown', 'mousedown');
  };

  private _onKeyUp = (event: KeyboardEvent): void => {
    if (event.key !== this._held?.key) return;
    event.preventDefault();
    event.stopPropagation();
    const { control, cancelled } = this._held;
    this._held = undefined;
    window.removeEventListener('keyup', this._onKeyUp, true);
    if (!cancelled) this._release(control);
  };

  /** Does not wait for the next frame: the game may be paused, and the next touch may be faster. */
  private _catch(catching: boolean): void {
    clearTimeout(this._catchTimer);
    this._catching = catching;
    for (const { _accessibleDiv: div } of this._pixi._children) {
      if (div) setStyle(div, 'pointerEvents', catching ? 'auto' : 'none');
    }
  }

  private _onPointer = (event: PointerEvent): void => {
    const { type, pointerType, timeStamp } = event;
    const finger = pointerType === 'touch' || pointerType === 'pen';
    // Android's screen reader presses like a mouse that never moved.
    if (!finger && type !== 'pointermove') return;
    this._pointerTime = timeStamp;
    if (!finger) {
      this._catch(false);
    } else if (type === 'pointerdown') {
      this._downTime = timeStamp;
      // The game does not see a touch on a page button. The button keeps it until the click.
      const caught = !!(event.composedPath()[0] as { container?: Control }).container;
      const touched = caught ? [] : this._hit(event);
      this._touched = touched;
      setTimeout(() => this._touched === touched && (this._touched = []), SAME_PRESS);
      this._catch(caught);
    } else if (type !== 'pointermove' && this._catching) {
      // No click comes after a drag.
      if (timeStamp - this._downTime >= SHORTEST_TAP) this._catchTimer = setTimeout(() => this._catch(false), TAP_TIME);
    }
  };

  /** What a touch hits in the game, and everything around it. */
  private _hit(event: PointerEvent): Container[] {
    const { events, lastObjectRendered } = this._app.renderer;
    const path: Container[] = [];
    if (event.composedPath()[0] !== (events as EventSystem).domElement) return path;
    const point = new Point();
    events.mapPositionToPoint(point, event.clientX, event.clientY);
    const hit = new EventBoundary(lastObjectRendered!).hitTest(point.x, point.y);
    for (let at: Container | null = hit; at; at = at.parent) path.push(at);
    return path;
  }

  /** A screen reader presses a button with a click. So does the first real tap after the screen reader was in use. */
  private _onClick = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    const control = controlOf(event);
    const tapped = event.timeStamp - this._pointerTime <= TAP_TIME;
    // The iPhone's screen reader touches the middle of the button first, and then clicks it. The game had the touch.
    const counted = !!control && this._touched.includes(control);
    this._touched = [];
    this._catch(!tapped || counted || this._pointerTime - this._downTime < SHORTEST_TAP);
    if (counted) return;
    if (!control || !this._canPress(control)) return;
    control._accessibleDiv?.focus({ preventScroll: true });
    this._enter(control);
    this._send(control, 'pointerdown', 'mousedown');
    this._release(control);
  };

  /** Tab in an open text field goes on from the page button of its control. */
  private _onFieldKeyDown = (event: Event): void => {
    if ((event as KeyboardEvent).key !== 'Tab') return;
    this._ownerOf(event.target)?._accessibleDiv?.focus({ preventScroll: true });
  };

  /** A text field that closes gives the focus back to the page button of its control. */
  private _onFieldBlur = (event: Event): void => {
    if ((event as FocusEvent).relatedTarget) return;
    if (this._current && this._ownerOf(event.target) === this._current) this._wanted = this._current;
  };

  /** The control that opened this text field. */
  private _ownerOf(field: EventTarget | null): Control | undefined {
    return field ? this._pixi._children.find((control) => control.domElement === field) : undefined;
  }

  /** False when the control was disabled, hidden or removed. A press that began before that is cancelled. */
  private _canPress(control: Control): boolean {
    if (control.destroyed || control.enabled === false) return false;
    for (let at: Container | null = control; at?.visible; at = at.parent) {
      if (at === this._app.renderer.lastObjectRendered) return true;
    }
    return false;
  }

  private _cancelPress(): void {
    if (!this._held || this._held.cancelled) return;
    this._held.cancelled = true;
    this._send(this._held.control, 'pointerupoutside', 'mouseupoutside');
  }

  private _release(control: Control): void {
    if (!this._canPress(control)) {
      this._send(control, 'pointerupoutside', 'mouseupoutside');
      return;
    }
    this._send(control, 'pointerup', 'mouseup');
    // Pixi sends both of these with the type 'click'.
    this._send(control, 'click', 'pointertap');
  }

  /** Sends one event under both names, the way Pixi does for a mouse, from the middle of the control. */
  private _send(control: Control, type: string, alias: string): void {
    if (control.destroyed) return;
    const { events, lastObjectRendered } = this._app.renderer;
    const boundary = (events as unknown as { rootBoundary: EventBoundary }).rootBoundary;
    boundary.rootTarget = lastObjectRendered!;
    const { x, y, width, height } = control.getBounds();
    const event = new FederatedPointerEvent(boundary);
    event.type = type;
    event.target = control;
    // No real pointer has this id.
    event.pointerId = -1;
    event.pointerType = 'mouse';
    event.isPrimary = true;
    event.button = 0;
    event.buttons = type === 'pointerdown' ? 1 : 0;
    event.detail = type === 'click' ? 1 : 0;
    event.timeStamp = performance.now();
    event.global.set(x + width / 2, y + height / 2);
    event.screen.copyFrom(event.global);
    event.client.copyFrom(event.global);
    boundary.dispatchEvent(event, type);
    // On a focusable control, a 'mouseover' asks the focus manager for the focus. It already has it.
    if (!control.destroyed && !(alias === 'mouseover' && 'focusIn' in control)) boundary.dispatchEvent(event, alias);
  }
}

function controlOf(event: Event): Control | undefined {
  return (event.target as { container?: Control } | null)?.container;
}

function isInside(control: Container, ancestor: Container): boolean {
  for (let at: Container | null = control; at; at = at.parent) if (at === ancestor) return true;
  return false;
}

function isSame(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function setAttribute(div: HTMLElement, name: string, value: string | null): void {
  if (value === null || (value === '' && name === 'aria-label')) {
    if (div.hasAttribute(name)) div.removeAttribute(name);
  } else if (div.getAttribute(name) !== value) {
    div.setAttribute(name, value);
  }
}

function setStyle(
  div: HTMLElement,
  name: 'display' | 'outline' | 'overflow' | 'padding' | 'pointerEvents',
  value: string,
): void {
  if (div.style[name] !== value) div.style[name] = value;
}

/** The text a player sees in a control, without the controls inside it and what `accessibleChildren: false` hides. */
function visibleText(control: Container): string {
  const words: string[] = [];
  const walk = (container: Container) => {
    if (!container.visible || (container !== control && !container.accessibleChildren)) return;
    const { text } = container as { text?: unknown };
    if (typeof text === 'string') words.push(container instanceof HTMLText ? text.replace(/<[^>]*>/g, ' ') : text);
    for (const child of container.children) if (!child.accessible) walk(child);
  };
  walk(control);
  return words.join(' ').replace(/\s+/g, ' ').trim();
}
