import { loadSetting } from './storage.js';

const frameRate = value => String(value) === '30' ? 30 : 60;
let animationRate = frameRate(loadSetting('animationFps', '60'));
let renderRate = frameRate(loadSetting('fps', 'display'));
let activeRate = Math.min(animationRate, renderRate);
let anchorNow = performance.now();
let anchorTime = anchorNow;
let lastTime = anchorTime;

export function getAnimationFps() {
  return Math.min(animationRate, renderRate);
}

export function setAnimationFps(value) {
  animationRate = frameRate(value);
}

export function setRenderFps(value) {
  renderRate = frameRate(value);
}

export function animationTimeMs(now = performance.now()) {
  const rate = getAnimationFps();
  if (rate !== activeRate) {
    anchorNow = now;
    anchorTime = lastTime;
    activeRate = rate;
  }
  const frames = Math.floor(Math.max(0, now - anchorNow) * rate / 1000 + 1e-6); // (a whole frame computed a hair short in floating point was not counted)
  lastTime = Math.max(lastTime, anchorTime + frames * 1000 / rate);
  return lastTime;
}

export const animationTime = now => animationTimeMs(now) / 1000;
export const animationTick = tick => Math.floor(tick * getAnimationFps() / 60) * 60 / getAnimationFps();
export const animationDuration = seconds => Math.floor(seconds * getAnimationFps()) / getAnimationFps();
