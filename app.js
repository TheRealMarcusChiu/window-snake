import { createGame, turn, step, projector } from './engine.js';

// Window grid traced on the photo: 24 window columns x 32 floors on the tower's lit face.
// Each game cell is 2x2 real windows.
const QUAD = [[1052, 551], [1193, 477], [1425, 860], [1137, 905]];
const PANES_X = 24, PANES_Y = 32, COLS = 12, ROWS = 16;
const PHOTO_W = 1800, PHOTO_H = 1200;
const BOX = { x: 1052, y: 477, w: 373, h: 428 };
const map = projector(QUAD);

const THEMES = {
  night: { off: 'rgba(16,25,35,0.62)', lit: '#f6d291', head: '#fff3d6', food: '#ecede8', glow: 'rgba(246,210,145,0.9)', edge: 'rgba(246,210,145,0.4)' },
  day: { off: 'rgba(16,25,35,0.34)', lit: '#f6d291', head: '#fff3d6', food: '#ecede8', foodLine: '#101923', glow: 'rgba(16,25,35,0.55)', edge: 'rgba(16,25,35,0.5)' },
};
const MESSAGES = {
  ready: 'Press an arrow, or swipe the tower',
  running: '',
  paused: 'Paused · Space to resume',
  over: 'Lights out · Space to play again',
  won: 'Every window lit · You win',
};
const PLAY_LABEL = { ready: 'Start', running: 'Pause', paused: 'Resume', over: 'Play again', won: 'Play again' };
const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
};

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked: play on without saving */ } },
};

const $ = (id) => document.getElementById(id);
const stage = $('stage'), photo = $('photo'), board = $('board'), dialog = $('settings');
const ctx = board.getContext('2d');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

let game = createGame(COLS, ROWS);
let best = Math.max(0, parseInt(store.get('ws-best'), 10) || 0);
let view = { s: 1, ox: 0, oy: 0, dpr: 1 };
let lastStep = 0, dirty = true;

function theme() { return document.documentElement.dataset.theme === 'day' ? 'day' : 'night'; }

function setTheme(name) {
  document.documentElement.dataset.theme = name;
  for (const r of dialog.querySelectorAll('input[name=theme]')) r.checked = r.value === name;
  dirty = true;
}

function layout() {
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const wide = vw >= 760 || vw > vh; // keep in step with the portrait-phone media query in style.css
  const top = wide ? vh * 0.05 : $('masthead').getBoundingClientRect().bottom + 8;
  const bottom = wide ? vh * 0.95 : document.querySelector('.controls').getBoundingClientRect().top - 8;
  const left = wide ? vw * 0.4 : 8, right = vw - (wide ? vw * 0.04 : 8);
  const cover = Math.max(vw / PHOTO_W, vh / PHOTO_H);
  // shortcut: capped at 1.6x so the 1800px photo stays sharp enough; a larger source would allow more.
  const s = Math.max(cover, Math.min((right - left) / BOX.w, (bottom - top) / BOX.h, 1.6));
  const clamp = (v, lo) => Math.min(0, Math.max(lo, v));
  const ox = clamp((left + right) / 2 - (BOX.x + BOX.w / 2) * s, vw - PHOTO_W * s);
  const oy = clamp((top + bottom) / 2 - (BOX.y + BOX.h / 2) * s, vh - PHOTO_H * s);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  view = { s, ox, oy, dpr };
  photo.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
  board.width = Math.round(vw * dpr);
  board.height = Math.round(vh * dpr);
  board.style.width = `${vw}px`;
  board.style.height = `${vh}px`;
  dirty = true;
}

function pane(px, py) {
  const ix = 0.16, iy = 0.14; // mullion gap, in pane units
  const u0 = (px + ix) / PANES_X, u1 = (px + 1 - ix) / PANES_X;
  const v0 = (py + iy) / PANES_Y, v1 = (py + 1 - iy) / PANES_Y;
  const pts = [map(u0, v0), map(u1, v0), map(u1, v1), map(u0, v1)];
  ctx.moveTo(...pts[0]);
  for (let i = 1; i < 4; i++) ctx.lineTo(...pts[i]);
  ctx.closePath();
}

function fillCells(cells, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const { x, y } of cells) {
    for (let k = 0; k < 4; k++) pane(x * 2 + (k & 1), y * 2 + (k >> 1));
  }
  ctx.fill();
}

