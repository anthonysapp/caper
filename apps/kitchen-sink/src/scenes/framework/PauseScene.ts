import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import {
  type Container,
  defineScene,
  formatTime,
  type PauseConfig,
  type SceneAssets,
  type Size,
  type Timer,
} from '@caperjs/core';
import { gsap } from 'gsap';
import type { Graphics, Sprite, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'pause',
  debug: {
    group: 'Framework',
    label: 'Pause',
  },
});

const TRACK = 'Night at the Beach';
const LANE_H = 64;
/** One lane plus the label above the next (16 gap, 22 label). */
const LANE_STEP = LANE_H + 38;
const LOGO = 44;
const MARGIN = 48;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;
/** Below this stage width (phone): smaller headline, no copy, slimmer lanes, the block under the label. */
const NARROW = 600;
const NARROW_TOP = 56;
const NARROW_LANE_H = 44;
/** Narrow: a lane plus the label above the next (10 gap, 18 label). */
const NARROW_LANE_STEP = NARROW_LANE_H + 28;

type PauseKey = 'pauseAudio' | 'pauseAnimations' | 'pauseTicker' | 'pauseTimers';

export default class PauseScene extends DemoScene {
  private pauseConfig: Record<PauseKey, boolean> = {
    pauseAudio: true,
    pauseAnimations: true,
    pauseTicker: false,
    pauseTimers: true,
  };

  private block: Container;
  private headline: Text;
  private sub: Text;
  private lanes: Graphics;
  private laneLabels: Text[] = [];
  private gsapLogo: Sprite;
  private tickerLogo: Sprite;
  private readouts: Container;
  private stopwatchText: Text;
  private countdownText: Text;
  private stageLabel: Container;
  private stageLabelBg: Graphics;
  private stageLabelText: Text;

  private laneWidth = 600;
  private laneH = LANE_H;
  private laneStep = LANE_STEP;
  private gsapT = { t: 0 };
  private tween?: gsap.core.Tween;
  private tickerT = 0;
  private tickerDir = 1;
  private timers: Timer[] = [];

  public get assets(): SceneAssets {
    return {
      preload: {
        assets: [{ alias: 'staticCaperLogo', src: '/static/caper.png' }],
        bundles: ['audio'],
      },
    };
  }

