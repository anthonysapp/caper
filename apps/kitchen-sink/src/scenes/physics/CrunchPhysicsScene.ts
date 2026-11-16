import { defineDemo } from '@/shell/demo';
import DemoScene, { type StageLabel } from '@/shell/DemoScene';
import { layoutDemo } from '@/shell/layout';
import { FONT_BODY } from '@/utils/Constants';
import {
  ActionDetail,
  AnimatedSprite,
  Button,
  Camera,
  Container,
  defineScene,
  intBetween,
  Joystick,
  Signal,
  type Size,
  UICanvas,
} from '@caperjs/core';
import {
  Actor,
  ActorCollisionResult,
  CollisionLayer,
  CollisionResult,
  Entity,
  ICrunchPhysicsPlugin,
  Sensor,
  Solid,
} from '@caperjs/plugin-crunch';
import gsap from 'gsap';

import { FederatedPointerEvent, Point, Pool, Rectangle } from 'pixi.js';

export const scene = defineScene({
  id: 'crunch-physics',
  debug: {
    group: 'Physics',
    label: 'Level & Camera',
    order: 6,
  },
  plugins: ['crunch'],
  assets: {
    preload: {
      bundles: ['kenney'],
    },
  },
});

/** Where the hills meet the ground in the 2048px Kenney sky (`bg_layer1..4`). */
const BG_HORIZON = 1480;
/** `.stage-label`: 16px in from the stage corner. */

type PlatformData = {
  isOneWay: boolean;
  direction: number;
};

class Platform extends Solid<PlatformData> {
  type = 'Platform';
  private _player: Player | null = null;

  set player(player: Player) {
    this._player = player;
  }

  public update(dt: number): void {
    if (this._player) {
      const shouldPassThroughMe = this._player.y + this._player.height > this.y;
      if (shouldPassThroughMe) {
        this.removeCollisionMask(CollisionLayer.PLAYER);
      } else {
        this.addCollisionMask(CollisionLayer.PLAYER);
      }
    }
    super.update(dt);
  }
}

class Player extends Actor {
  declare view: AnimatedSprite;
  type = 'Player';
  _active = false;
  debug = false;

  public onKilled: Signal<(player: Player) => void> = new Signal();

  private isJumping = false;
  private direction = 0;

  initialize(): void {
    this.setCollisionLayer(CollisionLayer.PLAYER);
    this.setCollisionMask(CollisionLayer.PLATFORM, CollisionLayer.TRIGGER, CollisionLayer.PLAYER, CollisionLayer.FX);
    this.direction = 1;
    this.view = this.make.animatedSprite({
      animationSpeed: 0.2,
      sheet: 'jumper',
      texturePrefix: 'Players/bunny1_',
      animations: {
        walk: { startIndex: 1, numFrames: 2, loop: true },
        jump: { numFrames: 1 },
        stand: { numFrames: 1 },
      },
    });
    this.view.width = 37;
    this.view.scale.y = this.view.scale.x;

    this.addSignalConnection(
      this.app.actions('jump').connect(this._jump),
      this.app.actions('move_left').connect(this._move),
      this.app.actions('move_right').connect(this._move),
    );

    gsap.to(this.view, {
      alpha: 0.5,
      duration: 0.5,
      repeat: 3,
      yoyo: true,
      ease: 'none',
      onComplete: () => {
        this.view.alpha = 1;
        this.active = true;
      },
    });

    this.view.zIndex = 10;
  }

  private _move(detail: ActionDetail) {
    this.direction = detail.id === 'move_left' ? -1 : 1;
  }

  private _stopMove() {
    this.direction = 0;
    this.velocity.x = 0;
  }

  public squish(): void {
    this.system.removeActor(this);
  }

  public onCollide(result: CollisionResult): void {
    if (result.normal?.y === 1) {
      this.velocity.y = 0;
    }
  }

