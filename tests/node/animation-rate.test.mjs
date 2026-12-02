import { test } from 'node:test';
import { expect } from './expect.mjs';
import { animationDuration, animationTick, animationTimeMs, getAnimationFps, setAnimationFps, setRenderFps } from '../../www/js/engine/platform/animation.js';

test('animation rate is capped by the render rate, with display treated as 60 FPS', () => {
  setAnimationFps('60');
  setRenderFps('30');
  expect(getAnimationFps()).toBe(30);
  expect([0, 1, 2, 3].map(animationTick)).toEqual([0, 0, 2, 2]);
  setRenderFps('display');
  expect(getAnimationFps()).toBe(60);
  expect([0, 1, 2, 3].map(animationTick)).toEqual([0, 1, 2, 3]);
  setAnimationFps('30');
  expect(getAnimationFps()).toBe(30);
  expect(animationTick(17)).toBe(16);
  expect(animationDuration(0.1)).toBeCloseTo(0.1, 2);
  setAnimationFps('60');
  setRenderFps('display');
});

test('animation clock advances in steps of the effective animation rate', () => {
  setAnimationFps('60');
  setRenderFps('display');
  animationTimeMs();
  setAnimationFps('30');
  const now = performance.now(), start = animationTimeMs(now);
  expect(animationTimeMs(now + 1000 / 60)).toBe(start);
  expect(animationTimeMs(now + 1000 / 30) - start).toBeCloseTo(1000 / 30, 2);
  setAnimationFps('60');
});
