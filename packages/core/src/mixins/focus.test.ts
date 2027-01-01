import { Container } from 'pixi.js';
import { expect, it, vi } from 'vitest';

const focus = vi.hoisted(() => ({ setFocus: vi.fn(), keyboardActive: false }));
vi.mock('../core/Application', () => ({
  Application: { getInstance: () => ({ focus }) },
}));

import { Focusable } from './focus';
import { Interactive } from './interaction';

it('one click gives one event, one signal and one call', () => {
  class Thing extends Focusable(Interactive(Container)) {}
  const thing = new Thing() as any;
  const counts = { events: 0, signals: 0, calls: 0 };
  thing.click = () => counts.calls++;
  thing.on('click', () => counts.events++);
  thing.onInteraction('click').connect(() => counts.signals++);
  thing.onInteraction('tap').connect(() => counts.signals++);

  thing.emit('click', { type: 'click' });

  expect(counts).toEqual({ events: 1, signals: 1, calls: 1 });
});

it('the mouse gives the focus, but not while the player uses the keyboard', () => {
  const thing = new (Focusable(Container))() as any;
  focus.keyboardActive = true;
  thing.emit('mouseover', { type: 'mouseover' });
  expect(focus.setFocus).not.toHaveBeenCalled();
  focus.keyboardActive = false;
  thing.emit('mouseover', { type: 'mouseover' });
  expect(focus.setFocus).toHaveBeenCalledExactlyOnceWith(thing);
});
