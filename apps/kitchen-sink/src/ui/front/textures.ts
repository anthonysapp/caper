import { Front } from '@/theme';
import type { Container } from '@caperjs/core';
import type { Graphics, Renderer, Texture } from 'pixi.js';

/** One rounded rect, optionally with a hard offset shadow, an outline and a 3px ring inside its edge. */
export interface ShapeStyle {
  width: number;
  height: number;
  /** Corner radius; defaults to a full pill (height / 2). */
  radius?: number;
  fill?: number;
  /** Outline drawn inside the shape's edge. */
  border?: { width: number; color: number };
  /** Hard offset block drawn first, in the same texture (never blurred). */
  shadow?: { offset: number; color: number };
}

/** Anything with the Caper factory and app (a Caper `Container`, a `Button`). */
export type Owner = Pick<Container, 'make' | 'destroyed'> & { app: { renderer: Renderer } };

/** A baked texture and every object that asked for it. */
interface Entry {
  texture: Texture;
  owners: Set<{ destroyed: boolean }>;
}

const cache = new Map<string, Entry>();

/**
 * Frees every texture whose owners are all destroyed. Owners are the object that asked for the
 * texture or an ancestor of the one that shows it, so a freed texture is no longer on screen.
 * Runs before each new bake, so rebuilding for a new width frees the old width's textures.
 */
function sweep() {
  for (const [key, entry] of cache) {
    for (const owner of entry.owners) {
      if (owner.destroyed) {
        entry.owners.delete(owner);
      }
    }
    if (entry.owners.size === 0) {
      entry.texture.destroy(true);
      cache.delete(key);
    }
  }
}

/** How many baked textures are live (for checks: it must stay bounded while the window resizes). */
export const bakedCount = () => cache.size;

/**
 * Bakes a rounded rect to a texture (`Button` needs textures; there is no rounded-rect widget).
 * Cached by `kind:w:h:state`, so every pill of one size and state shares one texture. A texture lives
 * while any owner that asked for it lives (see `sweep`); pass the object that shows it, or an ancestor.
 */
function bake(owner: Owner, key: string, style: ShapeStyle): Texture {
  const hit = cache.get(key);
  if (hit && !hit.texture.destroyed) {
    hit.owners.add(owner);
    return hit.texture;
  }
  sweep();
  const { width, height, fill, border, shadow } = style;
  const radius = style.radius ?? height / 2;
  const g = owner.make.graphics();
  if (shadow) {
    g.roundRect(shadow.offset, shadow.offset, width, height, radius).fill(shadow.color);
  }
  // A transparent full-size rect keeps the texture's bounds at width x height for outline-only shapes.
  g.rect(0, 0, width + (shadow?.offset ?? 0), height + (shadow?.offset ?? 0)).fill({ color: 0, alpha: 0 });
  if (fill !== undefined) {
    g.roundRect(0, 0, width, height, radius).fill(fill);
  }
  if (border) {
    const half = border.width / 2;
    g.roundRect(half, half, width - border.width, height - border.width, Math.max(0, radius - half)).stroke({
      width: border.width,
      color: border.color,
    });
  }
  const texture = owner.app.renderer.generateTexture({
    target: g,
    resolution: Math.max(2, owner.app.renderer.resolution),
    antialias: true,
  });
  g.destroy();
  cache.set(key, { texture, owners: new Set([owner]) });
  return texture;
}

export type PillKind =
  | 'primary'
  | 'outline'
  | 'outlineActive'
  | 'control'
  | 'controlActive'
  | 'chip'
  | 'chipActive'
  | 'copy';
export type PillState = 'default' | 'hover';

/**
 * Pill textures for `PillButton` and the code block's Copy button (boards: `.button`, `.copy-code`).
 * `hover` doubles as the keyboard focus ring on Brine pills: a 3px Caper edge. Control pills and Copy
 * keep their resting look on hover; their ring is drawn outside them by `drawFocusRing`.
 */
export function pillTexture(
  owner: Owner,
  kind: PillKind,
  width: number,
  height: number,
  state: PillState = 'default',
): Texture {
  width = Math.round(width);
  height = Math.round(height);
  const key = `pill:${kind}:${width}:${height}:${state}`;
  const hover = state === 'hover';
  const ring = 3;
  switch (kind) {
    case 'primary':
      return bake(owner, key, {
        width,
        height,
        fill: Front.tomato,
        border: hover ? { width: ring, color: Front.caper } : undefined,
      });
    case 'outline':
      return bake(owner, key, {
        width,
        height,
        border: { width: hover ? ring : 2, color: hover ? Front.caper : Front.label },
      });
    case 'outlineActive':
      return bake(owner, key, {
        width,
        height,
        fill: Front.caper,
        border: hover ? { width: ring, color: Front.label } : undefined,
      });
    case 'control':
      return bake(owner, key, { width, height, border: { width: 1, color: Front.ink } });
    case 'controlActive':
      return bake(owner, key, { width, height, fill: Front.caper });
    case 'chip':
      return bake(owner, key, {
        width,
        height,
        border: { width: hover ? 2 : 1, color: hover ? Front.label : Front.sage },
      });
    case 'chipActive':
      return bake(owner, key, {
        width,
        height,
        fill: Front.caper,
        border: hover ? { width: 2, color: Front.label } : undefined,
      });
    case 'copy':
      return bake(owner, key, { width, height, radius: 4, border: { width: 1, color: Front.label } });
  }
}

/** Gap between a control's edge and its focus ring, so a focused outline pill reads apart from a resting one. */
const RING_GAP = 2;
const RING_WIDTH = 3;

/**
 * Focus ring outside a rounded rect (control pills, Copy, the toggle): 2px of whatever sits behind
 * (Label in the panel), then a 3px ring. Ink on Label, Caper on the code shell.
 */
export function drawFocusRing(
  g: Graphics,
  rect: { x: number; y: number; width: number; height: number; radius: number },
  color: number = Front.ink,
): Graphics {
  const o = RING_GAP + RING_WIDTH / 2;
  return g
    .clear()
    .roundRect(rect.x - o, rect.y - o, rect.width + o * 2, rect.height + o * 2, rect.radius + o)
    .stroke({ width: RING_WIDTH, color });
}

/** A Label card with its hard Deep brine shadow (6,6 at rest, 10,10 on hover/focus). */
export function cardTexture(owner: Owner, width: number, height: number, lifted = false): Texture {
  width = Math.round(width);
  height = Math.round(height);
  const offset = lifted ? 10 : 6;
  return bake(owner, `card:${width}:${height}:${lifted ? 'lifted' : 'rest'}`, {
    width,
    height,
    radius: 10,
    fill: Front.label,
    shadow: { offset, color: Front.deepBrine },
  });
}
