import { gsap } from 'gsap';
import { expect, it, vi } from 'vitest';

const { app } = vi.hoisted(() => ({ app: {} as any }));
vi.mock('../core/Application', () => ({ Application: { getInstance: () => app } }));

import '../mixins/factory/const';
import { Container } from '../display/Container';
import { GSAPPlugin } from '../plugins/GSAPPlugin';
import { Input } from './Input';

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
