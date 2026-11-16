import { catalog, type DemoId, entryOf, jobNumber } from '@/shell/catalog';
import type { DemoSpec } from '@/shell/demo';
import { type DemoLayout, layoutDemo, type Rect } from '@/shell/layout';
import { go, goHome, nextOf, prevOf } from '@/shell/nav';
import { CaperColors, Front } from '@/theme';
import DemoPanel from '@/ui/front/DemoPanel';
import Link from '@/ui/front/Link';
import TopBar from '@/ui/front/TopBar';
import { FONT_BODY, FONT_DISPLAY } from '@/utils/Constants';
import {
  type Container,
  defineScene,
  type FlexContainer,
  type IFocusable,
  Scene,
  type ScrollBox,
  type Size,
} from '@caperjs/core';
import type { GUI } from 'dat.gui';
import { type Graphics, type Sprite, type Text, Texture } from 'pixi.js';

export const scene = defineScene({
  id: 'demo-base',
  dynamic: false,
  active: false,
});

/**
 * How the stage is shown. `framed`: the class has `demo()`, the stage is the hole in the matte with the
 * panel beside it. `legacy`: not converted yet, the old full-screen `BaseScene` surface under the bar and
 * nav strip (removed in T13). `bare`: `?thumb=1`, the whole canvas and no chrome (thumbnail capture).
 */
export type StageMode = 'framed' | 'legacy' | 'bare';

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
 * sizes it from `this.stageSize`, re-flows it in `resizeStage(size)`, and opts into the frame with a
 * `demo()` method. Scenes without `demo()` keep the old `BaseScene` surface (`title`, `subtitle`,
 * `config`, `gui`, `addGUI()`, `configureGUI()`) in `legacy` mode.
 */
export default class DemoScene extends Scene {
  // Legacy surface (old BaseScene), used only when the class has no `demo()`.
  protected readonly title: string;
  protected readonly subtitle: string;
  protected titleContainer: FlexContainer;
  protected gui: GUI;
  protected config: any;
  protected _bg: Graphics;
  protected _title: Text;
  protected _subtitle: Text;
  protected _headerBg: Sprite;

  /** The demo's content goes here. Origin is the centre of the stage rect. */
  protected stage: Container;
  /** The stage rect's size, current as of the last `resizeStage`. */
  protected stageSize: Size = { width: 0, height: 0 };
  protected stageMode: StageMode;
  /** The right-hand panel (framed mode only). */
  protected panel?: DemoPanel;

  private layoutInfo: DemoLayout;
  private spec?: DemoSpec;
  private backdrop?: Graphics;
  private panelBox?: ScrollBox;
  private matte?: Graphics;
  private chrome?: Container;
  private bar?: TopBar;
  private strip?: Container;
  private stripBg?: Graphics;
  private nextLink?: Link;
  private chromeFocus: IFocusable[] = [];
  private focusJoined = false;

  /** Optional: the demo sheet. Its presence puts the scene in `framed` mode. */
  protected demo?(): DemoSpec;

  get isMobile() {
    return this.app.size.width < 1200;
  }

  /** The catalog id; every demo scene has one. */
  protected get demoId(): DemoId {
    return this.id as DemoId;
  }

  /** Called with the new stage size on every resize. Converted demos re-flow here. */
  protected resizeStage(_size: Size): void {}

  public async initialize() {
    const framed = typeof this.demo === 'function';
    this.stageMode = isThumb() ? 'bare' : framed ? 'framed' : 'legacy';
    this.layoutInfo = layoutDemo(this.app.size);

    if (!framed) {
      this.buildLegacy();
    }
    if (this.stageMode === 'framed') {
      this.backdrop = this.add.graphics();
      this.panelBox = this.add.scrollBox({ width: 1, height: 1, clip: false });
    }
    this.stage = this.add.container({ label: 'Stage' });
    if (this.stageMode !== 'bare') {
      this.spec = framed ? this.demo!() : undefined;
      if (this.spec) {
        this.matte = this.add.graphics();
        this.matte.eventMode = 'none';
        this.matte.zIndex = MATTE_Z;
      }
      this.chrome = this.add.container({ label: 'Chrome' });
      this.chrome.zIndex = CHROME_Z;
      this.buildChrome();
      this.wireKeys();
      if (this.spec) {
        this.joinFocus();
      } else {
        // Legacy scenes build their own focus layer after this; join it once the scene is up.
        this.addSignalConnection(
          this.app.scenes.onSceneChangeComplete.connect(({ current }) => {
            if (current === this.id && !this.destroyed && !this.focusJoined) {
              this.joinFocus();
            }
          }),
        );
      }
    }
    this.place();

    if (!framed && this.config) {
      await this.addGUI();
      this.configureGUI();
    }
  }

  public destroy() {
    if (this.gui) {
      this.gui.destroy();
    }
    super.destroy();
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
    if (this.stageMode === 'legacy') {
      return { x: 0, y: L.barHeight, width: L.width, height: L.height - L.barHeight };
    }
    return { x: 0, y: 0, width: L.width, height: L.height };
  }

