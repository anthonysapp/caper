/**
 * Caper brand palette, mirrored from the `--caper-*` CSS custom properties
 * in `src/css/styles.css`. Import from here when you need a brand color
 * inside a PixiJS scene (fills, strokes, Text tints) so the canvas and the
 * HTML shell stay in lockstep.
 *
 * Values are `0x`-prefixed numbers (Pixi's native form). The matching hex
 * strings live in `styles.css`; keep both in sync on any change.
 *
 * v2.1 — Pro-Retro Style Guide palette. Brighter Caper Green primary,
 * neutral charcoal chrome, Deep Coral accent for destructive/cancel.
 */

/** Front palette — canonical tokens for the-front build. */
export const Front = {
  /** Primary app chrome and scene backgrounds. */
  brine: 0x0f3b2a,
  /** Panels, sidebars, recessed surfaces. */
  deepBrine: 0x0a2a1e,
  /** Primary readable text on dark backgrounds. */
  label: 0xf2f0e2,
  /** Brand accent, highlights, active nav. */
  caper: 0xb5cc3a,
  /** Primary button fill only. */
  tomato: 0xc2371f,
  /** Experimental feature tag only. */
  lemon: 0xf3d447,
  /** Dark ink for text on light or accent surfaces. */
  ink: 0x14201a,
  /** Hairlines, dividers, secondary text. */
  sage: 0xa9bdae,
} as const;

/** @deprecated use Front */
export const CaperColors = {
  /** Primary "Caper Green" — brighter, more saturated than v1 olive. */
  olive: Front.caper,
  /** Highlight green — hover/active states, wordmark accent. */
  oliveHi: Front.caper,
  /** Deep shadow green — pressed state, stroke under pressure. */
  oliveLo: Front.brine,

  /** App background — Deep Charcoal, warm but neutral. */
  ink: Front.brine,
  /** Panel/sidebar surface — slightly lighter than ink. */
  panel: Front.deepBrine,
  /** Raised surfaces, hover states, active nav item. */
  panel2: Front.deepBrine,
  /** Hairlines, dividers, 1px outlines — neutral grey. */
  line: Front.sage,

  /** Primary text — warm off-white. */
  text: Front.label,
  /** Secondary text — nav default, meta rows, captions. */
  textDim: Front.sage,

  /** Deep Coral accent — cancel, destructive, secondary highlight. */
  coral: Front.tomato,
  /** Coral hover tone. */
  coralHi: Front.tomato,
} as const;

export type CaperColorName = keyof typeof CaperColors;