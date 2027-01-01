import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_CODE } from '@/utils/Constants';
import { AnimatedSprite, Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'animated-sprites',
  debug: {
    group: 'Display',
    label: 'Animated Sprites',
  },
  assets: {
    preload: {
      bundles: ['platformer'],
    },
  },
});

/** Where the floor starts, as a share of the stage height. */
const FLOOR = 0.72;

type Hero = { root: Container; sprite: AnimatedSprite; caption: Text };

export default class AnimatedSpriteScene extends DemoScene {
  private floor: Graphics;
  private heroes: Hero[] = [];

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          sticky: true,
          items: ['idle', 'walk', 'run', 'climb'].map((name) => ({
            label: name[0].toUpperCase() + name.slice(1),
            line: `hero.setAnimation('${name}');`,
            onPress: () => this.heroes.forEach(({ sprite }) => sprite.setAnimation(name)),
          })),
        },
        {
          type: 'slider',
          label: 'Speed',
          min: 0.05,
          max: 1,
          step: 0.05,
          value: 0.2,
          format: (v) => v.toFixed(2),
          onChange: (v) => {
            this.heroes.forEach(({ sprite }) => (sprite.speed = v));
            this.panel?.code.setLiveLine(`hero.speed = ${Number(v.toFixed(2))};`);
          },
        },
        {
          type: 'toggle',
          label: 'Paused',
          value: false,
          onChange: (on) => {
            this.heroes.forEach(({ sprite }) => (sprite.paused = on));
            this.panel?.code.setLiveLine(`hero.paused = ${on};`);
          },
        },
      ],
      code: [
        'const hero = root.add.animatedSprite({',
        "  sheet: 'characters',",
        '  texturePrefix: `${dir}/${name}_`,',
        "  animation: 'idle',",
        '  animations: {',
        '    walk: { numFrames: 8 },',
        '    climb: { numFrames: 2,',
        '      animationSpeed: 0.05 },',
        '  },',
        '});',
      ].join('\n'),
      liveLine: "hero.setAnimation('idle');",
      uses: ['this.add.animatedSprite', 'onAnimationChange'],
      source: 'apps/kitchen-sink/src/scenes/display/AnimatedSpriteScene.ts',
    });
  }

  async initialize() {
    await super.initialize();
    this.floor = this.stage.add.graphics();
    this.heroes = [
      this._addAnimation('male', 'character_maleAdventurer'),
      this._addAnimation('female', 'character_femaleAdventurer'),
    ];
    this.resizeStage(this.stageSize);
  }

  private _addAnimation(dir: string, name: string): Hero {
    const root = this.stage.add.container({ label: name });

    const hero = root.add.animatedSprite({
      animationSpeed: 0.2, // default animation speed
      animation: 'idle', // default
      sheet: 'characters', // default spritesheet
      texturePrefix: `${dir}/${name}_`, // default prefix
      // zeroPad: 1, // optional default zero padding
      animations: {
        idle: {
          numFrames: 1,
        },
        walk: {
          numFrames: 8,
        },
        run: {
          numFrames: 3,
        },
        climb: {
          numFrames: 2,
          animationSpeed: 0.05, // custom speed for this animation only
        },
      },
    });
    hero.anchor.set(0.5, 1);

    const caption = root.add.text({
      text: hero.currentAnimation.toUpperCase(),
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.sage },
    });
    caption.anchor.set(0.5, 0);
    hero.onAnimationChange.connect((currentAnimation: string) => {
      caption.text = currentAnimation.toUpperCase();
    });

    hero.eventMode = 'static';
    hero.cursor = 'pointer';
    hero.on('pointerup', () => {
      hero.nextAnimation();
      this.panel?.code.setLiveLine('hero.nextAnimation();');
    });
    return { root, sprite: hero, caption };
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.floor) return;
    const floorY = -height / 2 + height * FLOOR;
    this.floor
      .clear()
      .rect(-width / 2, floorY, width, height / 2 - floorY)
      .fill(Front.deepBrine);
    // Two heroes standing on the floor line, scaled to the stage.
    const scale = Math.min(1, (height * 0.5) / this.heroes[0].sprite.texture.height);
    const spacing = Math.min(width * 0.25, 240);
    this.heroes.forEach(({ root, sprite, caption }, i) => {
      sprite.scale.set(scale);
      caption.y = 28;
      root.position.set(Math.round((i === 0 ? -1 : 1) * spacing), Math.round(floorY));
    });
  }
}
