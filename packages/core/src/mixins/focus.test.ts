import { Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../core/Application', () => ({
  Application: { getInstance: () => ({}) },
}));

import { Focusable } from './focus';
import { Interactive } from './interaction';

function makeThing() {
  class Thing extends Focusable(Interactive(Container)) {}
  const thing = new Thing() as any;
  const counts = { events: 0, signals: 0, calls: 0 };
  thing.click = () => counts.calls++;
  thing.on('click', () => counts.events++);
  // Popups and inputs listen for several of these, and count on hearing one per press.
  thing.onInteraction('click').connect(() => counts.signals++);
  thing.onInteraction('tap').connect(() => counts.signals++);
  thing.onInteraction('pointertap').connect(() => counts.signals++);
  return { thing, counts };
}

describe('Focusable clicks', () => {
  it('one untyped event sent as click and tap clicks once', () => {
    const { thing, counts } = makeThing();
    const e = {}; // Pixi's accessibility layer sends its events without a type

    thing.emit('click', e);
    thing.emit('pointertap', e);
    thing.emit('tap', e);

    expect(counts).toEqual({ events: 1, signals: 1, calls: 1 });
  });

  it('the same recycled event clicks again on the next press', async () => {
    const { thing, counts } = makeThing();
    const e = {};

    thing.emit('click', e);
    thing.emit('pointertap', e);
    thing.emit('tap', e);
    await Promise.resolve();
    thing.emit('click', e);
    thing.emit('pointertap', e);
    thing.emit('tap', e);

    expect(counts).toEqual({ events: 2, signals: 2, calls: 2 });
  });

  it('a real typed click is not repeated', () => {
    const { thing, counts } = makeThing();

    thing.emit('click', { type: 'click' });

    expect(counts).toEqual({ events: 1, signals: 1, calls: 1 });
  });
});
