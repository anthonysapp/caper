import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_DISPLAY } from '@/utils/Constants';
import { Button, defineScene, type Size, Toast, type ToastConfig, Toaster, type ToastType } from '@caperjs/core';
import type { Text, Texture } from 'pixi.js';

export const scene = defineScene({
  id: 'ui-toaster',
  debug: {
    group: 'UI',
    label: 'Toaster',
    order: 5,
  },
});

type Corner = 'top left' | 'top right' | 'bottom right';

/** Ink disc with a Label cross; the scene bakes the texture before the first toast. */
class ToastCloseButton extends Button {
  static texture: Texture;

  constructor() {
    const texture = ToastCloseButton.texture;
    super({ cursor: 'pointer', textures: { default: texture, hover: texture, active: texture, disabled: texture } });
    this.accessibleTitle = 'Close';
  }
}

/**
 * Slides in from its own edge and shrinks on the way out.
 */
class CustomToast extends Toast {
  public getShowAnimation(): gsap.core.Timeline {
    const isCenter = this.toaster.toastPosition.indexOf('center') >= 0;
    const isLeftSide = this.toaster.toastPosition.indexOf('left') >= 0;

    if (isCenter) {
      const isTop = this.toaster.toastPosition.indexOf('top') >= 0;
      this.pivot.set(0, isTop ? 10 : -10);
    } else {
      this.pivot.set(isLeftSide ? 50 : -50, 0);
    }

    const tl = super.getShowAnimation();
    tl.to(this.pivot, { x: 0, y: 0, duration: 0.4, ease: 'power2.out' }, '<');
    return tl;
  }

  public getHideAnimation(): gsap.core.Timeline {
    const tl = super.getHideAnimation();
    tl.to(this.view.scale, { x: 0.5, y: 0.5, duration: 0.25, ease: 'power2.in' }, '<');
    return tl;
  }
}

/**
 * The core Toaster lays toasts out against the whole screen. This one is placed by the scene against the
 * stage rect instead (see `placeToaster`), so its own resize only re-stacks.
 */
class StageToaster extends Toaster {
  resize() {
    this.positionToasts(false);
  }
}

const MESSAGES: Record<ToastType, string> = {
  info: 'The kitchen opens at six.',
  success: 'Order up. Table four.',
  warning: 'Running low on capers.',
  // Tomato is not the only signal: the error says so in words.
  error: 'Error: the soup is off. Pull it.',
};

export default class UIToasterScene extends DemoScene {
  private toaster: StageToaster;
  private headline: Text;
  private corner: Corner = 'bottom right';
  private autoClose = true;
  private closeTexture: Texture;

  protected demo() {
    const toast = (label: string, type: ToastType) => ({
      label,
      line: `toaster.show({ type: '${type}', message });`,
      onPress: () => this.show(type),
    });
    const corner = (label: string, value: Corner) => ({
      label,
      line: `toaster.config.position = '${value}';`,
      onPress: () => this.setCorner(value),
    });
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            toast('Info', 'info'),
            toast('Success', 'success'),
            toast('Warning', 'warning'),
            toast('Error', 'error'),
          ],
        },
        {
          type: 'buttons',
          sticky: true,
          items: [
            corner('Top left', 'top left'),
            corner('Top right', 'top right'),
            corner('Bottom right', 'bottom right'),
          ],
        },
        {
          type: 'toggle',
          label: 'Auto close',
          value: this.autoClose,
          onChange: (on) => (this.autoClose = on),
        },
        {
          type: 'buttons',
          items: [{ label: 'Hide all', line: 'toaster.hideAll();', onPress: () => void this.toaster.hideAll() }],
        },
      ],
      code: [
        'const toaster = this.stage.add.existing(',
        '  new StageToaster(corner, toastConfig),',
        ');',
        'void this.toaster.show({',
        '  type,',
        '  message,',
        '});',
      ].join('\n'),
      liveLine: "toaster.config.position = 'bottom right';",
      uses: ['Toaster', 'toaster.show', 'Toast'],
      source: 'apps/kitchen-sink/src/scenes/ui/UIToasterScene.ts',
    });
  }

  async initialize() {
    await super.initialize();

    this.closeTexture = this.bakeCloseTexture();
    ToastCloseButton.texture = this.closeTexture;

    const toastConfig: Partial<ToastConfig> = {
      class: CustomToast,
      width: 300,
      height: 80,
      backgroundColor: Front.label,
      backgroundAlpha: 1,
      cornerRadius: 10,
      padding: 18,
      colorBarWidth: 8,
      textAlign: 'left',
      // Hard offset block, never blurred.
      shadow: { color: Front.deepBrine, alpha: 1, offset: { x: 6, y: 6 } },
      textColors: { info: Front.brine, success: Front.caper, warning: Front.sage, error: Front.tomato },
      closeButton: { show: false, class: ToastCloseButton, position: 'top right', size: 20, offset: 8 },
      style: { fontFamily: FONT_BODY, fontSize: 16, fontWeight: '600', fill: Front.ink, wordWrap: true },
    };

    this.headline = this.stage.add.text({
      text: 'Toast, served\nto any corner.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 56, lineHeight: 58, align: 'center', fill: Front.label },
    });
    this.headline.anchor.set(0.5);

    const corner = { position: this.corner };
    const toaster = this.stage.add.existing(new StageToaster(corner, toastConfig));
    this.toaster = toaster;
    this.resizeStage(this.stageSize);
    this.show('success');
  }

  private bakeCloseTexture() {
    const g = this.make.graphics();
    g.circle(10, 10, 10).fill(Front.ink);
    g.moveTo(6, 6).lineTo(14, 14).moveTo(14, 6).lineTo(6, 14).stroke({ width: 2, color: Front.label, cap: 'round' });
    const texture = this.app.renderer.generateTexture({ target: g, resolution: 2, antialias: true });
    g.destroy();
    return texture;
  }

  private show(type: ToastType) {
    const message = MESSAGES[type];
    void this.toaster.show({
      type,
      message,
      autoClose: this.autoClose,
      closeButton: { show: !this.autoClose },
    });
  }

  private setCorner(corner: Corner) {
    this.corner = corner;
    this.toaster.config.position = corner;
    this.toaster.config.stackDirection = corner.startsWith('top') ? 'down' : 'up';
    this.placeToaster();
    this.toaster.positionToasts();
  }

  /**
   * The toaster computes positions in an app-sized box with its origin at the screen's top left. Shift that
   * box so the chosen corner lands on the same corner of the stage.
   */
  private placeToaster() {
    const { width, height } = this.stageSize;
    const app = this.app.size;
    const x = this.corner.endsWith('left') ? -width / 2 : width / 2 - app.width;
    const y = this.corner.startsWith('top') ? -height / 2 : height / 2 - app.height;
    this.toaster.position.set(x, y);
  }

  protected resizeStage({ width }: Size) {
    if (!this.toaster) return;
    this.headline.scale.set(Math.min(1, (width - 48) / (this.headline.width / this.headline.scale.x)));
    this.placeToaster();
    this.toaster.positionToasts(false);
  }

  public destroy() {
    super.destroy();
    this.closeTexture?.destroy(true);
  }
}