  public onRemoved(): void {
    super.onRemoved();
    this.system.removeFollowersOf(this);
    this.direction = 1;
    this.onKilled.emit(this);
  }

  private _jump() {
    if (this.isRidingSolid() && !this.isJumping) {
      this.isJumping = true;
    }
  }

  public update(dt: number): void {
    this.velocity.x = this.direction * 500;
    if (this.isJumping) {
      this.velocity.y = Math.min(-this.system.gravity * 0.25, -600);
      this.view.setAnimation('jump');
      this.isJumping = false;
    } else {
      if (this.direction === 0) {
        if (this.view.currentAnimation !== 'stand') {
          this.view.setAnimation('stand');
        }
      } else {
        if (this.view.currentAnimation !== 'walk') {
          this.view.setAnimation('walk');
        }
      }
    }
    super.update(dt);

    // Update each follower's position in a spherical orbit
    this.followers.forEach((follower) => {
      // Initialize follower data if not already set
      if (!follower.data.orbitAngle) {
        follower.data.orbitAngle = Math.random() * Math.PI * 2;
        follower.data.orbitSpeed = 1 + Math.random() * 0.5;
        follower.data.orbitRadius = 40 + Math.random() * 5;
        follower.data.verticalOffset = Math.random() * Math.PI * 2;
        follower.data.orbitDirection = 1;
        follower.data.verticalDirection = 1;
      }

      // Update orbit angles with direction
      follower.data.orbitAngle += follower.data.orbitSpeed * 0.05 * follower.data.orbitDirection;
      follower.data.verticalOffset += follower.data.orbitSpeed * 0.03 * follower.data.verticalDirection;

      // Reverse directions at boundaries
      if (follower.data.orbitAngle >= Math.PI * 2 || follower.data.orbitAngle <= 0) {
        follower.data.orbitDirection *= -1;
      }
      if (follower.data.verticalOffset >= Math.PI * 2 || follower.data.verticalOffset <= 0) {
        follower.data.verticalDirection *= -1;
      }

      // Calculate new position on sphere
      const x = Math.cos(follower.data.orbitAngle) * follower.data.orbitRadius;
      const y = Math.sin(follower.data.verticalOffset) * follower.data.orbitRadius * 0.5;

      // Update follower position relative to player
      follower.followOffset.x = x + 10;
      follower.followOffset.y = y + 20;

      // Determine if particle is in front or behind based on its position
      const isFront = Math.cos(follower.data.orbitAngle) > 0;
      follower.view.zIndex = isFront ? 11 : 9;
    });
  }

  public postUpdate(): void {
    this._stopMove();
  }

  public updateView(): void {
    if (this.view && this.view.visible) {
      this.view.x = this._x - 2;
      if (this.direction === -1) {
        this.view.scale.x = -this.view.scale.y;
        this.view.x += this.view.width;
      } else {
        this.view.scale.x = this.view.scale.y;
      }
      this.view.y = this._y + 0;
    }
  }

  public onActorCollide(result: ActorCollisionResult): void {
    if (result.actor.type === 'FX') {
      if (result.normal?.x !== undefined) {
        result.actor.velocity.x = this.velocity.x * 100 + result.normal.x * -1000;
      }
      result.actor.velocity.y = -2000;
    }
  }
}

class FX extends Actor {
  static ASSETS = ['beige', 'blue', 'brown', 'darkBrown', 'darkGrey', 'green', 'pink'];

  type = 'FX';
  debug: boolean = false;

  init(config: any) {
    super.init(config);
    const asset = FX.ASSETS[Math.floor(Math.random() * FX.ASSETS.length)];
    if (!this.view) {
      this.view = this.make.sprite({ sheet: 'jumper', asset: `Particles/particle_${asset}` });
    }
    const size = this.width;
    this.view.width = size;
    this.view.scale.y = this.view.scale.x;
  }

