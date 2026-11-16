import { type DemoId, entryOf, jobNumber } from '@/shell/catalog';
import type { DemoSpec } from '@/shell/demo';
import { type DemoLayout, layoutDemo, type Rect } from '@/shell/layout';
import { go, goHome, nextOf, prevOf } from '@/shell/nav';
import { Front } from '@/theme';
import DemoPanel from '@/ui/front/DemoPanel';
import Link from '@/ui/front/Link';
import TopBar from '@/ui/front/TopBar';
import { type Container, defineScene, type IFocusable, Scene, type ScrollBox, type Size } from '@caperjs/core';
import type { Graphics } from 'pixi.js';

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
/** `.demo-footer` side padding. */
const STRIP_PAD = 26;
const RADIUS = 10;
const SHADOW = 6;

const isThumb = () => new URLSearchParams(window.location.search).get('thumb') === '1';
const typing = () =>
  document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;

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
  private panelGround?: Graphics;
  private matte?: Graphics;
  private chrome?: Container;
  private bar?: TopBar;
  private strip?: Container;
  private stripBg?: Graphics;
  private nextLink?: Link;
  private chromeFocus: IFocusable[] = [];
  private focusJoined = false;

  /** The demo sheet: controls, code and uses for the panel. */
  protected abstract demo(): DemoSpec;

  /** The catalog id; every demo scene has one. */
  protected get demoId(): DemoId {
    return this.id as DemoId;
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
      this.panelBox = this.add.scrollBox({ width: 1, height: 1, clip: false });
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
    this.joinFocus();
    this.place();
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
    this.resizeStage(this.stageSize);
  }

  // ---------------------------------------------------------------- chrome

  /** Bar, nav strip and (framed) panel for the current mode. Rebuilt when the mode flips. */
  private buildChrome() {
    const chrome = this.chrome!;
    const phone = this.layoutInfo.mode === 'phone';
    this.clearChromeFocus();
    chrome.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.panel?.destroy({ children: true });
    this.panel = undefined;

    this.panel = this.panelBox!.content.add.existing(
      new DemoPanel({
        entry: entryOf(this.demoId),
        spec: this.spec,
        width: this.layoutInfo.panel.width,
        height: phone ? undefined : this.layoutInfo.panel.height,
      }),
    );
    // The code block grows and shrinks (live line, Show all); the scroll range follows.
    this.panel.code.onSizeChange.connect(() => this.panelBox!.refresh());
    this.panelBox!.scroll = 0;

    this.bar = chrome.add.existing(new TopBar({ mode: 'demo', phone }));
    this.bar.onHome.connect(() => goHome());

    this.stripBg = chrome.add.graphics();
    this.strip = chrome.add.container();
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
    if (!phone) {
      link('Back to the shelf', 'left', () => goHome());
    }
    if (prev) {
      const name = `${jobNumber(prev)} ${entryOf(prev).name}`;
      link(phone ? name : `Previous: ${name}`, phone ? 'left' : undefined, () => go(prev));
    }
    this.nextLink = next
      ? link(`${phone ? '' : 'Next: '}${jobNumber(next)} ${entryOf(next).name}`, 'right', () => go(next))
      : undefined;

    this.chromeFocus = [...this.bar.focusables, ...this.panel.focusables, ...links];
    if (this.focusJoined) {
      this.joinFocus();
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
    const pad = L.mode === 'phone' ? 16 : STRIP_PAD;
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
      box.setSize(L.panel.width + SHADOW, L.panel.height);
    } else {
      this.panel!.setHeight(L.panel.height);
      box.setSize(L.panel.width + SHADOW, L.panel.height + SHADOW);
    }
    box.refresh();
    this.panelGround!.clear()
      .rect(box.x, box.y, L.panel.width + SHADOW, L.panel.height + (L.mode === 'phone' ? 0 : SHADOW))
      .fill(Front.brine);
    this.drawMatte();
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
    const { frame, stage, panel } = L;
    const ox = -L.width / 2;
    const oy = -L.height / 2;
    const hole = () => g.rect(ox + stage.x, oy + stage.y, stage.width, stage.height).cut();
    const g = this.matte.clear();
    g.rect(ox, oy, L.width, L.height).fill(Front.brine);
    hole();
    g.rect(ox + panel.x, oy + panel.y, panel.width + SHADOW, panel.height).cut();
    g.roundRect(ox + frame.x + SHADOW, oy + frame.y + SHADOW, frame.width, frame.height, RADIUS).fill(Front.deepBrine);
    hole();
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
