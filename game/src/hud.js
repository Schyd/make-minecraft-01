// Everything the player reads that is not the world itself: the heartlight meter, the bloom count, the
// hotbar, the line that says how long your bridge has, and the title and end screens.

import { BLOCKS, HOTBAR, shortName } from './blocks.js';

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

function cssColor(color) {
  const c = color.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export class Hud {
  constructor() {
    this.root = document.getElementById('hud');
    this.title = document.getElementById('title');
    this.over = document.getElementById('over');
    this.heartFill = document.getElementById('heartFill');
    this.heartBar = document.getElementById('heartBar');
    this.heartPct = document.getElementById('heartPct');
    this.banked = document.getElementById('banked');
    this.bankedOf = document.getElementById('bankedOf');
    this.shore = document.getElementById('shore');
    this.carried = document.getElementById('carried');
    this.fuseLine = document.getElementById('fuseLine');
    this.fuseLeft = document.getElementById('fuseLeft');
    this.bloomDist = document.getElementById('bloomDist');
    this.toastEl = document.getElementById('toast');
    this.resume = document.getElementById('resume');
    this.hotbar = document.getElementById('hotbar');
    this.slots = [];
    this.toastTimer = 0;
    this.buildHotbar();
  }

  /** The five placeable blocks, in key order. */
  buildHotbar() {
    this.hotbar.innerHTML = '';
    HOTBAR.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const chip = document.createElement('div');
      chip.className = 'chip';
      chip.style.background = cssColor(BLOCKS[id].color);
      const key = document.createElement('div');
      key.className = 'key';
      key.textContent = `${i + 1} · ${shortName(id)}`;
      slot.appendChild(chip);
      slot.appendChild(key);
      slot.title = BLOCKS[id].note;
      this.hotbar.appendChild(slot);
      this.slots.push(slot);
    });
  }

  setSelected(index) {
    this.slots.forEach((slot, i) => slot.classList.toggle('on', i === index));
  }

  showTitle(show) {
    this.title.classList.toggle('hidden', !show);
  }

  showHud(show) {
    this.root.classList.toggle('hidden', !show);
  }

  showOver(show) {
    this.over.classList.toggle('hidden', !show);
  }

  showResume(show) {
    this.resume.classList.toggle('hidden', !show);
  }

  /** A short line above the hotbar: what just happened. */
  toast(text, seconds = 2.2) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), seconds * 1000);
  }

  /** Redraws the numbers; called every frame, so it only touches what changed. */
  update(state) {
    const pct = Math.round(state.heartlight);
    this.heartFill.style.width = `${state.heartlight}%`;
    this.heartPct.textContent = `${pct}%`;
    this.heartBar.classList.toggle('low', state.heartlight < 30);
    this.banked.textContent = String(state.banked);
    this.bankedOf.textContent = `of ${state.goal} bloom banked`;
    this.shore.textContent = String(Math.round(state.rim));
    this.carried.textContent = String(state.carried);
    if (state.fuseLeft >= 0) {
      this.fuseLine.classList.remove('hidden');
      this.fuseLeft.textContent = state.fuseLeft.toFixed(1);
    } else {
      this.fuseLine.classList.add('hidden');
    }
    if (state.bloomDist === null) {
      this.bloomDist.textContent = '—';
    } else {
      this.bloomDist.textContent = `${ARROWS[state.arrow]} ${state.bloomDist.toFixed(0)}m`;
    }
  }

  /** The end screen. `kind` is 'void', 'heart' or 'win'. */
  showEnd(kind, stats) {
    const copy = {
      void: ['the drift keeps you', 'You fell into the void', 'The isle is still coming apart without you. The Heart dims a little further.'],
      heart: ['the heartlight went out', 'The isle went dark', 'You let the Heart starve. Without it the rim takes the rest, and then the sky takes you too.'],
      win: ['the isle holds', 'The isle holds', 'Twelve driftbloom, and the Heart is bright again. The shore stops moving. For now.'],
    }[kind] ?? ['the drift keeps you', 'The drift', 'Nothing holds still out here.'];
    document.getElementById('overKicker').textContent = copy[0];
    document.getElementById('overTitle').textContent = copy[1];
    document.getElementById('overBlurb').textContent = copy[2];
    document.getElementById('endBanked').textContent = String(stats.banked);
    document.getElementById('endMined').textContent = String(stats.mined);
    const secs = Math.floor(stats.time);
    document.getElementById('endTime').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    document.getElementById('endShore').textContent = String(stats.rim);
    this.over.classList.remove('hidden');
  }
}

/** Puts a message in the page for a browser that cannot run the game at all. */
export function showFatal(message) {
  const fatal = document.getElementById('fatal');
  if (fatal === null) return;
  fatal.textContent = `Driftbloom Isle needs WebGL2. ${message}`;
  fatal.classList.remove('hidden');
}
