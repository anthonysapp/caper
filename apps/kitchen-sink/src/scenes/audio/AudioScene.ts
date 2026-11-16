import { ActionDetail, Button, ButtonAction, ButtonConfig, Container, defineScene, type Size } from '@caperjs/core';

import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { pillTexture } from '@/ui/front/textures';
import { FONT_BODY, FONT_DISPLAY } from '@/utils/Constants';

export const scene = defineScene({
  id: 'audio',
  debug: {
    group: 'Audio',
    label: 'Music & SFX',
  },
});

/** Track pills: `.button` outline on Brine, Caper filled while the track plays. */
const PILL_W = 240;
const PILL_H = 48;
const ROW_GAP = 14;
const COL_GAP = 64;
const HEAD_H = 56;
const BOARD_W = PILL_W * 2 + COL_GAP;
const BOARD_H = HEAD_H + PILL_H * 5 + ROW_GAP * 4;

const fmt = (v: number) => v.toFixed(2);
const num = (v: number) => Number(v.toFixed(2));

export default class AudioScene extends DemoScene {
  protected config = {
    master: 0.5,
    music: 0.25,
    sfx: 2,
    muted: false,
  };
  protected board: Container;
  protected musicButtons: Container;
  protected sfxButtons: Container;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'slider',
          label: 'Master',
          min: 0,
          max: 2,
          step: 0.05,
          value: this.config.master,
          format: fmt,
          onChange: (v) => this._handleMasterVolumeChanged(v),
        },
        {
          type: 'slider',
          label: 'Music',
          min: 0,
          max: 2,
          step: 0.05,
          value: this.config.music,
          format: fmt,
          onChange: (v) => this._handleMusicVolumeChanged(v),
        },
        {
          type: 'slider',
          label: 'SFX',
          min: 0,
          max: 2,
          step: 0.05,
          value: this.config.sfx,
          format: fmt,
          onChange: (v) => this._handleSFXVolumeChanged(v),
        },
        { type: 'toggle', label: 'Mute', value: this.config.muted, onChange: (on) => this._handleMuteChanged(on) },
      ],
      code: [
        'this.app.audio.play(',
        "  action.data.id, 'music', {",
        '    singleInstance: true,',
        '    loop: true,',
        '  });',
        'this.app.audio.stop(',
        "  action.data.id, 'music');",
        "this.app.audio.play('click', 'sfx');",
      ].join('\n'),
      liveLine: `this.app.audio.masterVolume = ${this.config.master};`,
      uses: ['app.audio.play', 'setChannelVolume', 'actions.click'],
      source: 'apps/kitchen-sink/src/scenes/audio/AudioScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.app.audio.masterVolume = this.config.master;
    this.app.audio.muted = this.config.muted;

    this.app.audio.music.volume = this.config.music;
    this.app.audio.sfx.volume = this.config.sfx;

    this.board = this.stage.add.container({ label: 'Audio Buttons' });
    this.musicButtons = this.board.add.container({ label: 'Music Buttons' });
    this.sfxButtons = this.board.add.container({ label: 'SFX Buttons', x: PILL_W + COL_GAP });

    this.addHeading(this.musicButtons, 'Music');
    this.addButton(this.musicButtons, 'Cheer', {
      sounds: { hover: 'hover' },
      actions: {
        click: { id: 'music', data: { id: 'Cheerful Annoyance' } },
      },
    });
    this.addButton(this.musicButtons, 'Drums', {
      sounds: { hover: 'hover' },
      actions: {
        click: { id: 'music', data: { id: 'Drumming Sticks' } },
      },
    });
    this.addButton(this.musicButtons, 'Mischief', {
      sounds: { hover: 'hover' },
      actions: {
        click: { id: 'music', data: { id: 'Mischief Stroll' } },
      },
    });
    this.addButton(this.musicButtons, 'Beach', {
      sounds: { hover: 'hover' },
      actions: {
        click: { id: 'music', data: { id: 'Night at the Beach' } },
      },
    });
    this.addButton(this.musicButtons, 'Game Over', {
      sounds: { hover: 'hover' },
      actions: {
        click: { id: 'music', data: { id: 'Game Over' } },
      },
    });

    this.addHeading(this.sfxButtons, 'SFX');
    this.addButton(this.sfxButtons, 'Click', { sounds: { hover: 'hover', click: 'click' } });
    this.addSignalConnection(
      this.app.actions('sfx').connect(this._handleSfx),
      this.app.actions('music').connect(this._handleMusic),
    );
    this.resizeStage(this.stageSize);
  }

  public async start() {}

  public destroy() {
    super.destroy();
    this.app.audio.stopAll(true, 0.5, { ease: 'sine.in' });
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.board) return;
    const s = Math.min(1, (width - 32) / BOARD_W, (height - 32) / BOARD_H);
    this.board.scale.set(s);
    this.board.position.set((-BOARD_W * s) / 2, (-BOARD_H * s) / 2);
  }

  private addHeading(container: Container, text: string) {
    container.add.text({
      text,
      style: { fontFamily: FONT_DISPLAY, fontSize: 32, fill: Front.label },
    });
  }

  addButton(container: Container, label: string = 'Button', config: Partial<ButtonConfig> = {}) {
    const playing = this.app.audio.isPlaying((config?.actions?.click as ButtonAction)?.data?.id, 'music');
    const btn = container.add.button({
      cursor: 'pointer',
      textures: {
        default: pillTexture(this, 'outline', PILL_W, PILL_H),
        hover: pillTexture(this, 'outline', PILL_W, PILL_H, 'hover'),
        active: pillTexture(this, 'outline', PILL_W, PILL_H, 'hover'),
      },
      accessibleTitle: label,
      accessibleHint: `Press me to play a sound`,
      ...config,
    });

    btn.addLabel({
      text: label,
      style: { fill: Front.label, fontFamily: FONT_BODY, fontWeight: '700', fontSize: 16 },
    });
    // The hover texture is the focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts).
    Object.assign(btn, { ownFocusRing: true });

    const row = container.children.length - 2;
    btn.y = HEAD_H + row * (PILL_H + ROW_GAP);
    btn.label = label;
    this.setPlaying(btn, playing);
    this.app.focus.add(btn, this.id, false);
    return btn;
  }

  /** Caper filled with Ink type while a track plays; outline with Label type when it stops. */
  private setPlaying(button: Button, playing: boolean) {
    const kind = playing ? 'chipActive' : 'outline';
    button.setTexture('hover', pillTexture(button, kind, PILL_W, PILL_H, 'hover'));
    button.setTexture('active', pillTexture(button, kind, PILL_W, PILL_H, 'hover'));
    button.setTexture('default', pillTexture(button, kind, PILL_W, PILL_H));
    if (button.textLabel) {
      button.textLabel.style.fill = playing ? Front.ink : Front.label;
    }
  }

  _handleMasterVolumeChanged(value: number) {
    this.app.audio.masterVolume = value;
    this.panel?.code.setLiveLine(`this.app.audio.masterVolume = ${num(value)};`);
  }

  _handleMusicVolumeChanged(value: number) {
    this.app.audio.setChannelVolume('music', value);
    this.panel?.code.setLiveLine(`this.app.audio.setChannelVolume('music', ${num(value)});`);
  }

  _handleSFXVolumeChanged(value: number) {
    this.app.audio.setChannelVolume('sfx', value);
    this.panel?.code.setLiveLine(`this.app.audio.setChannelVolume('sfx', ${num(value)});`);
  }

  _handleMuteChanged(value: boolean) {
    this.app.audio.muted = value;
    this.panel?.code.setLiveLine(`this.app.audio.muted = ${value};`);
  }

  private _handleSfx(action: ActionDetail) {
    this.app.audio.play(action.data.id, 'sfx');
  }

  private _handleMusic(action: ActionDetail) {
    const button = action.data.button as Button;

    if (this.app.audio.isPlaying(action.data.id, 'music')) {
      this.app.audio.stop(action.data.id, 'music');
      this.app.audio.play('click', 'sfx');
      this.setPlaying(button, false);
      return;
    }
    this.app.audio.play(action.data.id, 'music', { singleInstance: true, loop: true });

    this.setPlaying(button, true);
  }
}
