import { ActionDetail, Button, ButtonAction, ButtonConfig, Container, defineScene, type Size } from '@caperjs/core';

import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { pillTexture } from '@/ui/front/textures';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'music',
  debug: {
    group: 'Audio',
    label: 'Mute Toggling',
  },
});

/** Track pill: `.button` outline on Brine, Caper filled while the track plays. */
const PILL_W = 240;
const PILL_H = 48;
const HEAD_H = 56;
const BOARD_W = PILL_W;
const BOARD_H = HEAD_H + PILL_H;
/** `.stage-label`: 16px in from the stage corner. */
const LABEL_INSET = 16;

const num = (v: number) => Number(v.toFixed(2));

export default class AudioScene extends DemoScene {
  protected config = {
    master: 0.5,
    music: 0.25,
    muted: false,
    musicMuted: false,
  };
  protected board: Container;
  protected musicButtons: Container;
  private stateLabel: Container;
  private stateText: Text;
  private stateBg: Graphics;

  protected demo() {
    return defineDemo({
      controls: [
        { type: 'toggle', label: 'Mute master', value: this.config.muted, onChange: this._handleMuteChanged },
        { type: 'toggle', label: 'Mute music', value: this.config.musicMuted, onChange: this._handleMuteMusicChanged },
        {
          type: 'slider',
          label: 'Master',
          min: 0,
          max: 2,
          step: 0.05,
          value: this.config.master,
          format: (v) => v.toFixed(2),
          onChange: this._handleMasterVolumeChanged,
        },
        {
          type: 'slider',
          label: 'Music',
          min: 0,
          max: 2,
          step: 0.05,
          value: this.config.music,
          format: (v) => v.toFixed(2),
          onChange: this._handleMusicVolumeChanged,
        },
      ],
      code: [
        'this.app.audio.play(',
        "  action.data.id, 'music', {",
        '    singleInstance: true,',
        '    loop: true,',
        '  });',
        'this.app.audio.muted = value;',
        'this.app.audio.music.muted = value;',
      ].join('\n'),
      liveLine: 'this.app.audio.music.muted = false;',
      uses: ['app.audio.muted', 'app.audio.music.muted'],
      source: 'apps/kitchen-sink/src/scenes/audio/MusicScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.app.audio.masterVolume = this.config.master;
    this.app.audio.muted = this.config.muted;
    this.app.audio.music.muted = this.config.musicMuted;
    this.app.audio.music.volume = this.config.music;

    this.board = this.stage.add.container({ label: 'Audio Buttons' });
    this.musicButtons = this.board.add.container({ label: 'Music Buttons' });

    this.musicButtons.add.text({
      text: 'Music',
      style: { fontFamily: FONT_DISPLAY, fontSize: 32, fill: Front.label },
    });

    this.addButton(this.musicButtons, 'Beach', {
      sounds: { hover: 'hover' },
      actions: {
        click: { id: 'music', data: { id: 'Night at the Beach' } },
      },
    });

    // Stage label: what the two mute flags are right now.
    this.stateLabel = this.stage.add.container();
    this.stateBg = this.stateLabel.add.graphics();
    this.stateText = this.stateLabel.add.text({
      text: '',
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.showState();

    this.addSignalConnection(this.app.actions('music').connect(this._handleMusic));
    this.resizeStage(this.stageSize);
  }

  public async start() {}

  public destroy() {
    super.destroy();
    this.app.audio.stopAll(true, 0.5, { ease: 'sine.in' });
  }

  addButton(container: Container, label: string = 'Button', config: Partial<ButtonConfig> = {}) {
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
    btn.y = HEAD_H;
    btn.label = label;
    this.setPlaying(btn, this.app.audio.isPlaying((config?.actions?.click as ButtonAction)?.data?.id, 'music'));
    this.app.focus.add(btn, this.id, false);
    return btn;
  }

  /** Caper filled with Ink type while the track plays; outline with Label type when it stops. */
  private setPlaying(button: Button, playing: boolean) {
    const kind = playing ? 'chipActive' : 'outline';
    button.setTexture('hover', pillTexture(button, kind, PILL_W, PILL_H, 'hover'));
    button.setTexture('active', pillTexture(button, kind, PILL_W, PILL_H, 'hover'));
    button.setTexture('default', pillTexture(button, kind, PILL_W, PILL_H));
    if (button.textLabel) {
      button.textLabel.style.fill = playing ? Front.ink : Front.label;
    }
  }

  private showState() {
    const on = (muted: boolean) => (muted ? 'MUTED' : 'ON');
    this.stateText.text = `MASTER: ${on(this.app.audio.muted)}   MUSIC: ${on(this.app.audio.music.muted)}`;
    this.stateText.position.set(12, 9);
    this.stateBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.stateText.width) + 24, Math.ceil(this.stateText.height) + 18, 4)
      .fill(Front.label);
  }

  _handleMasterVolumeChanged(value: number) {
    this.app.audio.masterVolume = value;
    this.panel?.code.setLiveLine(`this.app.audio.masterVolume = ${num(value)};`);
  }

  _handleMusicVolumeChanged(value: number) {
    this.app.audio.setChannelVolume('music', value);
    this.panel?.code.setLiveLine(`this.app.audio.setChannelVolume('music', ${num(value)});`);
  }

  _handleMuteChanged(value: boolean) {
    this.app.audio.muted = value;
    this.panel?.code.setLiveLine(`this.app.audio.muted = ${value};`);
    this.showState();
  }

  private _handleMuteMusicChanged(value: boolean) {
    this.app.audio.music.muted = value;
    this.panel?.code.setLiveLine(`this.app.audio.music.muted = ${value};`);
    this.showState();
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

  protected resizeStage({ width, height }: Size) {
    if (!this.board) return;
    const s = Math.min(1, (width - 32) / BOARD_W, (height - 32) / BOARD_H);
    this.board.scale.set(s);
    this.board.position.set((-BOARD_W * s) / 2, (-BOARD_H * s) / 2);
    this.stateLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
