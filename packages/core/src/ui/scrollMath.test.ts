import { describe, expect, it } from 'vitest';
import { clampScroll, maxScroll, scrollToReveal, stepInertia } from './scrollMath';

describe('scroll math', () => {
  it('clamps to the content overflow, including content smaller than the view', () => {
    expect(maxScroll(240, 100)).toBe(140);
    expect(clampScroll(-20, 240, 100)).toBe(0);
    expect(clampScroll(200, 240, 100)).toBe(140);
    expect(maxScroll(80, 100)).toBe(0);
    expect(clampScroll(30, 80, 100)).toBe(0);
  });

  it('decays velocity with elapsed time and preserves direction', () => {
    expect(stepInertia(0, 16)).toBe(0);
    expect(stepInertia(10, 32)).toBeGreaterThan(0);
    expect(stepInertia(10, 32)).toBeLessThan(stepInertia(10, 16));
    expect(stepInertia(-10, 16)).toBeLessThan(0);
  });

  it('reveals only the obscured edge, respecting padding', () => {
    expect(scrollToReveal(40, 60, 0, 100, 10)).toBe(0);
    expect(scrollToReveal(120, 140, 0, 100, 10)).toBe(50);
    expect(scrollToReveal(10, 30, 50, 100, 10)).toBe(0);
  });

  it('moves as little as it can to fill the view with a child that is larger', () => {
    expect(scrollToReveal(0, 300, 250, 100, 0)).toBe(200);
    expect(scrollToReveal(0, 300, 50, 100, 10)).toBe(50);
    expect(scrollToReveal(120, 400, 0, 100, 0)).toBe(120);
  });
});
