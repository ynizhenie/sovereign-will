// Keyboard, mouse and touch: what the player presses, turned into the game's commands (pause, leaving
// possession, camera drag and zoom, taps on the map)

import { canvas, getViewScale } from './canvas.js';
import { camera, clampCamera, getCanvasScreenCoords, setZoom, updateInputPos } from './camera.js';
import { unpossess } from '../../domains/colony/settlers/index.js';
import { togglePause } from '../../app/index.js';
import { isCameraLocked } from '../../modes/endless/index.js';

export const keys = {};

export let mouse = { x: 0, y: 0 };

// Shift held: a building placed keeps the build mode on, to place another (see handleCanvasClick)
export let shiftDown = false;

// a touch screen
export const isTouchScreen = () => (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0;

export let touchStartDist = 0;

export let touchStartZoom = 1;

export let touchDragPoint = { x: 0, y: 0 };

export let touchStartPos = { x: 0, y: 0 };

export let isTouchDragging = false;

export let isTap = false;

export let lastTouchEnd = 0;

// What this file sets up as the game starts (called by app/boot.js)
export function initInput() {
  bindKeyboard();
  bindMouse();
  bindTouch();
  keepPageStill();
}

// Keys: Shift held (to keep a build mode), Space or P to pause, Escape out of possession (#326: a possessed
// settler moves by taps, no keys or joystick; it's picked in its card, not by Tab)
function bindKeyboard() {
  window.addEventListener('keydown', e => {
    if (e.key === 'Shift') shiftDown = true;
    if (e.code === 'Space' || (e.code === 'KeyP' && !e.repeat && document.activeElement?.tagName !== 'INPUT')) { e.preventDefault(); togglePause(); return; }
    if (e.code === 'Escape') { unpossess(); return; }
    keys[e.key.toLowerCase()] = true;
  });
  window.addEventListener('keyup', e => { if (e.key === 'Shift') shiftDown = false; keys[e.key.toLowerCase()] = false; });
  window.addEventListener('blur', () => { shiftDown = false; });
}

// The mouse on the map: the pointer, the camera dragged with a button, the wheel to zoom
function bindMouse() {
  canvas.addEventListener('mousemove', e => {
    const coords = getCanvasScreenCoords(e.clientX, e.clientY);
    if (cameraDragging && !isCameraLocked()) {
      const dragDistance = Math.hypot(e.clientX - cameraDragStartPoint.x, e.clientY - cameraDragStartPoint.y);
      if (cameraDragButton !== 0 || dragDistance > 8) cameraDragMoved = true;
      if (cameraDragMoved) {
        const { renderWidth, renderHeight } = coords;
        camera.x -= (e.clientX - cameraDragPoint.x) * canvas.width / renderWidth / getViewScale();
        camera.y -= (e.clientY - cameraDragPoint.y) * canvas.height / renderHeight / getViewScale();
        camera.moves++;
        cameraDragPoint = { x: e.clientX, y: e.clientY };
        clampCamera();
      }
    }
    updateInputPos(e.clientX, e.clientY, coords);
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (isCameraLocked()) return;
    const { screenX, screenY } = getCanvasScreenCoords(e.clientX, e.clientY);
    const worldBeforeZoom = {
      x: camera.x + (screenX - canvas.width / 2) / getViewScale(),
      y: camera.y + (screenY - canvas.height / 2) / getViewScale()
    };

    setZoom(camera.zoom * (e.deltaY < 0 ? 1.1 : 0.9));
    camera.x = worldBeforeZoom.x - (screenX - canvas.width / 2) / getViewScale();
    camera.y = worldBeforeZoom.y - (screenY - canvas.height / 2) / getViewScale();
    clampCamera();
    updateInputPos(e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener('mousedown', e => {
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      cameraDragging = true;
      cameraDragButton = e.button;
      cameraDragPoint = { x: e.clientX, y: e.clientY };
      cameraDragStartPoint = { x: e.clientX, y: e.clientY };
      cameraDragMoved = false;
      e.preventDefault();
    }
  });
  window.addEventListener('mouseup', e => {
    if (e.button === cameraDragButton) {
      cameraDragging = false;
      cameraDragButton = -1;
    }
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

// Touch on the map: one finger drags the camera (or taps), two pinch to zoom
function bindTouch() {
  canvas.addEventListener('touchstart', e => {
    if (e.touches.length === 1) {
      // (#326: a possessed unit is ordered by taps like any other: no early return here, which left isTap false after a pinch)
      const touch = e.touches[0];
      isTouchDragging = true;
      isTap = true;
      touchDragPoint = { x: touch.clientX, y: touch.clientY };
      touchStartPos = { x: touch.clientX, y: touch.clientY };
      updateInputPos(touch.clientX, touch.clientY);
    } else if (e.touches.length === 2) {
      isTouchDragging = false;
      isTap = false;
      touchStartDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchStartZoom = camera.zoom;
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    if (isCameraLocked()) return;

    if (e.touches.length === 1 && isTouchDragging) {
      const touch = e.touches[0];
      const distMoved = Math.hypot(touch.clientX - touchStartPos.x, touch.clientY - touchStartPos.y);
      if (distMoved > 8) isTap = false;
      const coords = getCanvasScreenCoords(touch.clientX, touch.clientY);
      const { renderWidth, renderHeight } = coords;
      camera.x -= (touch.clientX - touchDragPoint.x) * canvas.width / renderWidth / getViewScale();
      camera.y -= (touch.clientY - touchDragPoint.y) * canvas.height / renderHeight / getViewScale();
      if (distMoved > 8) camera.moves++;
      touchDragPoint = { x: touch.clientX, y: touch.clientY };

      clampCamera();
      updateInputPos(touch.clientX, touch.clientY, coords);
    } else if (e.touches.length === 2) {
      isTap = false;
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );

      if (touchStartDist > 0) {
        const factor = dist / touchStartDist;
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

        const { screenX, screenY } = getCanvasScreenCoords(midX, midY);

        const worldBeforeZoom = {
          x: camera.x + (screenX - canvas.width / 2) / getViewScale(),
          y: camera.y + (screenY - canvas.height / 2) / getViewScale()
        };

        setZoom(touchStartZoom * factor);
        camera.x = worldBeforeZoom.x - (screenX - canvas.width / 2) / getViewScale();
        camera.y = worldBeforeZoom.y - (screenY - canvas.height / 2) / getViewScale();
        clampCamera();
      }
    }
  }, { passive: false });
  canvas.addEventListener('touchend', e => {
    if (e.touches.length === 0) {
      isTouchDragging = false;
    }
  });
}

// The page itself doesn't zoom or scroll on double taps, and touches on the panels stay theirs
function keepPageStill() {
  window.addEventListener('dblclick', function(e) {
    e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchend', function(e) {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  }, { passive: false });
  document.addEventListener("touchstart", function() {}, true);
  window.addEventListener('DOMContentLoaded', () => {
    const uiElements = [...document.querySelectorAll('.hud-layer')];

    uiElements.forEach(el => {
      if (el) {
        el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
        el.addEventListener('touchend', (e) => e.stopPropagation(), { passive: true });
        el.addEventListener('mousedown', (e) => e.stopPropagation());
      }
    });
  });
}

export let cameraDragging = false;

export let cameraDragPoint = { x: 0, y: 0 };

export let cameraDragStartPoint = { x: 0, y: 0 };

export let cameraDragButton = -1;

export let cameraDragMoved = false;