  private place() {
    const L = this.layoutInfo;
    const ox = -L.width / 2;
    const oy = -L.height / 2;
    if (!this.spec) {
      this.layoutLegacy();
    }
    if (this.chrome) {
      this.placeChrome();
    }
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

    if (this.spec) {
      const panel = new DemoPanel({
        entry: entryOf(this.demoId),
        spec: this.spec,
        width: this.layoutInfo.panel.width,
        height: phone ? undefined : this.layoutInfo.panel.height,
      });
      this.panel = phone ? this.panelBox!.content.add.existing(panel) : chrome.add.existing(panel);
    }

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

    this.chromeFocus = [...this.bar.focusables, ...(this.panel?.focusables ?? []), ...links];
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

    if (this.panel) {
      if (L.mode === 'phone') {
        this.panelBox!.position.set(-L.width / 2 + L.panel.x, -L.height / 2 + L.panel.y);
        this.panelBox!.setSize(L.panel.width + SHADOW, L.panel.height);
        this.panelBox!.refresh();
      } else {
        this.panel.position.set(L.panel.x, L.panel.y);
        this.panel.setHeight(L.panel.height);
      }
    }
    this.drawMatte();
  }

  /**
   * Brine over everything except the stage (and, on phone, the panel's scroll viewport), then the frame's
   * hard shadow and its Label ring. Hides whatever the demo draws outside the stage, without a mask.
   */
  private drawMatte() {
    if (!this.matte) {
      return;
    }
    const L = this.layoutInfo;
    const { frame, stage, panel } = L;
    const ox = -L.width / 2;
    const oy = -L.height / 2;
    const phone = L.mode === 'phone';
    const hole = () => g.rect(ox + stage.x, oy + stage.y, stage.width, stage.height).cut();
    const g = this.matte.clear();
    g.rect(ox, oy, L.width, L.height).fill(Front.brine);
    hole();
    if (phone) {
      g.rect(ox + panel.x, oy + panel.y, panel.width + SHADOW, panel.height).cut();
    }
    g.roundRect(ox + frame.x + SHADOW, oy + frame.y + SHADOW, frame.width, frame.height, RADIUS).fill(Front.deepBrine);
    hole();
    g.roundRect(ox + frame.x, oy + frame.y, frame.width, frame.height, RADIUS).fill(Front.label);
    hole();

    this.backdrop!.clear().rect(ox, oy, L.width, L.height).fill(Front.brine);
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

  // ---------------------------------------------------------------- legacy surface

  private buildLegacy() {
    this._bg = this.add.graphics();
    this._headerBg = this.add.sprite({
      asset: Texture.WHITE,
      tint: 0x0,
      width: this.app.size.width,
      height: 110,
      alpha: 0.1,
      anchor: 0,
    });
    this.titleContainer = this.add.flexContainer({
      flexDirection: 'column',
      width: this.app.size.width,
      height: 110,
      alignItems: 'flex-start',
      justifyContent: 'flex-start',
      label: 'Header',
    });
    this._title = this.titleContainer.add.text({
      text: (this.title ?? catalog.find((e) => e.id === this.id)?.name ?? this.id)?.toUpperCase(),
      style: { fontFamily: FONT_DISPLAY, fontSize: 36 },
    });
    this._subtitle = this.titleContainer.add.text({
      text: this.subtitle,
      style: { fontFamily: FONT_BODY, fontSize: 16 },
    });
  }

  private layoutLegacy() {
    if (!this._bg) {
      return;
    }
    const w = this.app.size.width;
    const h = this.app.size.height;
    const x0 = -w * 0.5;
    const y0 = -h * 0.5;
    const top = this.chrome ? this.layoutInfo.barHeight : 0;
    this._bg.clear();
    this._bg.rect(x0, y0, w, this.app.screen.height).fill({ color: CaperColors.ink });
    this._bg.setStrokeStyle({ width: 1, color: CaperColors.olive, alpha: 0.04 });
    for (let gx = x0 - (x0 % 32); gx < x0 + w; gx += 32) {
      this._bg.moveTo(gx, y0).lineTo(gx, y0 + h);
    }
    for (let gy = y0 - (y0 % 32); gy < y0 + h; gy += 32) {
      this._bg.moveTo(x0, gy).lineTo(x0 + w, gy);
    }
    this._bg.stroke();

    this.titleContainer.layoutWidth = w;
    this.titleContainer.x = x0 - 10;
    this.titleContainer.y = y0 + top + (top ? 24 : 60);
    this._title.x = this.isMobile ? 20 : 30;
    this._subtitle.x = this._title.x;
    this._headerBg.position.set(x0, y0 + top);
    this._headerBg.width = w;
    this._headerBg.height = this.titleContainer.height + (top ? 24 : 45);
  }

  protected async addGUI() {
    const dat = await import('dat.gui');
    this.gui = new dat.GUI({
      name: 'Controls',
      closeOnTop: true,
      closed: true,
      width: 200,
    });
    this.gui.domElement.id = 'gui';
    this.gui.domElement.style.marginRight = `0px`;
    this.app.canvas.parentNode?.appendChild(this.gui.domElement.parentNode!);
    // Under the top bar, so it does not cover Docs / GitHub.
    const top = this.chrome ? this.layoutInfo.barHeight : 0;
    (this.gui.domElement.parentNode as HTMLElement).style.cssText = `position: absolute;
    top: ${top}px;
    left: 0;
    right: 0;
    height: 0;
    z-index: 0;`;
  }

  protected configureGUI() {}
}
