import { gsap } from 'gsap';
import { expect, it, vi } from 'vitest';

const { app } = vi.hoisted(() => ({ app: {} as any }));
vi.mock('../core/Application', () => ({ Application: { getInstance: () => app } }));

import '../mixins/factory/const';
import { Container } from '../display/Container';
import { GSAPPlugin } from '../plugins/GSAPPlugin';
import { Input } from './Input';

it('does not take the focus back when the player tabs on before the field is ready', () => {
  vi.useFakeTimers();
  const input = Object.assign(Object.create(Input.prototype), { hideCursor: vi.fn() });
  const field = document.body.appendChild(document.createElement('input'));
  input.domElement = field;
  input._focusDomElement();
  input.focusOut();
  vi.runAllTimers();
  expect(document.activeElement).not.toBe(field);
  expect(field.isConnected).toBe(false);
  vi.useRealTimers();
});

it('draws a password that is set from code as stars', () => {
  const input = Object.assign(Object.create(Input.prototype), { options: { type: 'password' }, input: { text: '' } });
  input.value = 'secret';
  expect([input.value, input.input.text]).toEqual(['secret', '******']);
  input.options.type = 'text';
  input.value = 'Anna';
  expect(input.input.text).toBe('Anna');
});

it('stops the entrance of the focus overlay when the overlay is removed during it', () => {
  app.animation = new GSAPPlugin();
  app.addAnimation = app.animation.addAnimation;
  const cloneOverlay = new Container();
  const pivot = cloneOverlay.pivot;
  const input = Object.assign(Object.create(Input.prototype), { cloneOverlay });
  input._showCloneOverlay();
  expect(gsap.getTweensOf([cloneOverlay, pivot])).toHaveLength(2);
  input._removeCloneOverlay();
  expect(gsap.getTweensOf([cloneOverlay, pivot])).toHaveLength(0);
});