  protected demo() {
    const toggle = (key: PauseKey, label: string) => ({
      type: 'toggle' as const,
      label,
      value: this.pauseConfig[key],
      onChange: (on: boolean) => {
        this.pauseConfig[key] = on;
        this.panel?.code.setLiveLine(`${key}: ${on},`);
      },
    });
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            { label: 'Pause', line: 'this.app.pause(this.pauseConfig);', onPress: () => this.pause() },
            { label: 'Resume', line: 'this.app.resume();', onPress: () => this.resume() },
            { label: 'Music', onPress: () => void this.toggleMusic() },
          ],
        },
        toggle('pauseAudio', 'Pause audio'),
        toggle('pauseAnimations', 'Pause animations'),
        toggle('pauseTicker', 'Pause ticker'),
        toggle('pauseTimers', 'Pause timers'),
      ],
      code: [
        'pauseConfig = {',
        '  pauseAudio: true,',
        '  pauseAnimations: true,',
        '  pauseTicker: false,',
        '  pauseTimers: true,',
        '};',
        'onPause(config: PauseConfig) {',
        '  this.showState(config);',
        '}',
      ].join('\n'),
      liveLine: 'this.app.pause(this.pauseConfig);',
      uses: ['app.pause', 'app.resume', 'scene.onPause'],
      source: 'apps/kitchen-sink/src/scenes/framework/PauseScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'Stop the world.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 76, fill: Front.label },
    });

    this.sub = this.block.add.text({
      text: 'Pick what stops, then pause. A paused ticker freezes this whole canvas, the panel too, until you resume.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });

    // Two lanes: one logo driven by GSAP, one by the scene's update() on the ticker.
    this.lanes = this.block.add.graphics();
    for (const name of ['GSAP', 'TICKER']) {
      this.laneLabels.push(
        this.block.add.text({
          text: name,
          style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.sage },
        }),
      );
    }
    this.gsapLogo = this.block.add.sprite({ asset: 'staticCaperLogo', anchor: 0.5 });
    this.tickerLogo = this.block.add.sprite({ asset: 'staticCaperLogo', anchor: 0.5 });
    for (const logo of [this.gsapLogo, this.tickerLogo]) {
      logo.width = LOGO;
      logo.height = LOGO;
    }
    this.tween = gsap.to(this.gsapT, {
      t: 1,
      duration: 1.2,
      ease: 'power2.inOut',
      yoyo: true,
      repeat: -1,
      onUpdate: () => this.placeLogos(),
    });

    // Two timers: a stopwatch on the main thread, a looping countdown in a worker.
    this.readouts = this.block.add.container();
    this.stopwatchText = this.addReadout('STOPWATCH', 0);
    this.countdownText = this.addReadout('COUNTDOWN', 260);
    this.timers.push(
      this.app.timers.createTimer({
        autoStart: true,
        onTick: (ms) => (this.stopwatchText.text = formatTime(ms, 'ms', 'string')),
      }),
      this.app.timers.createTimer({
        duration: 5000,
        autoStart: true,
        useWorker: true,
        loop: true,
        onTick: (ms) => {
          this.countdownText.text = formatTime(ms, 'ms', 'string');
          // With the ticker stopped nothing draws; the worker countdown keeps the frame honest.
          if (this.app.paused && !this.app.ticker.started) {
            this.app.render();
          }
        },
      }),
    );

    // A scene change runs GSAP transitions, so a paused timeline would stall it: resume as the change starts.
    this.addSignalConnection(
      this.app.scenes.onSceneChangeStart.connect(({ exiting }) => {
        if (exiting === this.id && this.app.paused) {
          this.app.resume();
        }
      }),
    );

    this.stageLabel = this.stage.add.container();
    this.stageLabelBg = this.stageLabel.add.graphics();
    this.stageLabelText = this.stageLabel.add.text({
      text: '',
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.showState();
    this.resizeStage(this.stageSize);
  }

  private addReadout(name: string, x: number) {
    this.readouts.add.text({
      text: name,
      x,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.sage },
    });
    return this.readouts.add.text({
      text: '00:00:00',
      x,
      y: 22,
      style: { fontFamily: FONT_DISPLAY, fontSize: 44, fill: Front.label },
    });
  }

  private pause() {
    if (this.app.paused) return;
    this.app.pause(this.pauseConfig);
  }

  private resume() {
    if (!this.app.paused) return;
    this.app.resume();
  }

  private async toggleMusic() {
    if (this.app.audio.isPlaying(TRACK, 'music')) {
      await this.app.audio.stop(TRACK, 'music');
    } else {
      await this.app.audio.play(TRACK, 'music', { singleInstance: true, loop: true });
    }
  }

  onPause(config: PauseConfig) {
    this.showState(config);
  }

  onResume() {
    this.showState();
  }

  /** The stage label names what is paused right now. */
  private showState(config?: Partial<PauseConfig>) {
    if (this.destroyed || !this.stageLabelText) return;
    const names = config
      ? (['pauseAudio', 'pauseAnimations', 'pauseTicker', 'pauseTimers'] as PauseKey[])
          .filter((key) => config[key])
          .map((key) => key.slice(5).toUpperCase())
      : [];
    this.stageLabelText.text = !this.app.paused
      ? 'RUNNING'
      : names.length
        ? `PAUSED: ${names.join(', ')}`
        : 'PAUSED: NOTHING';
    this.stageLabelBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.stageLabelText.width) + 24, Math.ceil(this.stageLabelText.height) + 18, 4)
      .fill(Front.label);
    if (this.app.paused && !this.app.ticker.started) {
      this.app.render();
    }
  }

  private placeLogos() {
    if (!this.gsapLogo || this.gsapLogo.destroyed) return;
    const range = this.laneWidth - this.laneH;
    const y0 = this.lanes.y + this.laneH / 2;
    this.gsapLogo.position.set(this.laneH / 2 + this.gsapT.t * range, y0);
    this.tickerLogo.position.set(this.laneH / 2 + this.tickerT * range, y0 + this.laneStep);
  }

  update() {
    if (!this.tickerLogo) return;
    // deltaMS stops with the ticker, so this lane only moves while it runs.
    this.tickerT += (this.app.ticker.deltaMS / 1200) * this.tickerDir;
    if (this.tickerT >= 1 || this.tickerT <= 0) {
      this.tickerT = Math.min(1, Math.max(0, this.tickerT));
      this.tickerDir *= -1;
    }
    this.placeLogos();
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block) return;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    Object.assign(this.headline.style, narrow ? { fontSize: 32, lineHeight: 34 } : { fontSize: 72, lineHeight: 76 });
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.laneWidth = Math.min(640, inner);
    this.laneH = narrow ? NARROW_LANE_H : LANE_H;
    this.laneStep = narrow ? NARROW_LANE_STEP : LANE_STEP;
    this.sub.visible = !narrow;
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + 16);

    const top = narrow ? this.headline.height + 14 : this.sub.y + this.sub.height + 36;
    this.laneLabels.forEach((label, i) => label.position.set(0, top + i * this.laneStep));
    this.lanes.position.set(0, top + (narrow ? 18 : 22));
    this.lanes.clear();
    for (let i = 0; i < 2; i++) {
      this.lanes.roundRect(0, i * this.laneStep, this.laneWidth, this.laneH, 10).fill(Front.deepBrine);
    }
    for (const logo of [this.gsapLogo, this.tickerLogo]) {
      logo.width = logo.height = narrow ? 36 : LOGO;
    }
    this.placeLogos();
    const [, stopwatch, countdownName, countdown] = this.readouts.children as Text[];
    for (const value of [stopwatch, countdown]) {
      value.style.fontSize = narrow ? 28 : 44;
      value.y = narrow ? 18 : 22;
    }
    countdownName.x = countdown.x = narrow ? 160 : 260;
    this.readouts.position.set(0, this.lanes.y + this.laneStep + this.laneH + (narrow ? 16 : 40));
    const y = -this.block.height / 2;
    this.block.position.set(-width / 2 + margin, narrow ? Math.max(-height / 2 + NARROW_TOP, y) : y);
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }


  destroy() {
    // Belt and braces: never leave the whole app paused.
    if (this.app.paused) {
      this.app.resume();
    }
    this.tween?.kill();
    this.timers.forEach((timer) => timer.destroy());
    this.app.audio.stopAll(true, 0.5, { ease: 'sine.in' });
    super.destroy();
  }
}
