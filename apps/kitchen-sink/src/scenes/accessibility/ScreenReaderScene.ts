import BaseScene from '@/scenes/BaseScene';
import { CaperColors } from '@/theme';
import CaperButton from '@/ui/CaperButton';
import { FONT_BODY } from '@/utils/Constants';
import { type Button, defineScene, Input } from '@caperjs/core';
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
export default class ScreenReaderScene extends BaseScene {
  protected title = 'Screen reader';
  protected subtitle = 'Press Tab, or turn on VoiceOver or TalkBack.\nEach press must count once.';

  public readonly count = { play: 0, plain: 0, popup: 0 };
  public volume = 50;

  private controls: Container[] = [];
  private status: Text;

  public async initialize() {
    await super.initialize();
    this.app.focus.addFocusLayer(this.id);

    this.status = this.add.text({
      style: { fontFamily: FONT_BODY, fontSize: 18, fill: CaperColors.text },
      anchor: 0.5,
    });
    // Text to read, not a control to press.
    this.status.accessible = true;
    this.status.accessibleType = 'p';

    const play = this.addButton('Play', () => this.count.play++);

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

    const popup = this.addButton('Open popup', () => {
      this.count.popup++;
      void this.app.popups.show('confirm');
    });

    this.app.focus.add([play, sound, next, volume, name, popup], this.id);

    // Not in a focus layer: `accessible = true` is enough.
    const plain = this.add.existing(
      new CaperButton({ text: 'Plain object', width: WIDTH, height: HEIGHT, onClick: () => this.press('plain') }),
    );
    plain.accessible = true;
    this.controls.push(plain);

    this.showStatus();
  }

  public resize() {
    super.resize();
    const step = Math.min(HEIGHT + 14, (this.app.size.height - 200) / (this.controls.length + 1));
    const top = -this.app.size.height / 2 + 160;
    this.status?.position.set(0, top);
    this.controls.forEach((control, index) => control.position.set(-WIDTH / 2, top + 20 + index * step));
  }

  private addButton(text: string, onClick: () => void): Button {
    const button = this.add.button({
      textures: { default: Texture.WHITE },
      cursor: 'pointer',
      textLabel: { text, style: { fontFamily: FONT_BODY, fontSize: 18, fill: 0xffffff } },
    });
    button.view.setSize(WIDTH, HEIGHT);
    button.view.tint = CaperColors.panel2;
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
