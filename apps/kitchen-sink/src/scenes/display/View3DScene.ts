import type Robot from '@/entities/Robot';
import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { defineScene, type Container, type Size } from '@caperjs/core';
import type { View3D } from '@caperjs/plugin-3d';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'view-3d',
  debug: {
    group: '3D',
    label: 'View 3D',
  },
  assets: {
    preload: {
      bundles: ['models'],
    },
  },
});

/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;

export default class View3DScene extends DemoScene {
  view: View3D;
  robot: Robot;
  taps = 0;
  private sun: Graphics;
  private nameTag: Container;
  private walk = 0;
  private walkSpeed = 1;
  private scoreLabel: Container;
  private scoreText: Text;
  private scoreBg: Graphics;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            { label: 'Wave', line: "robot.react('Wave');", onPress: () => this.robot.react('Wave') },
            { label: 'Jump', line: "robot.react('Jump');", onPress: () => this.robot.react('Jump') },
          ],
        },
        {
          type: 'slider',
          label: 'Walk',
          min: 0,
          max: 2,
          step: 0.1,
          value: this.walkSpeed,
          format: (v) => `${v.toFixed(1)}x`,
          onChange: (v) => (this.walkSpeed = v),
        },
        {
          type: 'toggle',
          label: '2D behind (sun)',
          value: true,
          onChange: (on) => (this.sun.renderable = on),
        },
        {
          type: 'toggle',
          label: '2D on top (name tag)',
          value: true,
          onChange: (on) => (this.nameTag.renderable = on),
        },
      ],
      code: [
        'const sun = this.stage.add.graphics();',
        'const view = this.stage.add.view3d({',
        '  width,',
        '  height,',
        '  camera: { fov: 36, fitAspect: 1 },',
        '});',
        "const robot = view.add.entity('robot');",
        'const tag = this.stage.add.container();',
        'view.pin(tag, robot, {',
        '  offset: [0, 2, 0],',
        '});',
      ].join('\n'),
      liveLine: 'cube.pop();',
      uses: ['@caperjs/plugin-3d', 'view.pin', 'view.add.entity'],
      source: 'apps/kitchen-sink/src/scenes/display/View3DScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();
    const { width, height } = this.stageSize;

    // 1. 2D behind: anything added before the view draws under it.
    this.sun = this.stage.add.graphics().circle(0, 0, 100).fill(Front.caper);

    // 2. The 3D stage. The view is see-through, so the sun and the stage ground show around it.
    this.view = this.stage.add.view3d({
      width,
      height,
      // fitAspect: on a stage narrower than this the camera widens, so the scene never crops.
      camera: { position: [10, 8.5, 10], lookAt: [0, -0.5, 0], fov: 36, fitAspect: 1 },
      environment: { skyColor: 0xdfe8d0, groundColor: 0x6b7558, intensity: 0.8 },
      shadowFilter: 'pcf-high',
    });
    this.view.add.mesh({
      geometry: 'box',
      scale: [6, 0.4, 6],
      y: -0.2,
      castShadow: false,
      material: this.view.make.material({ color: 0xd9dccf, roughness: 0.9 }),
    });
    this.view.add.light({ color: 0xfff2dc, intensity: 2.6, castShadow: true, position: [-3, 8, 5], lookAt: [0, 0, 0] });

    this.robot = this.view.add.entity('robot', { clip: 'Walking' });
    for (const [x, y, z] of [[-0.8, 1.1, -0.6], [0.7, 1.8, -0.7], [0, 0.9, 0.8]]) {
      const cube = this.view.add.entity('spin-cube', { x, y, z, scale: 0.7 });
      cube.on('pointertap', () => {
        cube.pop();
        this.robot.react('ThumbsUp');
        this.taps++;
        this.setScore();
        this.panel?.code.setLiveLine('cube.pop();');
      });
    }

    // 3. 2D on top: anything added after the view draws over it and wins taps.
    this.nameTag = this.stage.add.container();
    this.nameTag.add.graphics().roundRect(-44, -13, 88, 26, 13).fill(Front.ink);
    this.nameTag.add.text({
      text: 'SCOUT',
      anchor: 0.5,
      style: { fontFamily: FONT_DISPLAY, fontSize: 12, fill: Front.caper, letterSpacing: 2 },
    });
    // Pin 2D to 3D: worldToScreen gives global pixels, then each parent converts them to local space.
    // The tag follows the robot; the sun stays behind the cubes over the stage center.
    this.view.pin(this.nameTag, this.robot, { offset: [0, 2, 0] });
    this.view.pin(this.sun, [0, 2, 0]);

    // Stage label: the tap count, over the view.
    this.scoreLabel = this.stage.add.container();
    this.scoreBg = this.scoreLabel.add.graphics();
    this.scoreText = this.scoreLabel.add.text({
      text: '',
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.setScore();
    this.resizeStage(this.stageSize);
  }

  private setScore() {
    this.scoreText.text = `CUBES TAPPED: ${this.taps}`;
    this.scoreText.position.set(12, 9);
    this.scoreBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.scoreText.width) + 24, Math.ceil(this.scoreText.height) + 18, 4)
      .fill(Front.label);
  }

  update() {
    if (!this.robot) return;
    // Walk a circle around the cubes, facing along it; stand still while reacting.
    if (!this.robot.reacting) this.walk += (this.app.ticker.deltaMS / 1000) * this.walkSpeed;
    const angle = this.walk * 0.45;
    const x = Math.sin(angle) * 2.1;
    const z = Math.cos(angle) * 2.1;
    this.robot.position.set(x, 0, z);
    this.robot.rotation.y = angle + Math.PI / 2;
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.view) return;
    this.view.setSize(width, height);
    this.view.position.set(-width / 2, -height / 2);
    // Re-fit the camera's field of view to the new aspect.
    this.view.resize();
    this.sun.scale.set(Math.min(width * 0.38, height * 0.25) / 100);
    // On a tall stage aim the camera higher, which lowers the scene.
    this.view.camera.lookAt({ x: 0, y: width < height ? 0.8 : -0.5, z: 0 });
    this.scoreLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
