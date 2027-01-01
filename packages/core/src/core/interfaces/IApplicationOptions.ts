import type {
  ActionMap,
  BreakpointsConfig,
  FocusManagerPluginOptions,
  GesturePluginOptions,
  i18nOptions,
  InputManagerOptions,
  LoadSceneMethod,
  ResizerPluginOptions,
  SplashOptions,
} from '../../plugins';
import type {
  AppTypeOverrides,
  AssetLoadingOptions,
  LoggerMode,
  SceneImportList,
  SceneImportListItem,
} from '../../utils';

import type { ApplicationOptions, TextDropShadow } from 'pixi.js';
import type { IScene, ISceneTransition, SceneTransition } from '../../display';
import type { TextStyle } from '../../mixins/factory/props';
import type { CaptionsOptions } from '../../plugins/captions';
import { GSAPPluginOptions } from '../../plugins/GSAPPlugin';
import type { IDataAdapterOptions } from '../../plugins/DataAdapter';
import type { OrientationConfig } from '../../utils/orientation';
import type { PluginConfig } from '../config';
import { IApplication } from './IApplication';

export interface IApplicationOptions extends ApplicationOptions {
  // ---- Start here ----
  /**
   * Names this game for its browser globals and saved data.
   * @default No default. Required for each game.
   * @example id: 'my-game'
   */
  id: string;
  /**
   * Chooses the Application class used to start the game.
   * @default Application
   * @example application: MyGame
   */
  application?: new (...args: any[]) => IApplication;
  /**
   * Chooses the scene shown when the game starts.
   * @default The first discovered scene, unless the URL hash selects one.
   * @example defaultScene: 'menu'
   */
  defaultScene: AppTypeOverrides['Scenes'];
  /**
   * Lists discovered plugins to load for this game.
   * @default []
   * @example plugins: ['myPlugin']
   */
  plugins: PluginConfig[];
  /**
   * Sets the asset manifest and assets loaded at startup or in the background.
   * @default { manifest: './assets.json' }
   * @example assets: { manifest: './assets.json', preload: { bundles: ['ui'] } }
   */
  assets: AssetLoadingOptions;

  // ---- Screen ----
  /**
   * Locks the game to portrait or landscape on supported targets. With no lock, the game follows the device.
   * On mobile browsers, a mismatch shows a rotate overlay and pauses the game. Native and PWA builds use the lock too.
   * The object form can style or replace the overlay; overlay: false removes the overlay and pause, while onMismatchChanged still fires. Build tools need a string literal for the lock.
   * @default No orientation lock or rotate overlay.
   * @example orientation: 'landscape'
   */
  orientation?: OrientationConfig;
  /**
   * Sets minimum size, letterboxing, centering, and safe area handling.
   * @default { autoScroll: false, minWidth: 0, minHeight: 0, letterbox: false, center: false, debug: false, useSafeArea: true }
   * @example resizer: { minWidth: 320, minHeight: 240, letterbox: true }
   */
  resizer: Partial<ResizerPluginOptions>;
  /**
   * Turns off decorative shake, pulse and bob, always or when the player's device asks for less motion.
   * A game can change it at any time with app.motion.reduced.
   * @default { reduced: false }
   * @example motion: { reduced: 'system' }
   */
  motion?: { reduced?: boolean | 'system' };
  /**
   * Resizes the renderer to the element passed to create().
   * @default true
   * @example resizeToContainer: false
   */
  resizeToContainer: boolean;
  /**
   * Names width tiers and responsive modes for layout decisions.
   * @default { tiers: { mobile: 0, tablet: 768, desktop: 1024, wide: 1440 }, modes: {} }
   * @example breakpoints: { tiers: { mobile: 0, desktop: 900 } }
   */
  breakpoints: Partial<BreakpointsConfig>;

  // ---- Scenes ----
  /**
   * Chooses how the first scene and each loadScene call swap scenes.
   * @default 'immediate'
   * @example defaultSceneLoadMethod: 'transitionExitEnter'
   */
  defaultSceneLoadMethod: LoadSceneMethod;
  /**
   * Supplies the transition shown between scenes.
   * @default No transition.
   * @example sceneTransition: Transition
   */
  sceneTransition: ISceneTransition | typeof SceneTransition;
  /**
   * Shows a loading view while the first scene is prepared.
   * @default { view: null, hideWhen: 'firstSceneEnter', zOrder: 'top', preload: { assets: [], bundles: [] } }
   * @example splash: { hideWhen: 'requiredAssetsLoaded' }
   */
  splash: Partial<SplashOptions>;
  /**
   * Reads the scene id from the URL hash and updates it on scene changes.
   * The debug scene menu also enables hash syncing, even when this is false.
   * @default `true` in dev, `false` in a build.
   * @example useHash: true
   */
  useHash: boolean;
  /**
   * Orders scene groups in the debug scene menu.
   * @default []
   * @example sceneGroupOrder: ['main', 'extras']
   */
  sceneGroupOrder: string[];

