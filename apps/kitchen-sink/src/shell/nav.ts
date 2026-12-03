import { Application } from '@caperjs/core';
import { catalog, type DemoId } from './catalog';

/** Every scene the shell can show: the home plus each catalog demo. */
export type ShellSceneId = DemoId | 'start';

/** Longest a scene change may hold the lock; a load that fails never completes, so this releases it. */
const LOCK_MS = 10_000;

let inFlight = false;
let lockTimer: ReturnType<typeof setTimeout> | undefined;
let wired = false;

function release() {
  inFlight = false;
  clearTimeout(lockTimer);
  lockTimer = undefined;
}

function lock() {
  inFlight = true;
  clearTimeout(lockTimer);
  lockTimer = setTimeout(release, LOCK_MS);
}

/** Tracks scene changes so a double tap cannot start a second load mid-transition (review H6). */
function wire() {
  if (wired) {
    return;
  }
  wired = true;
  const scenes = Application.getInstance().scenes;
  // Back / Forward / a typed hash change scenes without `go()`; they lock too.
  scenes.onSceneChangeStart.connect(() => lock());
  scenes.onSceneChangeComplete.connect(() => release());
}

/**
 * The only way the shell changes scene: set the hash and let the scene manager load it,
 * so browser Back, deep links and the Android back key all work.
 * Ignored while a scene change is in flight, and for the scene already showing.
 * Returns whether the change was requested.
 */
export function go(id: ShellSceneId): boolean {
  wire();
  if (inFlight || window.location.hash === `#${id}`) {
    return false;
  }
  // Lock before the hash changes: the scene manager's start signal comes a tick later.
  lock();
  window.location.hash = id;
  return true;
}

/**
 * An empty or unknown hash becomes `#start` (no new history entry). Otherwise Back from the first demo
 * returns to an empty hash, which the scene manager ignores, and the home never reloads.
 */
export function normaliseHash() {
  if (!Application.getInstance().scenes.getSceneFromHash()) {
    const { pathname, search } = window.location;
    history.replaceState(history.state, '', `${pathname}${search}#start`);
  }
}

export const goHome = () => go('start');

const indexOf = (id: DemoId) => catalog.findIndex((entry) => entry.id === id);

/** The demo before `id` in catalog order, or undefined for the first. */
export const prevOf = (id: DemoId): DemoId | undefined => catalog[indexOf(id) - 1]?.id;

/** The demo after `id` in catalog order, or undefined for the last. */
export const nextOf = (id: DemoId): DemoId | undefined => catalog[indexOf(id) + 1]?.id;
