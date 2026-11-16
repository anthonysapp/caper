import type Robot from '@/entities/Robot';
import type SpinCube from '@/entities/SpinCube';
import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { CaperColors, Front } from '@/theme';
import { FONT_CODE } from '@/utils/Constants';
import { defineScene, type Container, type Size } from '@caperjs/core';
import type { View3D } from '@caperjs/plugin-3d';
import type { CameraRig } from '@caperjs/plugin-klipp';
import type { Mesh3D } from '@pixi/3d';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'camera-rig',
  debug: { group: '3D', label: 'Camera Rig' },
  assets: { preload: { bundles: ['models'] } },
});

const TRACK = 5;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;

type Shot = 'follow' | 'overview' | 'orbit';

export default class CameraRigScene extends DemoScene {
  view: View3D;
  rig: CameraRig;
  robot: Robot;
  cube: SpinCube;
  private lap = 0;
  private blend = 1;
  private shot: Shot = 'follow';
  private dashes: Mesh3D[] = [];
  private shotLabel: Container;
  private shotText: Text;
  private shotBg: Graphics;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          sticky: true,
          items: [
            { label: 'Follow', onPress: () => this.cut('follow') },
            { label: 'Overview', onPress: () => this.cut('overview') },
            {
              label: 'Orbit',
              onPress: () => {
                this.rig.orbit({ target: this.robot.chest });
                this.setShot('orbit', 'rig.orbit({ target: robot });');
              },
            },
            {
              label: 'Shake',
              onPress: () => {
                this.rig.shake({ amplitude: 0.5 });
                this.panel?.code.setLiveLine('rig.shake({ amplitude: 0.5 });');
              },
            },
          ],
        },
        {
          type: 'slider',
          label: 'Blend',
          min: 0,
          max: 2,
          step: 0.1,
          value: this.blend,
          format: (v) => `${v.toFixed(1)} s`,
          onChange: (v) => {
            this.blend = v;
            if (this.shot !== 'orbit') {
              this.panel?.code.setLiveLine(this.cutLine(this.shot));
            }
          },
        },
        {
          type: 'toggle',
          label: 'Show path',
          value: true,
          onChange: (on) => this.dashes.forEach((dash) => (dash.visible = on)),
        },
      ],
      code: [
        'const rig = view.add.cameraRig({',
        '  fitAspect: 0.8,',
        '});',
        "rig.add.shot('follow', {",
        '  follow: robot,',
        '  offset: [0, 2.8, -4.8],',
        '});',
        "rig.add.shot('overview', {",
        '  position: [0, 15, 19],',
        '});',
      ].join('\n'),
      liveLine: this.cutLine('follow'),
      uses: ['@caperjs/plugin-3d', '@caperjs/plugin-klipp', 'view.add.cameraRig'],
      source: 'apps/kitchen-sink/src/scenes/display/CameraRigScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();
    const { width, height } = this.stageSize;

    // Fog in the scene's background colour: the ground fades out instead of ending at an edge.
    this.view = this.stage.add.view3d({
      width,
      height,
      fog: { type: 'linear', color: CaperColors.ink, near: 14, far: 46 },
      environment: { skyColor: 0xdfe8d0, groundColor: 0x6b7558, intensity: 0.8 },
      shadowFilter: 'pcf-high',
    });
    this.view.add.mesh({
      geometry: 'plane',
      rotation: [-Math.PI / 2, 0, 0],
      scale: 120,
      castShadow: false,
      material: this.view.make.material({ color: 0x3a3c3b, roughness: 1 }),
    });
    this.view.add.light({ color: 0xfff2dc, intensity: 2.6, castShadow: true, position: [-4, 8, 5], lookAt: [0, 0, 0] });

    // Many meshes, one material each: a ring of pillars and the dashes of the track.
    const stone = this.view.make.material({ color: 0xc4c8b8, roughness: 0.9 });
    const paint = this.view.make.material({ color: CaperColors.olive, roughness: 0.8 });
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const [x, z] = [Math.cos(angle), Math.sin(angle)];
      this.dashes.push(
        this.view.add.mesh({
          material: paint,
          castShadow: false,
          x: x * TRACK,
          y: 0.02,
          z: z * TRACK,
          rotation: [0, -angle, 0],
          scale: [0.16, 0.04, 0.7],
        }),
      );
      if (i % 2 === 0) continue;
      const height = 1 + (i % 3) * 0.9;
      this.view.add.mesh({
        material: stone,
        x: x * 10,
        y: height / 2,
        z: z * 10,
        rotation: [0, -angle, 0],
        scale: [0.9, height, 0.9],
      });
    }

    this.cube = this.view.add.entity('spin-cube', { y: 1.4 });
    this.robot = this.view.add.entity('robot', { clip: 'Running' });

    this.rig = this.view.add.cameraRig({ fitAspect: 0.8 });
    // Models face +Z and the offset turns with the target, so "behind and above" is a negative z.
    this.rig.add.shot('follow', {
      priority: 10,
      follow: this.robot,
      offset: [0, 2.8, -4.8],
      damping: 0.5,
      lookAt: this.robot.chest,
    });
    this.rig.add.shot('overview', { position: [0, 15, 19], lookAt: [0, 0, 0] });

    this.cube.on('pointertap', () => {
      // An orbit drag that ends on the cube is not a tap.
      if (this.rig.dragging) return;
      this.cube.pop();
    });

    // Stage label, over the view.
    this.shotLabel = this.stage.add.container();
    this.shotBg = this.shotLabel.add.graphics();
    this.shotText = this.shotLabel.add.text({
      text: '',
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.setShot('follow');
    this.resizeStage(this.stageSize);
  }

  private cutLine(shot: Shot) {
    return `rig.cut('${shot}', { blend: ${Number(this.blend.toFixed(1))} });`;
  }

  private cut(shot: 'follow' | 'overview') {
    this.rig.cut(shot, { blend: this.blend });
    this.setShot(shot, this.cutLine(shot));
  }

  /** The stage label names the live shot; `line` becomes the marked line under the code. */
  private setShot(shot: Shot, line?: string) {
    this.shot = shot;
    if (line) {
      this.panel?.code.setLiveLine(line);
    }
    this.shotText.text = `SHOT: ${shot.toUpperCase()}`;
    this.shotText.position.set(12, 9);
    this.shotBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.shotText.width) + 24, Math.ceil(this.shotText.height) + 18, 4)
      .fill(Front.label);
  }

  update() {
    if (!this.robot) return;
    // Run the track. deltaMS already includes ticker.speed and stops with pause.
    this.lap += (this.app.ticker.deltaMS / 1000) * 0.5;
    this.robot.position.set(Math.cos(this.lap) * TRACK, 0, Math.sin(this.lap) * TRACK);
    this.robot.rotation.y = -this.lap;
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.view) return;
    this.view.setSize(width, height);
    this.view.position.set(-width / 2, -height / 2);
    // Re-fit the camera's field of view to the new aspect.
    this.view.resize();
    this.shotLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