  update(dt: number): void {
    super.update(dt);
    if (this.isRidingSolid()) {
      this.velocity.x *= 0.95;
    }
  }

  reset() {
    super.reset();
    this.view.visible = false;
  }
}

class Portal extends Sensor {
  private static PORTAL_SIZE = 48;
  type = 'Portal';
  collidableTypes = ['Player', 'FX'];
  declare view: Container;
  private linkedPortal: Portal | null = null;
  public floating: boolean = false;

  public banned: Set<Entity> = new Set<Entity>();

  constructor(config: any) {
    super({
      ...config,
      type: 'Portal',
      width: Portal.PORTAL_SIZE,
      height: Portal.PORTAL_SIZE * 1.5,
    });
  }

  initialize(): void {
    const container = new Container();

    const sprite = this.make.sprite({
      position: [Portal.PORTAL_SIZE / 2, Portal.PORTAL_SIZE / 2],
      sheet: 'jumper',
      asset: 'Items/portal_orange',
      anchor: 0.5,
      angle: 90,
      height: Portal.PORTAL_SIZE,
    });

    const sprite2 = this.make.sprite({
      position: [Portal.PORTAL_SIZE / 2, Portal.PORTAL_SIZE / 2],
      sheet: 'jumper',
      asset: 'Items/portal_yellow',
      anchor: 0.5,
      angle: 90,
      height: Portal.PORTAL_SIZE,
    });

    sprite.scale.x = sprite.scale.y / 2;
    sprite2.scale.x = sprite2.scale.y / 2;

    container.addChild(sprite);
    container.addChild(sprite2);

    gsap.to(sprite2.scale, {
      x: sprite2.scale.x * 1.5,
      y: sprite2.scale.y * 1.5,
      duration: 0.75,
      repeat: -1,
      yoyo: true,
      ease: 'none',
    });

    container.scale.y = 1.5;

    if ((this._config as any).text) {
      container.add.text({
        text: (this._config as any).text,
        style: {
          fontFamily: FONT_BODY,
          fontSize: 32,
          fill: 0x000000,
        },
        position: [23, -25],
        scale: 1 / container.scale.y,
        anchor: [0.5, 0.5],
      });
    }

    this.view = container;
    this.system.addView(this.view);
  }

  onActorEnter(actor: Actor): void {
    if (this.banned.has(actor)) return;
    // this.active = false;
    if (this.linkedPortal) {
      this.linkedPortal.banned.add(actor);
      if (actor.type === 'Player') {
        actor.velocity = { x: 0, y: 0 };
        actor.active = false;
        setTimeout(() => {
          actor.active = true;
        }, 100);
      }
      actor.moveTo(
        this.linkedPortal.x + this.linkedPortal.width / 2 - actor.width / 2,
        this.linkedPortal.y + this.linkedPortal.height - actor.height - 1,
      );
    }
  }

  onActorExit(actor: Actor): void {
    this.banned.delete(actor);
  }

  linkTo(portal: Portal): void {
    this.linkedPortal = portal;
  }
}

/** Bare mode: the camera zooms so about this much of the world's height fills the canvas. */
const BARE_VIEW_H = 500;
/**
 * A framed stage narrower than this (phone) starts at 1x, so the bunny, the platform and the ring are all
 * in frame, and shrinks the touch joystick to fit inside it.
 */
const NARROW_STAGE = 600;
/** The joystick's scale on a narrow stage. */
const NARROW_JOYSTICK = 0.55;

export default class CrunchPhysicsScene extends DemoScene {
  private settings = {
    debug: false,
    itemsToAdd: 100,
    gravity: 6000,
    maxVelocity: 2000,
    gridCellSize: 250,
    useCamera: true,
    zoom: 1.5,
  };
  private physicsContainer: Container;
  private camera: Camera | null = null;

