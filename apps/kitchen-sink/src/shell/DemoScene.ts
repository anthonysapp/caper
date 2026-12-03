import { type DemoId, entryOf, jobNumber } from '@/shell/catalog';
import type { DemoSpec } from '@/shell/demo';
import { type DemoLayout, layoutDemo, type Rect, space } from '@/shell/layout';
import { go, goHome, nextOf, prevOf } from '@/shell/nav';
import { Front } from '@/theme';
import DemoPanel from '@/ui/front/DemoPanel';
import Link from '@/ui/front/Link';
import { PillButton } from '@/ui/front/PillButton';
import TopBar from '@/ui/front/TopBar';
import { FONT_CODE } from '@/utils/Constants';
import { Container, defineScene, type IFocusable, Scene, type ScrollBox, type Size } from '@caperjs/core';
import { EventsTicker, type Graphics, type Text } from 'pixi.js';

export const scene = defineScene({
  id: 'demo-base',
  dynamic: false,
  active: false,
});

/**
 * How the stage is shown. `framed`: the stage is the hole in the matte with the panel beside it.
 * `bare`: `?thumb=1`, the whole canvas and no chrome (thumbnail capture).
 */
export type StageMode = 'framed' | 'bare';

/** Matte and chrome sit above anything a demo adds to the scene. */
const MATTE_Z = 1000;
const CHROME_Z = 1001;
const STRIP_FONT = 14;
const RADIUS = 10;
const SHADOW = 6;
/**
 * Phone: the panel's clipped viewport reaches this far past the panel on the left and right, so focus
 * rings at the panel's edges are not cut off.
 */
const PHONE_BLEED = 8;
/** F-PhoneDemo `.wayfinding` (with more air): 20 under the code, 12 between the two 48px pills; 20 under them. */
const WAY_GAP = space.sm;
const WAY_TOP = space.lg;

/** The stage label's inset from the stage's top-left corner. */
const LABEL_INSET = 16;

const isThumb = () => new URLSearchParams(window.location.search).get('thumb') === '1';
const typing = () =>
  document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;

/**
 * The small status chip in the stage's top-left corner: code type on a Label block. Set `text` to update it.
 * Made with `DemoScene.addStageLabel`, which places it and hides it in bare mode (thumbnails).
 */
export class StageLabel extends Container {
  private bg: Graphics;
  private textNode: Text;

