// Keyboard + mouse + pointer lock. Look deltas accumulate and are consumed once per frame. Clicks are
// counted so a click made between frames is never lost, and holding a button repeats through the game's
// own cooldown.

export function createInput(canvas) {
  const keys = new Set();
  let locked = false;
  let escaped = false;
  let lookX = 0;
  let lookY = 0;
  let leftDown = false;
  let rightDown = false;
  let digEdges = 0;
  let placeEdges = 0;
  let restartEdge = false;
  let slotEdge = -1;
  let jumpPulse = false;

  function syncLock() {
    locked = document.pointerLockElement === canvas;
    if (locked) escaped = false;
  }

  document.addEventListener('pointerlockchange', syncLock);
  document.addEventListener('pointerlockerror', () => {
    locked = false;
  });

  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) {
      leftDown = true;
      digEdges += 1;
    } else if (event.button === 2) {
      rightDown = true;
      placeEdges += 1;
    }
    escaped = false;
    if (!locked && canvas.requestPointerLock) {
      try {
        canvas.requestPointerLock();
      } catch {
        // Pointer lock can be refused (iframes, headless); the game still plays with free mouse look.
      }
    }
  });

  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) leftDown = false;
    if (event.button === 2) rightDown = false;
  });

  window.addEventListener('mousemove', (event) => {
    if (escaped) return;
    lookX += event.movementX || 0;
    lookY += event.movementY || 0;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Tab') event.preventDefault();
    keys.add(event.code);
    if (event.code === 'KeyR') restartEdge = true;
    if (event.code === 'Space') jumpPulse = true;
    if (event.code.startsWith('Digit')) {
      const n = Number(event.code.slice(5));
      if (n >= 1 && n <= 5) slotEdge = n - 1;
    }
    if (event.code === 'Escape') {
      escaped = true;
      leftDown = false;
      rightDown = false;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    leftDown = false;
    rightDown = false;
  });

  return {
    key(code) {
      return keys.has(code) ? 1 : 0;
    },
    jumpHeld() {
      return keys.has('Space');
    },
    consumeLook() {
      const out = { x: lookX, y: lookY };
      lookX = 0;
      lookY = 0;
      return out;
    },
    consumeDig() {
      if (digEdges <= 0) return 0;
      const n = digEdges;
      digEdges = 0;
      return n;
    },
    consumePlace() {
      if (placeEdges <= 0) return 0;
      const n = placeEdges;
      placeEdges = 0;
      return n;
    },
    consumeRestart() {
      const value = restartEdge;
      restartEdge = false;
      return value;
    },
    consumeSlot() {
      const value = slotEdge;
      slotEdge = -1;
      return value;
    },
    get leftDown() {
      return leftDown;
    },
    get rightDown() {
      return rightDown;
    },
    get locked() {
      return locked;
    },
    release() {
      escaped = true;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    },
    clearLook() {
      lookX = 0;
      lookY = 0;
    },
  };
}