  // ---- Input ----
  /**
   * Maps game action names to their input behavior.
   * @default {}
   * @example actions: { confirm: { context: '*' } }
   */
  actions: Partial<ActionMap>;
  /**
   * Sets actions and controls for keyboard, pointer, and gamepad input.
   * @default { actions: DefaultActions }
   * @example input: { controls: controls }
   */
  input: Partial<InputManagerOptions>;
  /**
   * Sets which pointers can pan and pinch and when gestures begin.
   * @default { enabled: true, pointerTypes: ['touch'], pinchThreshold: 8, panThreshold: 8, preventDefault: true }
   * @example gesture: { pinchThreshold: 12 }
   */
  gesture?: Partial<GesturePluginOptions>;
  /**
   * Sets the outline drawn around the control that has the focus.
   * @default { outliner: FocusOutliner }
   * @example focus: { outliner: { color: 0xffcc00, lineWidth: 4 } }
   */
  focus: Partial<FocusManagerPluginOptions>;
  /**
   * Gives each Button, Input and other Focusable, and each object with accessible = true, a real but invisible button
   * in the page, so screen readers and the Tab key work. Names come from accessibleTitle, or else the visible text.
   * To leave one control out, set accessible: false on it.
   * @default true
   * @example accessibility: false
   */
  accessibility?: boolean;

  // ---- Sound and text ----
  /**
   * Loads voiceover and captions support.
   * @default false
   * @example useVoiceover: true
   */
  useVoiceover: boolean;
  /**
   * Sets caption font, position, colors, and locale files when voiceover is on.
   * @default { enabled: true, position: 'top', maxWidth: 0.8, backgroundAlpha: 0.4, defaultLocale: 'en', ... }
   * @example captions: { position: 'bottom', maxWidth: 0.8 }
   */
  captions: Partial<CaptionsOptions>;
  /**
   * Sets the starting locale and translation files.
   * @default { defaultLocale: 'en', locales: ['en'], loadAll: false, files: [] }
   * @example i18n: { defaultLocale: 'fr', locales: ['fr', 'en'] }
   */
  i18n: Partial<i18nOptions>;
  /**
   * Sets the base text style for game text.
   * @default { fontFamily: 'Arial', fontSize: 20, fill: 0, align: 'left', wordWrap: false, ... }
   * @example defaultTextStyle: { fontFamily: 'Arial', fontSize: 24 }
   */
  defaultTextStyle: Partial<TextStyle>;
  /**
   * Sets the shared drop shadow style for game text.
   * @default { alpha: 1, angle: Math.PI / 6, blur: 0, color: 'black', distance: 5 }
   * @example defaultDropShadow: { alpha: 0.5, angle: Math.PI / 4, blur: 2, color: 0x000000, distance: 4 }
   */
  defaultDropShadow: TextDropShadow;

  // ---- Saving ----
  /**
   * Sets initial game data and optional local storage backup.
   * @default { initial: {}, namespace: appName, overrideWithLocalStorage: true, backupAll: false, backupKeys: [] }
   * @example data: { initial: initialData, backupAll: true }
   */
  data: Partial<IDataAdapterOptions>;
  /**
   * Creates the game store and data adapter.
   * @default true
   * @example useStore: false
   */
  useStore: boolean;

  // ---- Tools ----
  /**
   * Controls which game messages appear in the console.
   * @default 'development' in dev, 'default' in a build.
   * @example logger: 'disabled'
   */
  logger: LoggerMode;
  /**
   * Shows the rendering statistics panel.
   * @default `true` in dev, `false` in a build.
   * @example showStats: true
   */
  showStats: boolean;
  /**
   * Shows the menu that jumps to any scene.
   * @default `true` in dev, `false` in a build.
   * @example showSceneDebugMenu: true
   */
  showSceneDebugMenu: boolean;
  /**
   * Exposes window.Caper.automation[id] for browser tests.
   * Dev enables it automatically; a build also enables it when VITE_CAPER_AUTOMATION is 'true'.
   * @default `true` in dev, `false` in a build unless VITE_CAPER_AUTOMATION is 'true'.
   * @example automation: true
   */
  automation?: boolean;
  /**
   * Registers custom easing functions with GSAP.
   * @default {}
   * @example gsap: { eases: { soft: (t: number) => t * t } }
   */
  gsap: Partial<GSAPPluginOptions>;
  /**
   * Loads Spine animation support.
   * @default false
   * @example useSpine: true
   */
  useSpine: boolean;
  /**
   * Adds vite-plugin-wasm when the project imports a .wasm module directly.
   * Runtime fetched wasm, such as Rive's locateFile or Pixi transcoders, and Vite ?init or ?url imports work without it.
   * Build tools read this before Vite starts, so changing it needs a dev server restart.
   * @default false
   * @example useWasm: true
   */
  useWasm?: boolean;

  // ---- No longer used ----
  /**
   * @deprecated Has no effect. Delete this line.
   */
  scenes: SceneImportList<IScene>;
  /**
   * @deprecated Has no effect. Delete this line.
   */
  sceneImportList: SceneImportListItem<IScene>[];
  /**
   * @deprecated Has no effect. Delete this line.
   */
  scenesLocation: string;
  /**
   * @deprecated Has no effect. Caper sets it to the element passed to `create()`.
   */
  container: HTMLElement;
  /** @deprecated Removed. Layout is always on now. Delete this line. */
  useLayout?: never;
}