  constructor(text: string) {
    super();
    this.bg = this.add.graphics();
    this.textNode = this.add.text({
      text: '',
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.text = text;
  }

  get text(): string {
    return this.textNode.text;
  }

  set text(value: string) {
    this.textNode.text = value;
    this.bg.clear();
    if (value) {
      this.bg
        .roundRect(0, 0, Math.ceil(this.textNode.width) + 24, Math.ceil(this.textNode.height) + 18, 4)
        .fill(Front.label);
    }
  }
}

/**
 * Base class for every demo. A demo adds its content to `this.stage` (origin at the stage centre),
 * sizes it from `this.stageSize`, re-flows it in `resizeStage(size)`, and describes its panel in `demo()`.
 * `Props` is the scene's prop shape (`app.scenes.loadScene(id, props)`), as on `Scene<Props>`.
 */
export default abstract class DemoScene<Props = void> extends Scene<Props> {
  /** The demo's content goes here. Origin is the centre of the stage rect. */
  protected stage: Container;
  /** The stage rect's size, current as of the last `resizeStage`. */
  protected stageSize: Size = { width: 0, height: 0 };
  protected stageMode: StageMode;
  /** The right-hand panel (framed mode only), scrolled by `panelBox` when it is taller than its column. */
  protected panel?: DemoPanel;

  private layoutInfo: DemoLayout;
  private spec: DemoSpec;
  private backdrop: Graphics;
  private panelBox?: ScrollBox;
  /** Phone: the Previous / Next pills, scrolling under the panel. */
  private wayfinding?: Container;
  private panelClipped = false;
  private panelGround?: Graphics;
  private matte?: Graphics;
  private chrome?: Container;
  private bar?: TopBar;
  private strip?: Container;
  private stripBg?: Graphics;
  private nextLink?: Link;
  private chromeFocus: IFocusable[] = [];
  private focusJoined = false;
  private stageLabels: StageLabel[] = [];

  /** The demo sheet: controls, code and uses for the panel. */
  protected abstract demo(): DemoSpec;

  /** The catalog id; every demo scene has one. */
  protected get demoId(): DemoId {
    return this.id as DemoId;
  }

  /**
   * Adds the stage label (the status chip) to `this.stage`, kept in the stage's top-left corner on resize
   * and hidden in bare mode. Set its `text` to update it.
   */
  protected addStageLabel(text = ''): StageLabel {
    const label = this.stage.add.existing(new StageLabel(text));
    label.visible = this.stageMode !== 'bare';
    this.stageLabels.push(label);
    this.placeStageLabels();
    return label;
  }

  private placeStageLabels() {
    const { width, height } = this.stageSize;
    for (const label of this.stageLabels) {
      label.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
    }
  }

  /** Called with the new stage size on every resize. Converted demos re-flow here. */
  protected resizeStage(_size: Size): void {}

  public async initialize() {
    this.stageMode = isThumb() ? 'bare' : 'framed';
    this.layoutInfo = layoutDemo(this.app.size);

    // Brine behind everything, in both modes: transparent views (3D) show it as their sky.
    this.backdrop = this.add.graphics();
    this.stage = this.add.container({ label: 'Stage' });
    if (this.stageMode === 'framed') {
      // Above the stage, so a demo that draws past its stage (a scrolling level) never shows in the
      // panel's column. Under the matte, which cuts a hole for the panel's viewport and covers its
      // overflow (no mask). `panelGround` is the Brine behind the panel card inside that hole.
      this.panelGround = this.add.graphics();
      this.panelBox = this.makePanelBox();
      this.spec = this.demo();
      this.matte = this.add.graphics();
      this.matte.eventMode = 'none';
      this.matte.zIndex = MATTE_Z;
      this.chrome = this.add.container({ label: 'Chrome' });
      this.chrome.zIndex = CHROME_Z;
      this.buildChrome();
      this.wireKeys();
    }
    // Demos add their focusables to the scene's layer (`this.id`), so it exists in bare mode too.
    if (!this.app.focus.layers.has(this.id)) {
      this.app.focus.addFocusLayer(this.id);
    }
    this.place();
  }

  /**
   * The chrome joins the focus layer here, after the subclass's `initialize` has added the stage's
   * focusables, so Tab reaches the stage first, then bar, panel and strip. Subclasses that override
   * `enter()` must call `super.enter()`.
   */
  public enter() {
    this.joinFocus();
    return super.enter();
  }

  resize(size?: Size) {
    super.resize(size);
    if (!this.stage) {
      return;
    }
    const next = layoutDemo(this.app.size);
    const rebuild =
      next.mode !== this.layoutInfo.mode || (next.mode === 'phone' && next.width !== this.layoutInfo.width);
    this.layoutInfo = next;
    if (this.chrome && rebuild) {
      this.buildChrome();
    }
    this.place();
  }

  /** Where the stage is for the current mode, in screen coordinates. */
  private stageRect(): Rect {
    const L = this.layoutInfo;
    if (this.stageMode === 'framed') {
      return L.stage;
    }
    return { x: 0, y: 0, width: L.width, height: L.height };
  }

  private place() {
    const L = this.layoutInfo;
    const ox = -L.width / 2;
    const oy = -L.height / 2;
    if (this.chrome) {
      this.placeChrome();
    }
    this.backdrop.clear().rect(ox, oy, L.width, L.height).fill(Front.brine);
    const rect = this.stageRect();
    this.stage.position.set(ox + rect.x + rect.width / 2, oy + rect.y + rect.height / 2);
    this.stageSize = { width: rect.width, height: rect.height };
    this.placeStageLabels();
    this.resizeStage(this.stageSize);
  }

  // ---------------------------------------------------------------- chrome

  /**
   * The panel's scroll viewport. Desktop: `clip: false`, the matte covers its overflow. Phone: clipped,
   * because the stage hole sits right above the viewport and the matte cannot cover panel content that
   * scrolls up into it (and the stage must stay under the panel so its overflow stays hidden).
   */
  private makePanelBox(): ScrollBox {
    const phone = this.layoutInfo.mode === 'phone';
    const box = this.make.scrollBox({ width: 1, height: 1, clip: phone });
    this.panelClipped = phone;
    // Pixi re-tests hover only when the pointer moves; after a wheel or drag scroll, ask for one
    // re-test so a pill that slid away from under the pointer drops its ring.
    this.addSignalConnection(box.onScroll.connect(() => (EventsTicker.pauseUpdate = false)));
    return this.addChildAt(box, this.getChildIndex(this.panelGround!) + 1);
  }

  /** Bar, nav strip and (framed) panel for the current mode. Rebuilt when the mode flips. */
  private buildChrome() {
    const chrome = this.chrome!;
    const phone = this.layoutInfo.mode === 'phone';
    this.clearChromeFocus();
    chrome.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.panel?.destroy({ children: true });
    this.panel = undefined;
    this.wayfinding?.destroy({ children: true });
    this.wayfinding = undefined;
    if (phone !== this.panelClipped) {
      this.panelBox!.destroy({ children: true });
      this.panelBox = this.makePanelBox();
    }

    this.panel = this.panelBox!.content.add.existing(
      new DemoPanel({
        entry: entryOf(this.demoId),
        spec: this.spec,
        width: this.layoutInfo.panel.width,
        height: phone ? undefined : this.layoutInfo.panel.height,
        phone,
      }),
    );
    if (phone) {
      this.panel.x = PHONE_BLEED;
    }
    // The code block grows and shrinks (live line, Show all); the scroll range follows.
    this.panel.code.onSizeChange.connect(() => {
      this.placeWayfinding();
      this.panelBox!.refresh();
    });
    this.panelBox!.scroll = 0;

    this.bar = chrome.add.existing(new TopBar({ mode: 'demo', phone }));
    this.bar.onHome.connect(() => goHome());

    this.stripBg = chrome.add.graphics();
    this.strip = chrome.add.container();
    this.chromeFocus = [
      ...this.bar.focusables,
      ...this.panel.focusables,
      ...(phone ? this.buildWayfinding() : this.buildStrip()),
    ];
    if (this.focusJoined) {
      this.joinFocus();
    }
  }

  /** Desktop nav strip: "Back to the shelf", "Previous: 01 View 3D", "Next: 03 Level & Camera". */
  private buildStrip(): Link[] {
    const links: Link[] = [];
    const id = this.demoId;
    const prev = prevOf(id);
    const next = nextOf(id);
    const link = (text: string, arrow: 'left' | 'right' | undefined, onPress: () => void) => {
      const l = this.strip!.add.existing(new Link({ text, arrow, fontSize: STRIP_FONT }));
      l.onPress.connect(onPress);
      links.push(l);
      return l;
    };
    link('Back to the shelf', 'left', () => goHome());
    if (prev) {
      link(`Previous: ${jobNumber(prev)} ${entryOf(prev).name}`, undefined, () => go(prev));
    }
    this.nextLink = next ? link(`Next: ${jobNumber(next)} ${entryOf(next).name}`, 'right', () => go(next)) : undefined;
    return links;
  }

  /**
   * F-PhoneDemo `.wayfinding`: "Previous · 01" and "Next · 03" as two 48px outline pills, two across,
   * in the panel's scroll content under the code. The first demo has Next only (right column), the last
   * Previous only (left column). Returns the pills in reading order.
   */
  private buildWayfinding(): IFocusable[] {
    const id = this.demoId;
    const prev = prevOf(id);
    const next = nextOf(id);
    const width = this.layoutInfo.panel.width;
    const cell = Math.floor((width - WAY_GAP) / 2);
    const way = (this.wayfinding = this.panelBox!.content.add.container({ x: PHONE_BLEED }));
    const pills: IFocusable[] = [];
    const pill = (target: DemoId, text: string, arrow: 'left' | 'right', x: number) => {
      const button = way.add.existing(PillButton.make(way, 'outline', text, cell));
      button.accessibleTitle = `${arrow === 'left' ? 'Previous' : 'Next'}: ${jobNumber(target)} ${entryOf(target).name}`;
      button.x = x;
      // The arrow is strokes (as on Link); the label shifts over to keep the pair centred.
      const label = button.textLabel!;
      const s = 10;
      const gap = 6;
      label.x += ((arrow === 'left' ? 1 : -1) * (s + gap)) / 2;
      const ax = arrow === 'left' ? label.x - label.width / 2 - gap - s : label.x + label.width / 2 + gap;
      const y = button.view.height / 2;
      const g = button.add.graphics();
      const tip = arrow === 'left' ? ax : ax + s;
      const back = arrow === 'left' ? 1 : -1;
      g.moveTo(ax, y)
        .lineTo(ax + s, y)
        .moveTo(tip + back * 4.5, y - 4.5)
        .lineTo(tip, y)
        .lineTo(tip + back * 4.5, y + 4.5)
        .stroke({ width: 1.5, color: Front.label, cap: 'round', join: 'round' });
      button.onClick.connect(() => go(target));
      pills.push(button);
    };
    if (prev) {
      pill(prev, `Previous · ${jobNumber(prev)}`, 'left', 0);
    }
    if (next) {
      pill(next, `Next · ${jobNumber(next)}`, 'right', cell + WAY_GAP);
    }
    // A transparent block keeps 20px under the pills inside the scroll range.
    way.add.graphics().rect(0, 48, 1, WAY_TOP).fill({ color: 0, alpha: 0 });
    this.placeWayfinding();
    return pills;
  }

  private placeWayfinding() {
    if (this.wayfinding && this.panel) {
      this.wayfinding.y = this.panel.panelHeight + WAY_TOP;
    }
  }

  /** Adds the chrome to the scene's focus layer (bar, panel, strip, after the demo's own focusables). */
  private joinFocus() {
    if (!this.app.focus.layers.has(this.id)) {
      this.app.focus.addFocusLayer(this.id);
    }
    this.app.focus.add(this.chromeFocus, this.id);
    this.focusJoined = true;
  }

  private placeChrome() {
    const L = this.layoutInfo;
    const chrome = this.chrome!;
    chrome.position.set(-L.width / 2, -L.height / 2);
    this.bar?.resize();

    // Strip: back left, previous in the middle, next right (`justify-content: space-between`).
    const strip = this.strip!;
    strip.position.set(0, L.strip.y);
    this.stripBg!.clear().rect(0, L.strip.y, L.width, L.strip.height).fill(Front.brine);
    const links = strip.children as Link[];
    // The links line up with the stage's inner edge.
    const pad = L.frame.x + L.frameBorder;
    const total = links.reduce((sum, l) => sum + l.linkWidth, 0);
    const gap = links.length > 1 ? (L.width - pad * 2 - total) / (links.length - 1) : 0;
    let x = pad;
    for (const l of links) {
      l.position.set(Math.round(x), (L.strip.height - l.linkHeight) / 2);
      x += l.linkWidth + gap;
    }
    // A lone "next" (phone, first demo) goes right; a lone "previous" stays left.
    if (links.length === 1 && links[0] === this.nextLink) {
      links[0].x = L.width - pad - links[0].linkWidth;
    }

    // Desktop: the card fills its column and the viewport runs SHADOW past it, so a card that fits does
    // not scroll; the strip covers that sliver. A taller card scrolls with wheel, drag and focus.
    const box = this.panelBox!;
    box.position.set(-L.width / 2 + L.panel.x, -L.height / 2 + L.panel.y);
    if (L.mode === 'phone') {
      box.x -= PHONE_BLEED;
      box.setSize(L.panel.width + PHONE_BLEED * 2, L.panel.height);
    } else {
      this.panel!.setHeight(L.panel.height);
      box.setSize(L.panel.width + SHADOW, L.panel.height + SHADOW);
    }
    box.refresh();
    const view = this.panelView();
    this.panelGround!.clear()
      .rect(-L.width / 2 + view.x, -L.height / 2 + view.y, view.width, view.height + (L.mode === 'phone' ? 0 : SHADOW))
      .fill(Front.brine);
    this.drawMatte();
  }

  /** The panel's scroll viewport in screen coordinates (desktop: the card plus its shadow). */
  private panelView(): Rect {
    const { panel, mode } = this.layoutInfo;
    return mode === 'phone'
      ? { x: panel.x - PHONE_BLEED, y: panel.y, width: panel.width + PHONE_BLEED * 2, height: panel.height }
      : { x: panel.x, y: panel.y, width: panel.width + SHADOW, height: panel.height };
  }

  /**
   * Brine over everything except the stage and the panel's scroll viewport, then the frame's hard shadow
   * and its Label ring. Hides whatever the demo draws outside the stage (and the panel's overflow), without
   * a mask.
   */
  private drawMatte() {
    if (!this.matte) {
      return;
    }
    const L = this.layoutInfo;
    const { frame, stage } = L;
    const panel = this.panelView();
    const ox = -L.width / 2;
    const oy = -L.height / 2;
    // A hole must sit wholly inside the shape it is cut from, or Pixi drops the cut. The phone's 8px
    // frame leaves the stage's corner 2px from the shadow block's, outside its 10px rounding, so the
    // hole is rounded (4px clears it; the Label ring above covers the difference).
    const hole = (radius = 0) => g.roundRect(ox + stage.x, oy + stage.y, stage.width, stage.height, radius).cut();
    const g = this.matte.clear();
    g.rect(ox, oy, L.width, L.height).fill(Front.brine);
    hole();
    g.rect(ox + panel.x, oy + panel.y, panel.width, panel.height).cut();
    g.roundRect(ox + frame.x + SHADOW, oy + frame.y + SHADOW, frame.width, frame.height, RADIUS).fill(Front.deepBrine);
    hole(L.mode === 'phone' ? 4 : 0);
    g.roundRect(ox + frame.x, oy + frame.y, frame.width, frame.height, RADIUS).fill(Front.label);
    hole();
  }

  private clearChromeFocus() {
    if (this.chromeFocus.length) {
      this.app.focus.remove(this.chromeFocus);
      this.chromeFocus = [];
    }
  }

  /** Escape goes home, `[` and `]` walk the catalog (actions `back`, `previous`, `next` in caper.config.ts). */
  private wireKeys() {
    const id = this.demoId;
    const when = (run: () => void) => () => {
      if (!typing()) {
        run();
      }
    };
    this.addSignalConnection(
      this.app.actions('back').connect(when(() => goHome())),
      this.app.actions('previous').connect(
        when(() => {
          const prev = prevOf(id);
          if (prev) {
            go(prev);
          }
        }),
      ),
      this.app.actions('next').connect(
        when(() => {
          const next = nextOf(id);
          if (next) {
            go(next);
          }
        }),
      ),
    );
  }
}
