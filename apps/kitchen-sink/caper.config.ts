import { KitchenSinkApplication } from '@/KitchenSinkApplication';

const hasRollbarToken = !!import.meta.env.VITE_ROLLBAR_ACCESS_TOKEN;
if (!hasRollbarToken) {
  console.warn(
    '[kitchen-sink] Rollbar disabled — set VITE_ROLLBAR_ACCESS_TOKEN to enable error reporting in production builds.',
  );
}
import EN from '@/locales/en';
import { Transition } from '@/scenes/Transition';
import { Front } from '@/theme';
import { ExampleOutliner } from '@/ui/ExampleOutliner';
import { FONT_BODY } from '@/utils/Constants';
import { CustomEases } from '@/utils/Easing';
import {
  defineActions,
  defineBreakpoints,
  defineButtons,
  defineConfig,
  defineContexts,
  defineControls,
  defineData,
  type KeyboardKey,
} from '@caperjs/core';

/** Default template */
export const contexts = defineContexts(['default', 'game', 'menu', 'popup']);

export const actions = defineActions(contexts, {
  // keyboard down actions
  stop_move_left: { context: ['game'] },
  stop_move_right: { context: ['game'] },
  move_left: { context: ['game'] },
  move_right: { context: ['game'] },
  move_down: { context: ['game'] },
  warp: { context: ['game'] },
  jump: { context: ['game'] },
  combo: { context: '*' },
  // keyboard up actions
  toggle_pause: { context: '*' },
  close: { context: ['menu', 'popup'] },
  // shell navigation: Escape goes home, [ and ] walk the catalog (src/shell/DemoScene.ts)
  back: { context: ['default', 'game'] },
  previous: { context: ['default', 'game'] },
  next: { context: ['default', 'game'] },
  select: { context: ['menu', 'default'] },
  show_popup: { context: '*' },
  // firebase
  save_to_firebase: { context: '*' },
  load_from_firebase: { context: '*' },
  clear_firebase: { context: '*' },
  delete_from_firebase: { context: '*' },
  // physics
  drop: { context: ['game'] },
  // audio
  music: { context: '*' },
  sfx: { context: '*' },
  // voiceover
  vo: { context: '*' },
  pause_vo: { context: '*' },
  stop_vo: { context: '*' },
  caption_theme: { context: '*' },
});

/** Don't touch */
/** Don't touch */

const buttons = defineButtons(['A', 'B']);

export const controls = defineControls(actions, buttons, {
  keyboard: {
    down: {
      move_left: ['ArrowLeft', 'A'],
      move_right: ['ArrowRight', 'D'],
      move_down: ['ArrowDown', 'S'],
      jump: ['ArrowUp', 'Space', 'W'],
      warp: 'Q',
      combo: 'Shift+L',
    },
    up: {
      // 'GoBack' is Android's back button/gesture, delivered as a key by @caperjs/plugin-tauri.
      // Same key on two actions: the action contexts pick (close in menu/popup, pause elsewhere).
      toggle_pause: ['P', 'GoBack'],
      close: ['Escape', 'GoBack'],
      stop_move_left: ['ArrowLeft', 'A'],
      stop_move_right: ['ArrowRight', 'D'],
      select: ['Enter', 'Space'],
      back: 'Escape',
      // KeyboardKey has no '[' or ']' (its 'BracketLeft' / 'BracketRight' never match event.key); see KNOWN_BUGS.md.
      previous: '[' as KeyboardKey,
      next: ']' as KeyboardKey,
    },
  },
  touch: {
    down: {
      jump: 'A',
      warp: 'B',
    },
    joystick: {
      move_left: ['left', 'bottom_left', 'top_left'],
      move_right: ['right', 'bottom_right', 'top_right'],
    },
  },
});
/** End of Default Template */

export type AnalyticsEvents = {
  foo: { bar: string; baz: number; qux: boolean };
};

export const dataSchema = defineData({
  foo: '' satisfies string,
  bar: 0 satisfies number,
  num: 0 satisfies number,
  saved: '' satisfies string,
  list: [] as string[],
  list2: [] as number[],
  baz: {
    qux: false satisfies boolean,
    quux: [] as string[],
  },
});

export const breakpoints = defineBreakpoints({
  tiers: { mobile: 0, tablet: 768, desktop: 1024, wide: 1440 },
  modes: { stacked: { below: 880 } },
});

export default defineConfig({
  id: 'KitchenSinkApplication',
  application: KitchenSinkApplication,
  sceneTransition: Transition,
  defaultSceneLoadMethod: 'transitionExitEnter',
  useSpine: true,
  useLayout: true,
  showSceneDebugMenu: false,
  // The dev FPS meter (StatsPlugin) sits bottom-right, over the nav strip's Next link.
  showStats: false,
  useHash: true,
  useVoiceover: true,
  defaultScene: 'start',
  defaultTextStyle: {
    fontFamily: FONT_BODY,
    fontSize: 24,
    fill: Front.label,
  },
  sceneGroupOrder: ['Start', 'Framework', 'Display', 'Audio', 'UI', 'Accessibility', 'Crunch Physics', 'Rive', 'Store'],
  gsap: {
    eases: CustomEases,
  },
  data: {
    initial: {
      bar: 5,
      saved: 'QUX',
      list: ['hello', 'world'],
      list2: [0, 1],
    },
    backupKeys: [],
  },
  focus: {
    outliner: ExampleOutliner,
  },
  actions,
  breakpoints,
  input: {
    controls,
  },
  assets: {
    preload: {
      bundles: ['splash', 'required', 'game'],
    },
    background: {
      bundles: ['audio', 'spine'],
    },
  },
  plugins: [
    'test',
    'google-analytics',
    [
      'crunch',
      {
        autoLoad: false,
      },
    ],
    [
      'rive',
      {
        autoLoad: false,
      },
    ],
    // Rollbar requires VITE_ROLLBAR_ACCESS_TOKEN (see plugin-rollbar). The demo
    // must run without secrets (contributors, CI), so skip it when unset.
    ...(hasRollbarToken
      ? [
          [
            'rollbar',
            {
              options: {
                isDev: import.meta.env.MODE === 'development',
                environment: import.meta.env.MODE,
              },
            },
          ] as ['rollbar', { options?: any }],
        ]
      : []),
    'firebase',
    // Inert on the web; only does anything inside the Tauri shell (native:dev / native:build).
    'tauri',
    '3d',
    'klipp',
  ],
  i18n: {
    loadAll: true,
    locales: ['en', 'fr', 'fr-json'],
    files: [
      { id: 'en', module: EN },
      { id: 'fr', module: () => import('./src/locales/fr') },
      { id: 'fr-json', json: 'locales/fr.json' },
    ],
  },
  captions: {
    files: [
      { id: 'en', json: 'audio/vo/en/cc.json' },
      { id: 'fr', json: 'audio/vo/fr/cc.json' },
    ],
    backgroundAlpha: 0.5,
    backgroundColor: 0x0,
    textColor: 0xffffff,
    maxWidth: 0.4,
  },
  autoDensity: false,
  resizeToContainer: true,
  resizer: {
    minWidth: 360,
    minHeight: 560,
    letterbox: false,
    center: false,
  },
  resolution: 2,
});

/** End of User config */