  private player: Player;
  private pf2: Platform;
  private portal1: Portal;
  private portal2: Portal;
  private portal3: Portal;
  private pool = new Pool<FX>(FX, 10000);
  /** The world is built once, at the stage size on entry. */
  private world: Size = { width: 0, height: 0 };
  private particles = -1;
  private countLabel: StageLabel;

  ui: UICanvas;

  get physics(): ICrunchPhysicsPlugin {
    return this.app.getPlugin('crunch') as unknown as ICrunchPhysicsPlugin;
  }

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [{ label: 'Add particles', onPress: () => this._addParticles(this.player.view.getGlobalPosition()) }],
        },
        {
          type: 'toggle',
          label: 'Follow camera',
          value: this.settings.useCamera,
          onChange: (on) => {
            this.settings.useCamera = on;
            this._handleUseCameraChanged();
            this.panel?.code.setLiveLine(on ? `this.camera.zoom(${this.settings.zoom});` : 'this.camera.destroy();');
          },
        },
        {
          type: 'slider',
          label: 'Zoom',
          min: 0.5,
          max: 2.5,
          step: 0.25,
          value: this.settings.zoom,
          format: (v) => `${v.toFixed(2)}x`,
          onChange: (v) => {
            this.settings.zoom = v;
            this._handleCameraZoomChanged();
            this.panel?.code.setLiveLine(`this.camera.zoom(${v});`);
          },
        },
        {
          type: 'slider',
          label: 'Gravity',
          min: -8000,
          max: 8000,
          step: 500,
          value: this.settings.gravity,
          onChange: (v) => {
            this.settings.gravity = v;
            this.physics.system.gravity = v;
            this.panel?.code.setLiveLine(`this.physics.system.gravity = ${v};`);
          },
        },
        {
          type: 'toggle',
          label: 'Debug physics',
          value: this.settings.debug,
          onChange: (on) => {
            this.settings.debug = on;
            this._handleDebugChanged();
          },
        },
      ],
      code: [
        'await this.physics.initialize({',
        '  container: this.physicsContainer,',
        '  gravity: 6000,',
        '});',
        'this.camera = new Camera({',
        '  container: this.physicsContainer,',
        '});',
        'this.camera.follow(this.player.view,',
        '  this.followOffset());',
      ].join('\n'),
      liveLine: 'this.camera.zoom(1.5);',
      uses: ['@caperjs/plugin-crunch', 'Camera'],
      source: 'apps/kitchen-sink/src/scenes/physics/CrunchPhysicsScene.ts',
    });
  }

  protected _handleUseCameraChanged() {
    const { useCamera } = this.settings;
    const { width, height } = this.world;
    if (useCamera) {
      if (this.camera) return;
      this.camera = new Camera({
        container: this.physicsContainer,
        viewportWidth: this.stageSize.width,
        viewportHeight: this.stageSize.height,
        worldWidth: width,
        worldHeight: height,
        minY: -1000,
        lerp: 0.1,
      });
      // Under the stage label and the touch controls.
      this.stage.addChildAt(this.camera, 0);
      this.camera.follow(this.player.view, this.followOffset());
      this._handleCameraZoomChanged();
    } else if (this.camera) {
      this.stage.addChildAt(this.physicsContainer, 0);
      this.camera.destroy();
      this.camera = null;
      this.physicsContainer.position.set(-this.stageSize.width * 0.5, -this.stageSize.height * 0.5);
      this.physicsContainer.pivot.set(0, 0);
    }
  }

  /**
   * Keeps the player low and left of centre, so the camera shows the level ahead and above. Bare mode (the
   * home thumbnail) keeps the player just under the middle, so the action sits in the picture's top two
   * thirds (the card's seal overlaps the bottom).
   */
  private followOffset(): [number, number] {
    return [this.stageSize.width * 0.25, this.stageMode === 'bare' ? 0 : -this.stageSize.height * 0.25];
  }

  protected _handleCameraZoomChanged() {
    const { zoom } = this.settings;
    if (this.camera) {
      // Hold the view inside the world's sides and bottom, so the ground stays at the stage's foot at
      // rest; the sky above is open. The camera divides the follow offset by the zoom, so the bounds do too.
      // Bare mode lets the view drop below the ground, so the player can sit mid-picture.
      const [offsetX, offsetY] = this.followOffset();
      this.camera.minX = offsetX / zoom;
      this.camera.maxX = -offsetX / zoom;
      this.camera.maxY = this.stageMode === 'bare' ? Infinity : offsetY / zoom;
      this.camera.zoom(zoom);
    }
  }

  async initialize() {
    // Before the panel reads the zoom for its slider.
    if (layoutDemo(this.app.size).stage.width < NARROW_STAGE) {
      this.settings.zoom = 1;
    }
    await super.initialize();
    this.world = { ...this.stageSize };
    const { width, height } = this.world;

    this.app.actionContext = 'game';
    this.physicsContainer = this.stage.add.container();
    this.physicsContainer.position.set(-width / 2, -height / 2);
    this._addBg();
    this._addBg({ x: 1, y: 0 });
    this._addBg({ x: 0, y: -1 }, true);
    this._addBg({ x: 1, y: -1 }, true);

    // Initialize physics with the stage as the world boundary
    await this.physics.initialize({
      container: this.physicsContainer,
      gravity: this.settings.gravity,
      maxVelocity: this.settings.maxVelocity,
      gridSize: this.settings.gridCellSize,
      debug: this.settings.debug,
      culling: true,
      enableActorCollisions: false,
      boundary: new Rectangle(0, 0, width, height),
    });

    this._createPortals();

    // Create platforms
    // ground
    this.createPlatform(0, height - 32, width, 32, 'ground_grass', true);

    // Platform 1
    this.createPlatform(100, 600, 200, 32, 'ground_grass_small');

    // Platform 2 (moving)
    this.pf2 = this.createPlatform(400, 600, 200, 32, 'ground_grass');

    gsap.to(this.pf2, {
      y: 1200,
      duration: 3,
      ease: 'none',
      repeat: -1,
      yoyo: true,
    });

    // Platform 3
    this.createPlatform(200, 200, 200, 32, 'ground_grass');

    this._createPlayer();

    this.addControls();
    // Tap the stage to add particles where you tapped.
    this.stage.eventMode = 'static';
    this.stage.on('pointertap', (event: FederatedPointerEvent) =>
      this._addParticles(new Point(event.globalX, event.globalY)),
    );

    // Stage label: the particle count.
    this.countLabel = this.addStageLabel();

    // Bare mode (the home thumbnail) has the whole canvas as its stage: zoom in so the bunny, a ring and the
    // platforms fill the shot instead of open sky.
    if (this.stageMode === 'bare') {
      this.settings.zoom = Math.max(this.settings.zoom, Math.round((this.stageSize.height / BARE_VIEW_H) * 10) / 10);
    }
    this._handleUseCameraChanged();
    this.resizeStage(this.stageSize);
  }

  addControls() {
    this.ui = this.stage.add.uiCanvas({ padding: 10, size: this.stageSize });

    this._joystick = new Joystick({
      inner: this.make.sprite({
        asset: 'joystick/handle',
        sheet: 'ui',
      }),
      outer: this.make.sprite({
        asset: 'joystick/base',
        sheet: 'ui',
      }),
      innerScale: 0.7,
      outerScale: 0.7,
    });

    const jumpButton = this._addButton('a', 'jump');

    // A narrow stage (phone): a smaller joystick, wholly inside the stage's bottom left corner (placed in
    // `resizeStage`; in the UI canvas it measures 0 x 0 and its centre lands on the corner).
    if (this.stageMode === 'framed' && this.stageSize.width < NARROW_STAGE) {
      this._joystick.scale.set(NARROW_JOYSTICK);
      this.stage.add.existing(this._joystick);
      this.narrowJoystick = true;
    } else {
      this.ui.addElement(this._joystick, { align: 'bottom left', padding: { left: 0, bottom: 20 } });
    }
    this.ui.addElement(jumpButton, { align: 'bottom right', padding: { bottom: 10, right: 10 } });

    this.app.controls.touch.addButton(jumpButton);
    this.app.controls.touch.joystick = this._joystick;

    if (!this.app.isTouch) {
      this._joystick.visible = false;
      jumpButton.visible = false;
    }
  }

  private _addButton(buttonId: string, action: string): Button {
    return this.make.button({
      cursor: 'pointer',
      scale: 0.5,
      textures: {
        default: `btn_${buttonId}/up`,
        hover: `btn_${buttonId}/over`,
        disabled: `btn_${buttonId}/up`,
        active: `btn_${buttonId}/down`,
      },
      sheet: 'ui',
      accessibleTitle: action,
      accessibleHint: `Press to ${action}`,
      id: `${buttonId.toUpperCase()}`,
    });
  }
  private _joystick: Joystick;
  private narrowJoystick = false;

  /**
   * The Kenney sky is 2048px square with its hills low in the picture. Line the hills up with the ground
   * so the stage shows the level, not open sky.
   */
  _addBg(offset: { x: number; y: number } = { x: 0, y: 0 }, onlyOne: boolean = false) {
    const ctr = this.physicsContainer.add.container();
    for (let i = 1; i <= (onlyOne ? 1 : 4); i++) {
      ctr.add.sprite({
        asset: `bg_layer${i}`,
        anchor: [0.5, 0],
        roundPixels: true,
      });
    }
    const horizon = this.world.height - 32 - BG_HORIZON;
    ctr.position.set(offset.x * ctr.width - 2, horizon + offset.y * ctr.height + 2);
  }

  protected _createPlayer(): void {
    this.player = new Player({ position: [125, this.world.height - 97], size: [32, 62] });
    this.physics.system.addActor(this.player);
    this.player.onKilled.connectOnce(this._createPlayer);

    if (this.camera) {
      this.camera.follow(this.player.view, this.followOffset());
    }

    if (this.pf2) {
      this.pf2.player = this.player;
    }

    for (let i = 0; i < 20; i++) {
      const fx = this.pool.get({
        position: [this.player.x, this.player.y],
        size: 10,
        collisionLayer: CollisionLayer.PLAYER,
        collisionMask: this.physics.createCollisionMask(CollisionLayer.PLATFORM),
      });
      this.physics.system.addActor(fx);
      this.physicsContainer.addChild(fx.view);
      fx.setFollowing(this.player, { x: intBetween(-50, 50), y: intBetween(-50, 50) });
    }
  }

  protected _handleDebugChanged() {
    this.physics.system.debug = this.settings.debug;
  }

  private createPlatform(
    x: number,
    y: number,
    width: number,
    height: number,
    asset: string,
    isGround: boolean = false,
  ): Platform {
    const sprite = isGround
      ? this.physicsContainer.add.tilingSprite({
          sheet: 'jumper',
          asset: `Environment/${asset}`,
          width,
          height,
          tileScale: { x: 1, y: 0.4 },
        })
      : this.physicsContainer.add.sprite({ sheet: 'jumper', asset: `Environment/${asset}`, width, height });

    return this.physics.createSolid({
      class: Platform,
      type: 'Platform',
      x,
      y,
      width,
      height,
      view: sprite,
      collisionLayer: CollisionLayer.PLATFORM,
      collisionMask: this.physics.createCollisionMask(CollisionLayer.PLAYER, CollisionLayer.FX, CollisionLayer.TRIGGER),
    }) as Platform;
  }

  private _addParticles(pt: Point) {
    pt = this.physicsContainer.toLocal(pt);
    const amount = this.settings.itemsToAdd;
    for (let i = 0; i < amount; i++) {
      const size = Math.round(4 + Math.random() * 10);
      const actor = this.pool.get({
        position: pt,
        size,
        collisionLayer: CollisionLayer.FX,
        collisionMask: this.physics.createCollisionMask(
          CollisionLayer.PLAYER,
          CollisionLayer.PLATFORM,
          CollisionLayer.TRIGGER,
        ),
      });

      this.physics.system.addActor(actor);
      this.physicsContainer.addChild(actor.view);

      // Give initial random velocity
      const angle = Math.random() * Math.PI * 2;
      const amt = Math.max(this.physics.system.gravity * 0.1, 200);
      const speed = amt + Math.random() * amt;

      actor.velocity.x = Math.cos(angle) * speed;
      actor.velocity.y = Math.sin(angle) * speed;

      actor.onCull = () => {
        this.pool.return(actor);
      };

      actor.squish = () => {
        this.pool.return(actor);
      };
    }
  }

  private _createPortals(): void {
    // Create two portals on opposite sides of the scene
    this.portal1 = new Portal({
      position: [200, 400],
      id: 'portal1',
      // text: '1',
      collisionLayer: CollisionLayer.TRIGGER,
      collisionMask: this.physics.createCollisionMask(
        CollisionLayer.PLAYER,
        CollisionLayer.FX,
        CollisionLayer.PLATFORM,
      ),
    });
    this.physics.system.addSensor(this.portal1);

    this.portal2 = new Portal({
      // Keep it above the ground (top edge at height - 32) on short windows. Spawned at a
      // fixed y of 800 it started below the floor whenever the app was under ~900px tall
      // (e.g. a 1280x720 native window), fell forever, and its runaway speed made the
      // sensor's per-pixel overlap scan eat the whole frame.
      position: [700, Math.min(800, this.world.height - 32 - 72 - 8)],
      id: 'portal2',
      // text: '2',
      collisionLayer: CollisionLayer.TRIGGER,
      collisionMask: this.physics.createCollisionMask(
        CollisionLayer.PLAYER,
        CollisionLayer.FX,
        CollisionLayer.PLATFORM,
      ),
    });
    this.physics.system.addSensor(this.portal2);

    this.portal3 = new Portal({
      position: [275, 80],
      id: 'portal3',
      // text: '3',
      collisionLayer: CollisionLayer.TRIGGER,
      collisionMask: this.physics.createCollisionMask(
        CollisionLayer.PLAYER,
        CollisionLayer.FX,
        CollisionLayer.PLATFORM,
      ),
    });
    this.physics.system.addSensor(this.portal3);

    // Link the portals together
    this.portal1.linkTo(this.portal2);
    this.portal2.linkTo(this.portal3);
    this.portal3.linkTo(this.portal1);
  }

  update() {
    if (this.player && this.camera) {
      this.camera.update();
    }
    this.player.velocity.x *= 0.3; // Deceleration
    const particles = this.physics.system.getActorsByType('FX')?.length || 0;
    if (particles !== this.particles) {
      this.particles = particles;
      this.countLabel.text = `PARTICLES: ${particles}`;
    }
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.physicsContainer) return;
    this.stage.hitArea = new Rectangle(-width / 2, -height / 2, width, height);
    if (this.camera) {
      this.camera.viewportWidth = width;
      this.camera.viewportHeight = height;
      this.camera.follow(this.player.view, this.followOffset());
    } else {
      this.physicsContainer.position.set(-width / 2, -height / 2);
    }
    this.ui.size = { width, height };
    this.ui.position.set(-width / 2, -height / 2);
    if (this.narrowJoystick) {
      const r = this._joystick.width / 2;
      this._joystick.position.set(-width / 2 + r + 10, height / 2 - r - 10);
    }
  }

  destroy(): void {
    this.pool.clear();
    this.physics.destroy();
    super.destroy();
  }
}
