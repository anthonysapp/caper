import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type ActionDetail, type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'voiceover',
  debug: {
    group: 'Accessibility',
    label: 'Voiceovers & Captions',
  },
});

type CaptionTheme = { backgroundColor: number; backgroundAlpha: number; textColor: number };

const DARK: CaptionTheme = { backgroundColor: Front.deepBrine, backgroundAlpha: 0.9, textColor: Front.label };
const LIGHT: CaptionTheme = { backgroundColor: Front.label, backgroundAlpha: 0.9, textColor: Front.ink };
const MARGIN = 48;
/** Captions sit this far above the stage's bottom edge. */
const CAPTION_GAP = 24;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;
/** Below this stage width (phone) the type steps down and the block tucks under the label, clear of the captions. */
const NARROW = 600;
const NARROW_TOP = 56;
/** At rest, a dimmed caption bar shows where the captions will be and what they look like. */
const SAMPLE_LINE = 'Welcome to the cutting edge of creativity and code.';
const SAMPLE_ALPHA = 0.45;

/**
 * Voiceover queue with live captions. Captions are app-wide (the renderer centres them on the window), so
 * the scene floats them just above the stage's bottom edge, keeps them narrower than the stage, and puts
 * the app's caption options and locale back on the way out.
 */
export default class VoiceoverScene extends DemoScene {
  private block: Container;
  private headline: Text;
  private sub: Text;
  private stageLabel: Container;
  private stageLabelBg: Graphics;
  private stageLabelText: Text;
  private sample: Container;
  private sampleBg: Graphics;
  private sampleText: Text;
  private state = 'IDLE';
  private entryCaptions: ReturnType<typeof this.captionOptions>;
  private entryLocale: string;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            {
              label: 'Play',
              line: "this.app.action('vo', { ids });",
              onPress: () => this.app.action('vo', { ids: ['vo_intro_0', 'vo_intro_1', 'vo_intro_2'] }),
            },
            { label: 'Pause', line: "this.app.action('pause_vo');", onPress: () => this.app.action('pause_vo') },
            { label: 'Stop', line: "this.app.action('stop_vo');", onPress: () => this.app.action('stop_vo') },
          ],
        },
        {
          type: 'toggle',
          label: 'French',
          value: false,
          onChange: (on) => {
            void this.app.i18n.setLocale(on ? 'fr' : 'en');
            this.panel?.code.setLiveLine(`this.app.i18n.setLocale('${on ? 'fr' : 'en'}');`);
          },
        },
        {
          type: 'toggle',
          label: 'Light captions',
          value: false,
          onChange: (on) => {
            this.app.action('caption_theme', on ? LIGHT : DARK);
            this.panel?.code.setLiveLine(`this.app.action('caption_theme', ${on ? 'LIGHT' : 'DARK'});`);
          },
        },
        {
          type: 'toggle',
          label: 'Captions',
          value: true,
          onChange: (on) => {
            this.app.captions.enabled = on;
            this.drawSample();
            this.panel?.code.setLiveLine(`this.app.captions.enabled = ${on};`);
          },
        },
      ],
      code: [
        'const vo = this.app.voiceover;',
        "this.app.actions('vo').connect(",
        '  ({ data }) => vo.playVO(data.ids, {',
        '    localized: true,',
        '  }),',
        ');',
        'this.app.captions.floating = true;',
      ].join('\n'),
      liveLine: "this.app.action('vo', { ids });",
      uses: ['app.voiceover.playVO', 'app.captions', 'app.i18n.setLocale'],
      source: 'apps/kitchen-sink/src/scenes/accessibility/VoiceoverScene.ts',
    });
  }

  public async initialize() {
    this.entryLocale = this.app.i18n.locale;
    this.entryCaptions = this.captionOptions();
    if (this.entryLocale !== 'en') {
      this.app.i18n.setLocale('en');
    }
    await super.initialize();

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'Say it, show it.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 76, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text:
        'Play queues three voiceover lines. Captions follow each line, in English or French. ' + 'Turn the sound up.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });

    this.stageLabel = this.stage.add.container();
    this.stageLabelBg = this.stageLabel.add.graphics();
    this.stageLabelText = this.stageLabel.add.text({
      text: '',
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.sample = this.stage.add.container({ label: 'Caption sample' });
    this.sample.alpha = SAMPLE_ALPHA;
    this.sampleBg = this.sample.add.graphics();
    this.sampleText = this.sample.add.text({
      text: SAMPLE_LINE,
      anchor: [0.5, 0],
      style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 24, align: 'center', wordWrap: true },
    });
    this.setState('IDLE');

    const vo = this.app.voiceover;
    this.addSignalConnection(
      this.app.actions('vo').connect(({ data }: ActionDetail) =>
        vo.playVO(data.ids, {
          localized: true,
        }),
      ),
      this.app.actions('pause_vo').connect(() => (vo.paused ? vo.resumeVO() : vo.pauseVO())),
      this.app.actions('stop_vo').connect(() => void vo.stopVO()),
      this.app.actions('caption_theme').connect(({ data }: ActionDetail) => this.setTheme(data)),
      vo.onVoiceOverStart.connect(() => this.setState('PLAYING')),
      vo.onVoiceOverPaused.connect(() => this.setState('PAUSED')),
      vo.onVoiceOverResumed.connect(() => this.setState('PLAYING')),
      vo.onVoiceOverComplete.connect(() => this.setState('IDLE')),
      vo.onVoiceOverStopped.connect(() => this.setState('IDLE')),
    );

    this.app.captions.options = { ...DARK, enabled: true, position: 'bottom' };
    this.app.captions.floating = true;
    this.app.captions.padding = { top: 14, right: 20, bottom: 14, left: 20 };
    this.resizeStage(this.stageSize);
  }

  public async start() {
    this.app.captions.enabled = true;
  }

  private captionOptions() {
    const { enabled, floating, position, distance, padding, maxWidth, backgroundColor, backgroundAlpha, textColor } =
      this.app.captions.options;
    return { enabled, floating, position, distance, padding, maxWidth, backgroundColor, backgroundAlpha, textColor };
  }

  private setTheme(theme: CaptionTheme) {
    this.app.captions.backgroundColor = theme.backgroundColor;
    this.app.captions.backgroundAlpha = theme.backgroundAlpha;
    this.app.captions.textColor = theme.textColor;
    this.drawSample();
  }

  /** The resting caption bar, in the captions' own colours and place; hidden while a line can play. */
  private drawSample() {
    if (this.destroyed || !this.sample) return;
    const { enabled, maxWidth, padding, distance } = this.app.captions;
    const { backgroundColor = DARK.backgroundColor, textColor = DARK.textColor } = this.app.captions.options;
    this.sample.visible = enabled && this.state === 'IDLE';
    this.sampleText.style.fill = textColor;
    this.sampleText.style.wordWrapWidth = maxWidth;
    this.sampleText.position.set(0, padding.top);
    const w = this.sampleText.width + padding.left + padding.right;
    const h = this.sampleText.height + padding.top + padding.bottom;
    this.sampleBg.clear().rect(-w / 2, 0, w, h).fill(backgroundColor);
    // Same spot as the live captions: centred on the window, `distance` above its bottom edge.
    const local = this.stage.toLocal({ x: this.app.size.width / 2, y: this.app.size.height - distance - h });
    this.sample.position.set(Math.round(local.x), Math.round(local.y));
  }

  private setState(state: string) {
    if (this.destroyed || !this.stageLabelText) return;
    this.state = state;
    this.drawSample();
    this.stageLabelText.text = `VOICEOVER: ${state}`;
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
    Object.assign(this.headline.style, narrow ? { fontSize: 32, lineHeight: 34 } : { fontSize: 72, lineHeight: 76 });
    Object.assign(this.sub.style, narrow ? { fontSize: 15, lineHeight: 20 } : { fontSize: 20, lineHeight: 28 });
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + (narrow ? 10 : 16));
    this.block.position.set(-width / 2 + margin, -height / 2 + (narrow ? NARROW_TOP : Math.round(height * 0.2)));
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);

    // Float the captions inside the stage: above its bottom edge, and narrow enough to stay in it
    // even though the renderer centres them on the window.
    const stageBottom = this.stage.getGlobalPosition().y + height / 2;
    const centreX = this.app.size.width / 2;
    const left = centreX - (this.stage.getGlobalPosition().x - width / 2);
    const right = this.stage.getGlobalPosition().x + width / 2 - centreX;
    this.app.captions.maxWidth = Math.max(160, Math.min(560, 2 * Math.min(left, right) - 80));
    this.app.captions.distance = Math.round(this.app.size.height - stageBottom + CAPTION_GAP);
    this.drawSample();
  }

  public destroy() {
    void this.app.voiceover.stopVO();
    this.app.captions.options = this.entryCaptions;
    if (this.app.i18n.locale !== this.entryLocale) {
      void this.app.i18n.setLocale(this.entryLocale);
    }
    super.destroy();
  }
}
