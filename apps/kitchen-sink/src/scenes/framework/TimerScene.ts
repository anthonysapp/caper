import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Container, defineScene, formatTime, type Size, type Timer } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'timer',
  debug: {
    group: 'Framework',
    label: 'Timer',
  },
});

const COUNTDOWN_MS = 30000;
const MARGIN = 48;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;
/** Below this stage width (phone) the type steps down and the readouts close up instead of scaling. */
const NARROW = 600;
const NARROW_TOP = 56;

export default class TimerScene extends DemoScene {
  private block: Container;
  private headline: Text;
  private sub: Text;
  private readouts: Container;
  private stopwatchText: Text;
  private countText: Text;
  private stopwatch: Timer;
  private countdown: Timer;
  private loops = 0;
  private stageLabel: Container;
  private stageLabelBg: Graphics;
  private stageLabelText: Text;

  protected demo() {
    const both = (run: (timer: Timer) => void) => () => [this.stopwatch, this.countdown].forEach(run);
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            { label: 'Start', line: 'countdown.start();', onPress: both((t) => t.start()) },
            { label: 'Pause', line: 'countdown.pause();', onPress: both((t) => t.pause()) },
            { label: 'Reset', line: 'countdown.reset();', onPress: both((t) => t.reset()) },
          ],
        },
        {
          type: 'buttons',
          items: [
            { label: 'Stopwatch +5', line: 'stopwatch.addTime(5000);', onPress: () => this.stopwatch.addTime(5000) },
            { label: 'Countdown +5', line: 'countdown.addTime(5000);', onPress: () => this.countdown.addTime(5000) },
            {
              label: 'Countdown -5',
              line: 'countdown.removeTime(5000);',
              onPress: () => this.countdown.removeTime(5000),
            },
          ],
        },
      ],
      code: [
        'const countdown =',
        '  this.app.timers.createTimer({',
        '    duration: 30000,',
        '    useWorker: true,',
        '    loop: true,',
        '    onTick: (ms) =>',
        '      this.show(this.countText, ms),',
        '  });',
        'countdown.start();',
      ].join('\n'),
      liveLine: 'countdown.addTime(5000);',
      uses: ['app.timers.createTimer', 'timer.addTime', 'formatTime'],
      source: 'apps/kitchen-sink/src/scenes/framework/TimerScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'Keep time.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 76, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text: 'A stopwatch counts up on the main thread. A 30 second countdown loops in a web worker.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });
    this.readouts = this.block.add.container();
    this.stopwatchText = this.addReadout('STOPWATCH', 0);
    this.countText = this.addReadout('COUNTDOWN', 300);

    this.stopwatch = this.app.timers.createTimer({
      onTick: (ms) => this.show(this.stopwatchText, ms),
    });
    this.countdown = this.app.timers.createTimer({
      duration: COUNTDOWN_MS,
      useWorker: true,
      loop: true,
      onTick: (ms) => this.show(this.countText, ms),
      onComplete: () => this.setLoops(this.loops + 1),
    });

    this.stageLabel = this.stage.add.container();
    this.stageLabelBg = this.stageLabel.add.graphics();
    this.stageLabelText = this.stageLabel.add.text({
      text: '',
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.setLoops(0);
    this.resizeStage(this.stageSize);
  }

  async start() {
    this.stopwatch.start();
    this.countdown.start();
  }

  private addReadout(name: string, x: number) {
    this.readouts.add.text({
      text: name,
      x,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.sage },
    });
    return this.readouts.add.text({
      text: formatTime(0, 'ms', 'string'),
      x,
      y: 22,
      style: { fontFamily: FONT_DISPLAY, fontSize: 64, fill: Front.label },
    });
  }

  private show(text: Text, ms: number) {
    if (text.destroyed) return;
    text.text = formatTime(ms, 'ms', 'string');
    if (this.app.paused) {
      this.app.render(); // a paused app does not draw; the worker countdown still should
    }
  }

  private setLoops(loops: number) {
    if (this.destroyed || !this.stageLabelText) return;
    this.loops = loops;
    this.stageLabelText.text = `COUNTDOWN LOOPS: ${loops}`;
    this.stageLabelBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.stageLabelText.width) + 24, Math.ceil(this.stageLabelText.height) + 18, 4)
      .fill(Front.label);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block) return;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    Object.assign(this.headline.style, narrow ? { fontSize: 36, lineHeight: 38 } : { fontSize: 72, lineHeight: 76 });
    Object.assign(this.sub.style, narrow ? { fontSize: 15, lineHeight: 20 } : { fontSize: 20, lineHeight: 28 });
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + (narrow ? 10 : 16));
    const [, stopwatch, countName, count] = this.readouts.children as Text[];
    stopwatch.style.fontSize = count.style.fontSize = narrow ? 40 : 64;
    countName.x = count.x = narrow ? 160 : 300;
    this.readouts.scale.set(1);
    if (!narrow) {
      this.readouts.scale.set(Math.min(1, inner / this.readouts.width));
    }
    this.readouts.position.set(0, this.sub.y + this.sub.height + (narrow ? 24 : 48));
    const y = -this.block.height / 2;
    this.block.position.set(-width / 2 + margin, narrow ? Math.max(-height / 2 + NARROW_TOP, y) : y);
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }

  destroy() {
    this.stopwatch?.destroy();
    this.countdown?.destroy();
    super.destroy();
  }
}
