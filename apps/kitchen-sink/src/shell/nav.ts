import { Application } from '@caperjs/core';
import { catalog, type DemoId } from './catalog';

/** Every scene the shell can show: the home plus each catalog demo. */
export type ShellSceneId = DemoId | 'start';

let inFlight = false;
let wired = false;

/** Tracks scene changes so a double tap cannot start a second load mid-transition (review H6). */
function wire() {
  if (wired) {
    return;
  }
  wired = true;
  const scenes = Application.getInstance().scenes;
  scenes.onSceneChangeStart.connect(() => (inFlight = true));
  scenes.onSceneChangeComplete.connect(() => (inFlight = false));
}

/**
 * The only way the shell changes scene: set the hash and let the scene manager load it,
 * so browser Back, deep links and the Android back key all work.
 * Ignored while a scene change is in flight. Returns whether the change was requested.
 */
export function go(id: ShellSceneId): boolean {
  wire();
  if (inFlight) {
    return false;
  }
  window.location.hash = id;
  return true;
}

export const goHome = () => go('start');

const indexOf = (id: DemoId) => catalog.findIndex((entry) => entry.id === id);

/** The demo before `id` in catalog order, or undefined for the first. */
export const prevOf = (id: DemoId): DemoId | undefined => catalog[indexOf(id) - 1]?.id;

/** The demo after `id` in catalog order, or undefined for the last. */
export const nextOf = (id: DemoId): DemoId | undefined => catalog[indexOf(id) + 1]?.id;
