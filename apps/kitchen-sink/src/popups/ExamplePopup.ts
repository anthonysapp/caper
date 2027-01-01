import { type Button, Container, definePopup, IPopup, Popup } from '@caperjs/core';

import { Front } from '@/theme';
import { PillButton } from '@/ui/front/PillButton';
import { FONT_BODY, FONT_DISPLAY } from '@/utils/Constants';
import { gsap } from 'gsap';

export const popup = definePopup({
  id: 'example',
  active: true,
});

const WIDTH = 520;
const PAD = 32;
const RADIUS = 10;
const SHADOW = 6;
/** The backing over the app: Deep brine, not black. */
const BACKING_ALPHA = 0.85;

export class ExamplePopup extends Popup implements IPopup {
  window: Container;
  closeButton: Button;

  protected _showAnimation: gsap.core.Timeline;

  initialize() {
    const width = Math.min(this.app.size.width - 40, WIDTH);
    const card = this.view.add.container();
    this.window = card;
    const bg = card.add.graphics();

    const heading = card.add.text({
      text: this.config.data?.title ?? 'Example Popup',
      x: PAD,
      y: PAD,
      style: {
        fontFamily: FONT_DISPLAY,
        fontSize: 32,
        lineHeight: 36,
        fill: Front.ink,
        wordWrap: true,
        wordWrapWidth: width - PAD * 2,
      },
    });
    const esc = this.config.closeOnEscape;
    const outside = this.config.closeOnPointerDownOutside;
    const rules =
      esc && outside
        ? 'Escape closes it, and so does a click outside.'
        : esc
          ? 'Escape closes it. A click outside does nothing here.'
          : 'Escape does nothing here. A click outside closes it.';
    const body = card.add.text({
      text: `${rules} The Close button always works.`,
      x: PAD,
      y: heading.y + heading.height + 12,
      style: {
        fontFamily: FONT_BODY,
        fontSize: 18,
        lineHeight: 25,
        fill: Front.ink,
        wordWrap: true,
        wordWrapWidth: width - PAD * 2,
      },
    });

    this.closeButton = card.add.existing(PillButton.make(card, 'control', 'Close'));
    this.closeButton.position.set(PAD, body.y + body.height + 24);
    this.closeButton.accessibleTitle = 'Close';
    this.closeButton.accessibleHint = 'Closes the popup';
    const height = this.closeButton.y + this.closeButton.view.height + PAD;

    bg.roundRect(SHADOW, SHADOW, width, height, RADIUS).fill(Front.ink);
    bg.roundRect(0, 0, width, height, RADIUS).fill(Front.label);
    card.pivot.set(width / 2, height / 2);

    this.firstFocusableEntity = this.closeButton;

    if (this.backing) {
      this.backing.tint = Front.deepBrine;
      this.backing.alpha = 0;
    }
    this.window.alpha = 0;
    this.window.y = 10;
  }

  async show() {
    this._showAnimation = gsap.timeline();
    if (this.backing) {
      this._showAnimation.to(this.backing, { alpha: BACKING_ALPHA, duration: 0.4, ease: 'sine.out' });
    }
    this._showAnimation.to(this.window, { alpha: 1, y: 0, duration: 0.3, ease: 'sine.out' }, '<+=0.15');
    return this._showAnimation;
  }

  public start() {
    this.closeButton.onClick.connectOnce(this.close);
  }

  async hide() {
    this._showAnimation.timeScale(2);
    return this._showAnimation.reverse();
  }

  destroy(options?: Parameters<Popup['destroy']>[0]) {
    this._showAnimation?.kill();
    super.destroy(options);
  }
}

export default ExamplePopup;
