// DOM overlay: the title card, the live HUD and the two end screens. The game renders the world behind
// it; this module only writes the numbers and toggles screens.

import { BLOCK_COLOR } from './world.js';

function rgb(color) {
  return `rgb(${Math.round(color[0] * 255)}, ${Math.round(color[1] * 255)}, ${Math.round(color[2] * 255)})`;
}

export function initHud(game) {
  const $ = (id) => document.getElementById(id);
  const els = {
    hud: $('hud'),
    title: $('title'),
    end: $('end'),
    endEyebrow: $('end-eyebrow'),
    endTitle: $('end-title'),
    endSub: $('end-sub'),
    stats: $('stats'),
    begin: $('begin'),
    again: $('again'),
    hlPct: $('hl-pct'),
    hlFill: $('hl-fill'),
    blooms: $('blooms'),
    shore: $('shore'),
    nextbloom: $('nextbloom'),
    inhand: $('inhand'),
    carry: $('carry'),
    hotbar: $('hotbar'),
    fray: $('fray'),
    frayTime: $('fray-time'),
    frayCount: $('fray-count'),
    prompt: $('prompt'),
    toast: $('toast'),
    crosshair: $('crosshair'),
  };

  const slots = [];
  for (let i = 0; i < 5; i += 1) {
    const item = game.hotbar[i];
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.innerHTML = `<span class="k">${i + 1}</span><span class="sw"></span><div class="txt"><span class="nm">${item.label}</span><span class="ct">0</span></div>`;
    slot.querySelector('.sw').style.background = rgb(BLOCK_COLOR[item.id]);
    els.hotbar.appendChild(slot);
    slots.push({ root: slot, count: slot.querySelector('.ct') });
  }

  const api = {
    onBegin: null,
    onRestart: null,
    showTitle() {
      els.title.classList.remove('hidden');
      els.end.classList.add('hidden');
      els.hud.classList.add('hidden');
    },
    showPlay() {
      els.title.classList.add('hidden');
      els.end.classList.add('hidden');
      els.hud.classList.remove('hidden');
      els.crosshair.classList.remove('hidden');
    },
    showEnd(kind) {
      els.hud.classList.add('hidden');
      els.title.classList.add('hidden');
      els.end.classList.remove('hidden');
      const copy = {
        void: ['THE WATCH ENDS', 'YOU FELL INTO THE VOID', 'The cloud sea keeps what the rim lets go.'],
        heart: ['THE WATCH ENDS', 'THE HEARTLIGHT WENT OUT', 'Without a bloom, the isle let go of its edge.'],
        win: ['TWELVE BLOOMS BANKED', 'THE ISLE HOLDS', 'Fed twelve times, the shore has ground to keep.'],
      }[kind] ?? ['THE WATCH ENDS', 'THE ISLE GROWS QUIET', 'Nothing left to hold.'];
      els.endEyebrow.textContent = copy[0];
      els.endTitle.textContent = copy[1];
      els.endSub.textContent = copy[2];
      const rows = [
        ['BLOOMS BANKED', `${game.blooms} / 12`, 'pink'],
        ['BLOCKS MINED', String(game.stats.mined), ''],
        ['DRIFT TIME', game.elapsedLabel(), ''],
        ['SHORE LEFT', `${game.shoreDistance().toFixed(1)} m`, 'cyan'],
      ];
      els.stats.innerHTML = rows
        .map(([k, v, cls]) => `<div class="stat"><span class="k">${k}</span><span class="v ${cls}">${v}</span></div>`)
        .join('');
      els.again.querySelector('span').textContent = kind === 'win' ? '✓' : '↻';
    },
    update() {
      const pct = Math.round(game.heartlight);
      els.hlPct.textContent = `${pct}%`;
      els.hlFill.style.width = `${pct}%`;
      els.hlFill.classList.toggle('low', pct < 30);
      els.blooms.textContent = `${game.blooms} / 12`;
      els.shore.textContent = `${game.shoreDistance().toFixed(1)} m`;
      const bloom = game.nearestBloom();
      els.nextbloom.textContent = bloom ? `${bloom.dist.toFixed(1)} m` : 'none left';
      els.inhand.textContent = game.hotbar[game.selected].label;
      els.carry.textContent = `DRIFTBLOOM × ${game.inventory.bloom}`;
      game.hotbar.forEach((item, i) => {
        slots[i].root.classList.toggle('on', i === game.selected);
        slots[i].count.textContent = `× ${item.count}`;
      });

      const fuse = game.fuseInfo();
      if (fuse.count > 0) {
        els.fray.classList.remove('hidden');
        els.frayTime.textContent = `0:${String(Math.ceil(fuse.remaining)).padStart(2, '0')}`;
        els.frayCount.textContent = String(fuse.count);
      } else {
        els.fray.classList.add('hidden');
      }

      if (game.target && game.target.id === 7) {
        els.prompt.classList.remove('hidden');
        els.prompt.textContent =
          game.inventory.bloom > 0
            ? `RMB · PRESS DRIFTBLOOM INTO THE HEART (${game.inventory.bloom})`
            : 'THE HEART WANTS A DRIFTBLOOM';
      } else {
        els.prompt.classList.add('hidden');
      }

      const msg = game.message;
      if (msg && game.time < msg.until) {
        els.toast.classList.remove('hidden');
        els.toast.textContent = msg.text;
      } else {
        els.toast.classList.add('hidden');
      }
    },
    setToast(text) {
      els.toast.classList.remove('hidden');
      els.toast.textContent = text;
    },
  };

  els.begin.addEventListener('click', () => api.onBegin && api.onBegin());
  els.again.addEventListener('click', () => api.onRestart && api.onRestart());
  return api;
}
