import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'level',
  debug: {
    group: 'Framework',
    label: 'Typed Scene Props',
    order: 10,
  },
});

/**
 * The prop shape a caller of `app.scenes.loadScene('level', {...})` must satisfy at compile time.
 * Props are set by `SceneManagerPlugin` before `initialize()` runs, so the scene reads `this.props`.
 * The hash loader (a link, a reload) passes no props, so the scene falls back to defaults.
 */
export type LevelProps = {
  levelId: number;
  difficulty: 'easy' | 'normal' | 'hard';
};

const DEFAULTS: LevelProps = { levelId: 1, difficulty: 'easy' };
const LEVELS: LevelProps[] = [
  { levelId: 1, difficulty: 'easy' },
  { levelId: 2, difficulty: 'normal' },
  { levelId: 3, difficulty: 'hard' },
];
const MARGIN = 48;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;

const propsLine = ({ levelId, difficulty }: LevelProps) => `{ levelId: ${levelId}, difficulty: '${difficulty}' }`;

export default class LevelScene extends DemoScene {
  // `DemoScene` extends `Scene<void>` and takes no generic yet, so `Scene<LevelProps>` is declared by
  // hand. Typed `loadScene('level', props)` call sites read this type. Drop it for `DemoScene<LevelProps>`.
  // @ts-expect-error -- narrows the base `props: void` to this scene's prop shape.
  declare props: LevelProps;

  private block: Container;
  private headline: Text;
  private sub: Text;
  private stageLabel: Container;
  private stageLabelBg: Graphics;
  private stageLabelText: Text;

  private get level(): LevelProps {
    return this.props ?? DEFAULTS;
  }

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          sticky: true,
          items: LEVELS.map((props) => ({
            label: `Level ${props.levelId}`,
            line: propsLine(props),
            onPress: () => this.load(props),
          })),
        },
      ],
      code: [
        'type LevelProps = {',
        '  levelId: number;',
        '  difficulty:',
        "    'easy' | 'normal' | 'hard';",
        '};',
        'return this.props ?? DEFAULTS;',
        '',
        "app.scenes.loadScene('level', {",
        '  levelId: 2,',
        "  difficulty: 'normal',",
        '});',
      ].join('\n'),
      liveLine: propsLine(this.level),
      uses: ['Scene<Props>', 'this.props', 'app.scenes.loadScene'],
      source: 'apps/kitchen-sink/src/scenes/framework/LevelScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();
    const { levelId, difficulty } = this.level;

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: `Level ${levelId}.`,
      style: { fontFamily: FONT_DISPLAY, fontSize: 96, lineHeight: 100, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text:
        `${difficulty[0].toUpperCase()}${difficulty.slice(1)} difficulty. Both came in as this.props, ` +
        'typed by the scene. Pick a level, or press 1, 2 or 3.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });

    this.stageLabel = this.stage.add.container();
    this.stageLabelBg = this.stageLabel.add.graphics();
    this.stageLabelText = this.stageLabel.add.text({
      text: `PROPS: ${this.props ? 'PASSED' : 'DEFAULTS'}`,
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.stageLabelBg
      .roundRect(0, 0, Math.ceil(this.stageLabelText.width) + 24, Math.ceil(this.stageLabelText.height) + 18, 4)
      .fill(Front.label);

    this.addSignalConnection(
      this.app.keyboard.onKeyUp('1').connect(() => this.load(LEVELS[0])),
      this.app.keyboard.onKeyUp('2').connect(() => this.load(LEVELS[1])),
      this.app.keyboard.onKeyUp('3').connect(() => this.load(LEVELS[2])),
    );
    this.resizeStage(this.stageSize);
  }

  /** A typed call site: swap `levelId: 3` for `levelId: '3'` and the compiler errors. */
  private load(props: LevelProps) {
    void this.app.scenes.loadScene('level', props);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block) return;
    const margin = Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(520, inner);
    this.sub.position.set(2, this.headline.height + 20);
    this.block.position.set(-width / 2 + margin, -this.block.height / 2);
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
