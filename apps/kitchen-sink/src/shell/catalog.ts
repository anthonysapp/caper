import type { AssetTextures } from '@/types/caper-assets';
import type { AppScenes } from '@caperjs/core';

export type DemoGroup = '3D' | 'Physics' | 'Display' | 'UI' | 'Audio' | 'Framework' | 'Accessibility' | 'Store';
/** `screen-reader` is a test scene, for `scripts/accessibility.mjs` and for trying a screen reader by hand. */
export type DemoId = Exclude<AppScenes, 'start' | 'screen-reader'>;

export interface CatalogEntry {
  id: DemoId;
  name: string; // "Camera Rig"
  group: DemoGroup;
  blurb: string; // "Follow, cut, shake, orbit. One line each."
  experimental?: true;
}

export const groups = [
  '3D',
  'Physics',
  'Display',
  'UI',
  'Audio',
  'Framework',
  'Accessibility',
  'Store',
] as const satisfies readonly DemoGroup[];

export const catalog = [
  {
    id: 'view-3d',
    name: 'View 3D',
    group: '3D',
    blurb: '2D art behind, a 3D stage, 2D UI on top.',
    experimental: true,
  },
  {
    id: 'camera-rig',
    name: 'Camera Rig',
    group: '3D',
    blurb: 'Follow, cut, shake, orbit. One line each.',
    experimental: true,
  },
  { id: 'crunch-physics', name: 'Level & Camera', group: 'Physics', blurb: 'A platformer level with a follow camera.' },
  { id: 'endless-runner', name: 'Endless Runner', group: 'Physics', blurb: 'Spawn, recycle and collide, forever.' },
  { id: 'animated-sprites', name: 'Animated Sprites', group: 'Display', blurb: 'Sprite sheets with named animations.' },
  { id: 'spine', name: 'Spine Animations', group: 'Display', blurb: 'Skeletal animation, mixed and blended.' },
  { id: 'rive', name: 'Rive', group: 'Display', blurb: 'Rive files with state machines.' },
  { id: 'buttons', name: 'Buttons', group: 'UI', blurb: 'States, sounds and focus on one button.' },
  { id: 'text', name: 'Text', group: 'UI', blurb: 'Web fonts, HTML text and bitmap fonts.' },
  { id: 'ui-popup', name: 'Popups', group: 'UI', blurb: 'Stacked popups with backdrops.' },
  { id: 'flex-container', name: 'Flex Container', group: 'UI', blurb: 'Flexbox layout for game UI.' },
  { id: 'ui-canvas', name: 'UI Canvas', group: 'UI', blurb: 'Pin UI to nine screen regions.' },
  { id: 'ui-toaster', name: 'Toaster', group: 'UI', blurb: 'Queued toasts in any corner.' },
  { id: 'ui-input', name: 'Input', group: 'UI', blurb: 'Text fields that work on phones.' },
  { id: 'solid-jsx-prototype', name: 'Solid JSX', group: 'UI', blurb: 'Declare UI with JSX.' },
  { id: 'audio', name: 'Music & SFX', group: 'Audio', blurb: 'Channels, volume and crossfades.' },
  { id: 'music', name: 'Mute Toggling', group: 'Audio', blurb: 'Mute per channel or all at once.' },
  { id: 'level', name: 'Typed Scene Props', group: 'Framework', blurb: 'Pass typed props when loading a scene.' },
  { id: 'breakpoints', name: 'Breakpoints', group: 'Framework', blurb: 'Layout that reacts to screen size.' },
  { id: 'assets', name: 'Assets', group: 'Framework', blurb: 'Bundles that load when a scene needs them.' },
  { id: 'pause', name: 'Pause', group: 'Framework', blurb: 'Pause the game, keep the menu alive.' },
  { id: 'timer', name: 'Timer', group: 'Framework', blurb: 'Stopwatches and countdowns that pause.' },
  { id: 'focus', name: 'Focus Management', group: 'Accessibility', blurb: 'Keyboard and gamepad focus, in layers.' },
  {
    id: 'voiceover',
    name: 'Voiceovers & Captions',
    group: 'Accessibility',
    blurb: 'Voiceover queue with live captions.',
  },
  { id: 'firebase', name: 'Firebase', group: 'Store', blurb: 'Save and load through a plugin.' },
] as const satisfies readonly CatalogEntry[];

// Compile-time completeness: adding a scene without a catalog row fails `tsc`.
type Missing = Exclude<DemoId, (typeof catalog)[number]['id']>;
export const _allScenesListed: [Missing] extends [never] ? true : Missing = true;

// Compile-time completeness: a scene without a committed thumbnail fails `tsc`
// (run `pnpm --filter caper-kitchen-sink thumbs`, then build).
type MissingThumb = Exclude<`thumbs/${DemoId}`, AssetTextures>;
export const _allThumbsPresent: [MissingThumb] extends [never] ? true : MissingThumb = true;

/** Two-digit job number, 1-based catalog position: jobNumber('camera-rig') === '02'. */
export const jobNumber = (id: DemoId): string =>
  String(catalog.findIndex((entry) => entry.id === id) + 1).padStart(2, '0');

export const entryOf = (id: DemoId): CatalogEntry => catalog.find((entry) => entry.id === id)!;
