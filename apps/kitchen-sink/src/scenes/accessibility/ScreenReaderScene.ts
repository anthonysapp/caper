import { Front } from '@/theme';
import { FONT_BODY, FONT_DISPLAY } from '@/utils/Constants';
import { type Button, defineScene, Input, Scene } from '@caperjs/core';
import { type Container, type Text, Texture } from 'pixi.js';

export const scene = defineScene({
  id: 'screen-reader',
  debug: {
    group: 'Accessibility',
    label: 'Keyboard and screen reader',
  },
});

const WIDTH = 280;
const HEIGHT = 52;

/** Every kind of control, for a screen reader or a keyboard to try. `scripts/accessibility.mjs` tests this scene. */
export default class ScreenReaderScene extends Scene {
  public readonly count = { play: 0, plain: 0, popup: 0 };
  public volume = 50;

  private controls: Container[] = [];
  private header: Text[] = [];
  private status: Text;

  public async initialize() {
    this.addColoredBackground(Front.brine);
    const style = { align: 'center', fill: Front.label } as const;
    this.header = [
      this.add.text({ text: 'Screen reader', anchor: 0.5, style: { ...style, fontFamily: FONT_DISPLAY, fontSize: 36 } }),
      this.add.text({
        text: 'Press Tab, or turn on VoiceOver or TalkBack.\nEach press must count once.',
        anchor: 0.5,
        style: { ...style, fontFamily: FONT_BODY, fontSize: 16 },
      }),
    ];

    this.status = this.add.text({
      style: { fontFamily: FONT_BODY, fontSize: 18, fill: Front.label },
      anchor: 0.5,
    });
    // Text to read, not a control to press.
    this.status.accessible = true;
    this.status.accessibleType = 'p';

    this.addButton('Play', () => this.count.play++);

    const sound = this.addButton('Sound: on', () => {
      const label = sound.textLabel!;
      label.text = label.text === 'Sound: on' ? 'Sound: off' : 'Sound: on';
    });

    const next = this.addButton('Continue', () => undefined);
    next.enabled = false;
    next.alpha = 0.4;

    const volume = this.addButton('Volume', () => undefined);
    let isDragging = false;
    volume.onDown.connect(() => (isDragging = true));
    volume.onUp.connect(() => (isDragging = false));
    volume.onUpOutside.connect(() => (isDragging = false));
    volume.on('globalpointermove', (event) => {
      if (!isDragging) return;
      const x = Math.min(WIDTH, Math.max(0, volume.toLocal(event.global).x));
      this.volume = Math.round((x / WIDTH) * 100);
      this.showStatus();
    });

    const name = this.add.existing(
      new Input({ minWidth: WIDTH, padding: [12, 15], placeholder: { text: 'Your name' } }),
    );
    name.accessibleTitle = 'Your name';
    this.controls.push(name);

    this.addButton('Open popup', () => {
      this.count.popup++;
      void this.app.popups.show('confirm');
    });

    // Buttons and text fields are controls by themselves. Any other object needs `accessible = true`.
    const plain = this.add.container({ eventMode: 'static', cursor: 'pointer' });
    plain.add.graphics().roundRect(0, 0, WIDTH, HEIGHT, 6).stroke({ width: 2, color: Front.sage });
    plain.add.text({
      text: 'Plain object',
      anchor: 0.5,
      x: WIDTH / 2,
      y: HEIGHT / 2,
      style: { fontFamily: FONT_BODY, fontSize: 18, fill: Front.label },
    });
    plain.on('pointertap', () => this.press('plain'));
    plain.accessible = true;
    this.controls.push(plain);

    this.showStatus();
  }

  public resize() {
    const step = Math.min(HEIGHT + 14, (this.app.size.height - 200) / (this.controls.length + 1));
    const top = -this.app.size.height / 2 + 160;
    this.header.forEach((text, index) => text.position.set(0, top - 120 + index * 52));
    this.status?.position.set(0, top);
    this.controls.forEach((control, index) => control.position.set(-WIDTH / 2, top + 20 + index * step));
  }

  private addButton(text: string, onClick: () => void): Button {
    const button = this.add.button({
      textures: { default: Texture.WHITE },
      cursor: 'pointer',
      textLabel: { text, style: { fontFamily: FONT_BODY, fontSize: 18, fill: Front.label } },
    });
    button.view.setSize(WIDTH, HEIGHT);
    button.view.tint = Front.deepBrine;
    button.positionLabel();
    button.onClick.connect(() => {
      onClick();
      this.showStatus();
    });
    this.controls.push(button);
    return button;
  }

  private press(id: keyof typeof this.count) {
    this.count[id]++;
    this.showStatus();
  }

  private showStatus() {
    const { play, plain, popup } = this.count;
    this.status.text = `Play ${play}, plain ${plain}, popup ${popup}, volume ${this.volume}`;
  }
}
