import { type Button, Container, definePopup, IPopup, Popup } from '@caperjs/core';

import { Front } from '@/theme';
import { PillButton } from '@/ui/front/PillButton';
import { FONT_BODY, FONT_DISPLAY } from '@/utils/Constants';
import { gsap } from 'gsap';

export const popup = definePopup({
  id: 'confirm',
  active: true,
});

const WIDTH = 440;
const PAD = 32;
const RADIUS = 10;
const SHADOW = 6;
/** The backing over the app: Deep brine, not black. */
const BACKING_ALPHA = 0.85;

export default class ConfirmPopup extends Popup implements IPopup {
  private window: Container;
  private confirmBtn: Button;
  private cancelBtn: Button;
  private _showAnimation: gsap.core.Timeline;

  initialize() {
    const width = Math.min(this.app.size.width - 40, WIDTH);
    this.window = this.view.add.container();
    const bg = this.window.add.graphics();

    const heading = this.window.add.text({
      text: 'Confirm',
      x: PAD,
      y: PAD,
      style: { fontFamily: FONT_DISPLAY, fontSize: 32, lineHeight: 36, fill: Front.ink },
    });
    const body = this.window.add.text({
      text: this.config.data?.title ?? 'Are you sure?',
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

    this.confirmBtn = this.window.add.existing(PillButton.make(this.window, 'primary', 'Confirm'));
    this.cancelBtn = this.window.add.existing(PillButton.make(this.window, 'control', 'Cancel'));
    const y = body.y + body.height + 24;
    this.confirmBtn.position.set(PAD, y);
    this.cancelBtn.position.set(PAD + this.confirmBtn.view.width + 12, y + 2);
    const height = y + this.confirmBtn.view.height + PAD;

    bg.roundRect(SHADOW, SHADOW, width, height, RADIUS).fill(Front.ink);
    bg.roundRect(0, 0, width, height, RADIUS).fill(Front.label);
    this.window.pivot.set(width / 2, height / 2);

    this.firstFocusableEntity = this.confirmBtn;
    this.app.focus.add(this.cancelBtn, this.id, false);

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

  start() {
    const pick = (choice: 'confirm' | 'cancel') => {
      this.config.data = { ...this.config.data, choice };
      void this.close();
    };
    this.confirmBtn.onClick.connectOnce(() => pick('confirm'));
    this.cancelBtn.onClick.connectOnce(() => pick('cancel'));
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
