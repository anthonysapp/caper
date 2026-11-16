import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_CODE } from '@/utils/Constants';
import { type Container, SpineAnimation, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'spine',
  debug: {
    group: 'Display',
    label: 'Spine Animations',
  },
  assets: {
    preload: {
      bundles: ['spine'],
    },
  },
});

type CharacterAnimations =
  | 'aim'
  | 'death'
  | 'hoverboard'
  | 'idle'
  | 'idle-turn'
  | 'jump'
  | 'portal'
  | 'run'
  | 'run-to-idle'
  | 'shoot'
  | 'walk';

/** The pills in the panel; a tap on the hero walks every animation in the file. */
const PICKS: CharacterAnimations[] = ['idle', 'walk', 'run', 'jump', 'hoverboard'];
/** Where the floor starts, as a share of the stage height. */
const FLOOR = 0.8;
/** `.stage-label`: 16px in from the stage corner. */
const LABEL_INSET = 16;

export default class SpineScene extends DemoScene {
  protected hero: SpineAnimation<CharacterAnimations>;
  protected animIndex = 0;
  private heroHeight = 1;
  private floor: Graphics;
  private animLabel: Container;
  private animText: Text;
  private animBg: Graphics;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          sticky: true,
          items: PICKS.map((name) => ({
            label: name[0].toUpperCase() + name.slice(1),
            line: `hero.setAnimation('${name}', true);`,
            onPress: () => this.play(name),
          })),
        },
        {
          type: 'toggle',
          label: 'Paused',
          value: false,
          onChange: (on) => {
            if (on !== this.hero.paused) {
              this.hero.togglePause();
            }
            this.panel?.code.setLiveLine('hero.togglePause();');
          },
        },
      ],
      code: [
        'this.hero = this.stage.add',
        '  .spineAnimation<CharacterAnimations>({',
        "    data: 'spineboy-pro.skel',",
        "    animationName: 'idle',",
        '    loop: true,',
        '  });',
      ].join('\n'),
      liveLine: "hero.setAnimation('idle', true);",
      uses: ['this.add.spineAnimation', 'hero.animationNames'],
      source: 'apps/kitchen-sink/src/scenes/display/SpineScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();
    this.app.actionContext = 'default';
    this.floor = this.stage.add.graphics();
    this.hero = this.stage.add.spineAnimation<CharacterAnimations>({
      data: 'spineboy-pro.skel',
      animationName: 'idle',
      loop: true,
    });
    this.heroHeight = this.hero.height || 1;

    // Tap the hero for the next animation in the file.
    this.hero.eventMode = 'static';
    this.hero.cursor = 'pointer';
    this.hero.on('pointerup', (e) => this._handleSelect(e));

    // Stage label, names the live animation.
    this.animLabel = this.stage.add.container();
    this.animBg = this.animLabel.add.graphics();
    this.animText = this.animLabel.add.text({
      text: '',
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.setLabel('idle');
    this.resizeStage(this.stageSize);
  }

  private play(name: CharacterAnimations) {
    this.animIndex = this.hero.animationNames.indexOf(name);
    this.hero.setAnimation(name, true);
    this.setLabel(name);
  }

  private _handleSelect(e: any) {
    if (e.button !== 0) {
      this.hero.togglePause();
      return;
    }
    this.animIndex = (this.animIndex + 1) % this.hero.animationNames.length;
    const name = this.hero.animationNames[this.animIndex];
    this.hero.setAnimation(name, true);
    this.setLabel(name);
    this.panel?.code.setLiveLine(`hero.setAnimation('${name}', true);`);
  }

  private setLabel(name: string) {
    this.animText.text = `ANIM: ${name.toUpperCase()}`;
    this.animText.position.set(12, 9);
    this.animBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.animText.width) + 24, Math.ceil(this.animText.height) + 18, 4)
      .fill(Front.label);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.hero) return;
    const floorY = -height / 2 + height * FLOOR;
    this.floor
      .clear()
      .rect(-width / 2, floorY, width, height / 2 - floorY)
      .fill(Front.deepBrine);
    // Spine origin is at the feet: stand on the floor line, about 60% of the stage tall.
    this.hero.scale.set(Math.min(1, (height * 0.6) / this.heroHeight));
    this.hero.position.set(0, floorY);
    this.animLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