function draw(now) {
  const t = THEMES[theme()], { s, ox, oy, dpr } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, board.width, board.height);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);

  const all = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) all.push({ x, y });
  const lit = new Set(game.snake.map((c) => c.y * COLS + c.x));
  if (game.food) lit.add(game.food.y * COLS + game.food.x);
  fillCells(all.filter((c) => !lit.has(c.y * COLS + c.x)), t.off);
  // Hairline on the playfield edge: the bottom wall is not a real edge of the tower.
  ctx.beginPath();
  QUAD.forEach((p) => ctx.lineTo(...p));
  ctx.closePath();
  ctx.strokeStyle = t.edge;
  ctx.lineWidth = 1 / s;
  ctx.stroke();

  ctx.shadowColor = t.glow;
  ctx.shadowBlur = 9 * dpr * s;
  fillCells(game.snake.slice(1), t.lit);
  fillCells(game.snake.slice(0, 1), t.head);
  if (game.food) {
    ctx.globalAlpha = reduceMotion.matches ? 1 : 0.7 + 0.3 * Math.sin(now / 260);
    fillCells([game.food], t.food);
    ctx.globalAlpha = 1;
    if (t.foodLine) {
      // Daylight reflections wash out the pale food; a dark outline keeps it findable.
      ctx.shadowBlur = 0;
      ctx.strokeStyle = t.foodLine;
      ctx.lineWidth = 1.5 / s;
      ctx.stroke();
    }
  }
  ctx.shadowBlur = 0;
}

function sync() {
  const { status, score, snake } = game;
  if (score > best) {
    best = score;
    store.set('ws-best', String(best));
  }
  $('score').textContent = score;
  $('best').textContent = best;
  $('status').textContent = MESSAGES[status];
  $('play').textContent = PLAY_LABEL[status];
  board.dataset.status = status;
  board.dataset.head = `${snake[0].x},${snake[0].y}`;
  board.dataset.length = snake.length;
  dirty = true;
}

function restart() {
  game = createGame(COLS, ROWS);
  game.status = 'running';
  lastStep = performance.now();
  sync();
}

function pause() {
  if (game.status === 'running') {
    game.status = 'paused';
    sync();
  }
}

function toggle() {
  if (game.status === 'running') return pause();
  if (game.status === 'over' || game.status === 'won') return restart();
  game.status = 'running';
  lastStep = performance.now();
  sync();
}

function steer(dir) {
  if (game.status === 'over' || game.status === 'won') return;
  turn(game, dir);
  if (game.status !== 'running') toggle();
}

function frame(now) {
  if (game.status === 'running' && now - lastStep >= Math.max(85, 170 - game.score * 4)) {
    lastStep = now;
    step(game);
    sync();
  }
  if (dirty || (game.food && !reduceMotion.matches)) {
    draw(now);
    dirty = false;
  }
  requestAnimationFrame(frame);
}

addEventListener('keydown', (e) => {
  if (dialog.open || e.metaKey || e.ctrlKey || e.altKey) return;
  const onButton = e.target.closest?.('button');
  if (KEYS[e.key]) {
    e.preventDefault();
    steer(KEYS[e.key]);
  } else if (e.key === ' ' && !onButton) {
    e.preventDefault();
    toggle();
  } else if (e.key === 'r' || e.key === 'R') restart();
});

let swipe = null;
stage.addEventListener('pointerdown', (e) => {
  swipe = { x: e.clientX, y: e.clientY };
  stage.setPointerCapture(e.pointerId); // a swipe may end over the controls
});
stage.addEventListener('pointerup', (e) => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  swipe = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) {
    if (game.status !== 'running') toggle();
  } else if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? 'right' : 'left');
  else steer(dy > 0 ? 'down' : 'up');
});
stage.addEventListener('pointercancel', () => { swipe = null; });

for (const b of document.querySelectorAll('[data-dir]')) b.addEventListener('click', () => steer(b.dataset.dir));
$('play').addEventListener('click', toggle);
// Hand focus to Play so the next Space pauses/resumes (once, natively) instead of re-pressing Restart or Settings.
$('restart').addEventListener('click', () => {
  restart();
  $('play').focus();
});
$('open-settings').addEventListener('click', () => {
  pause();
  $('play').focus(); // the dialog restores focus here on close
  dialog.showModal();
});
dialog.addEventListener('change', (e) => {
  if (e.target.name !== 'theme') return;
  setTheme(e.target.value);
  store.set('ws-theme', e.target.value);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('resize', layout);

setTheme(theme());
layout();
sync();
requestAnimationFrame(frame);
