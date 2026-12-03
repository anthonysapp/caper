import { ActionDetail, Button, ButtonAction, ButtonConfig, Container, defineScene, type Size } from '@caperjs/core';

import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { pillTexture } from '@/ui/front/textures';
import { FONT_BODY, FONT_DISPLAY } from '@/utils/Constants';
import type { Text } from 'pixi.js';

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
const MARGIN = 48;
/** Below this stage width (phone) the type steps down and the gaps close up so the block fits. */
const NARROW = 600;
/** Read-out lines: Caprasimo 64 on a 76 step. */
const READOUT_SIZE = 64;
const READOUT_STEP = 76;

const num = (v: number) => Number(v.toFixed(2));

export default class AudioScene extends DemoScene {
  protected config = {
    master: 0.5,
    music: 0.25,
    muted: false,
    musicMuted: false,
  };
  protected block: Container;
  protected musicButtons: Container;
  private headline: Text;
  private sub: Text;
  private readouts: Container;
  /** Per read-out line: the channel name, then its state word. */
  private states: { name: Text; state: Text }[] = [];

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

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'Hush, or not.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 76, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text: 'Play the track, then mute everything or just the music channel. Volumes are kept while muted.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });

    // The hero: what the two mute flags are right now.
    this.readouts = this.block.add.container();
    for (const [i, name] of ['Master', 'Music'].entries()) {
      const style = { fontFamily: FONT_DISPLAY, fontSize: READOUT_SIZE, fill: Front.label };
      this.states.push({
        name: this.readouts.add.text({ text: name, y: i * READOUT_STEP, style }),
        state: this.readouts.add.text({ text: '', y: i * READOUT_STEP, style }),
      });
    }

    this.musicButtons = this.block.add.container({ label: 'Music Buttons' });
    this.addButton(this.musicButtons, 'Beach', {
      sounds: { hover: 'hover' },
      actions: {
        click: { id: 'music', data: { id: 'Night at the Beach' } },
      },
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

  /** "Master on" in Caper, "Master muted" in Sage; same for the music channel. */
  private showState() {
    [this.app.audio.muted, this.app.audio.music.muted].forEach((muted, i) => {
      const { name, state } = this.states[i];
      state.text = muted ? 'muted' : 'on';
      state.style.fill = muted ? Front.sage : Front.caper;
      state.x = name.width + 20;
    });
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
    if (!this.block) return;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    const gap = narrow ? 16 : 36;
    Object.assign(this.headline.style, narrow ? { fontSize: 36, lineHeight: 38 } : { fontSize: 72, lineHeight: 76 });
    Object.assign(this.sub.style, narrow ? { fontSize: 15, lineHeight: 20 } : { fontSize: 20, lineHeight: 28 });
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + (narrow ? 10 : 16));
    this.readouts.scale.set(1);
    // Widest line is "Master muted"; fit that, not the current text.
    this.readouts.scale.set(Math.min(narrow ? 0.55 : 1, inner / 440));
    this.readouts.position.set(0, this.sub.y + this.sub.height + gap);
    this.musicButtons.scale.set(Math.min(1, inner / PILL_W));
    this.musicButtons.position.set(0, this.readouts.y + this.readouts.height + gap);
    const y = -this.block.height / 2;
    this.block.position.set(-width / 2 + margin, narrow ? Math.max(-height / 2 + margin, y) : y);
  }
}
