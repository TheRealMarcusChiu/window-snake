import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, turn, step, placeFood, projector } from '../engine.js';

const run = (g) => ((g.status = 'running'), g);
const at = (g, cells, dir, food = null) => Object.assign(g, { snake: cells.map(([x, y]) => ({ x, y })), dir, queue: [], food });

test('moves one cell per step in the current direction', () => {
  const g = run(createGame(12, 16, () => 0));
  const { x, y } = g.snake[0];
  step(g);
  assert.deepEqual(g.snake[0], { x, y: y - 1 });
  assert.equal(g.snake.length, 3);
});

test('rejects direct and queued reversals, caps queue at two', () => {
  const g = run(createGame(12, 16));
  assert.equal(turn(g, 'down'), false);
  assert.equal(turn(g, 'up'), false);
  assert.equal(turn(g, 'left'), true);
  assert.equal(turn(g, 'right'), false); // reverse of queued left
  assert.equal(turn(g, 'down'), true);
  assert.equal(turn(g, 'right'), false); // queue full
  step(g); step(g);
  assert.equal(g.status, 'running');
  assert.equal(g.dir, 'down');
});

test('dies on walls', () => {
  const g = run(at(createGame(4, 4), [[0, 0], [1, 0]], 'left'));
  step(g);
  assert.equal(g.status, 'over');
});

test('dies on its own body', () => {
  const g = run(at(createGame(6, 6), [[2, 2], [3, 2], [3, 3], [2, 3], [1, 3]], 'down'));
  step(g);
  assert.equal(g.status, 'over');
});

test('may move into the cell the tail is vacating', () => {
  const g = run(at(createGame(6, 6), [[2, 2], [3, 2], [3, 3], [2, 3]], 'down'));
  step(g);
  assert.equal(g.status, 'running');
  assert.deepEqual(g.snake[0], { x: 2, y: 3 });
});

test('but not when eating keeps the tail in place', () => {
  const g = run(at(createGame(6, 6), [[2, 2], [3, 2], [3, 3], [2, 3]], 'down', { x: 2, y: 3 }));
  step(g);
  assert.equal(g.status, 'over');
});

test('eating grows, scores and food never lands on the snake', () => {
  for (let seed = 0; seed < 50; seed++) {
    const g = run(at(createGame(5, 5, () => (seed % 10) / 10), [[1, 1], [1, 2], [1, 3]], 'up', { x: 1, y: 0 }));
    step(g);
    assert.equal(g.score, 1);
    assert.equal(g.snake.length, 4);
    assert.ok(g.food && !g.snake.some((c) => c.x === g.food.x && c.y === g.food.y));
  }
});

test('filling the board wins', () => {
  const g = run(at(createGame(2, 2), [[0, 1], [1, 1], [1, 0]], 'up', { x: 0, y: 0 }));
  step(g);
  assert.equal(g.status, 'won');
  assert.equal(g.food, null);
  assert.equal(placeFood(g), null);
});

test('projector maps unit corners onto the quad', () => {
  const quad = [[1052, 551], [1193, 477], [1425, 860], [1137, 905]];
  const p = projector(quad);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
    p(u, v).forEach((n, k) => assert.ok(Math.abs(n - quad[i][k]) < 1e-9));
  });
  const [x, y] = p(0.5, 0.5); // perspective centre sits inside the quad
  assert.ok(x > 1137 && x < 1425 && y > 477 && y < 905);
});
