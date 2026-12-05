// Pure game rules and facade projection. No DOM, so node --test can import it.

export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

export function createGame(cols, rows, rnd = Math.random) {
  const x = Math.floor(cols / 2), y = rows - 5;
  const game = {
    cols, rows, rnd,
    snake: [{ x, y }, { x, y: y + 1 }, { x, y: y + 2 }],
    dir: 'up', queue: [], food: null, score: 0, status: 'ready',
  };
  placeFood(game);
  return game;
}

// Queue at most two turns per tick; a turn may not reverse the last planned direction.
export function turn(game, dir) {
  const last = game.queue.at(-1) ?? game.dir;
  if (!DIRS[dir] || dir === last || dir === OPPOSITE[last] || game.queue.length >= 2) return false;
  game.queue.push(dir);
  return true;
}

export function step(game) {
  if (game.status !== 'running') return game;
  if (game.queue.length) game.dir = game.queue.shift();
  const [dx, dy] = DIRS[game.dir];
  const head = { x: game.snake[0].x + dx, y: game.snake[0].y + dy };
  const eats = game.food && head.x === game.food.x && head.y === game.food.y;
  if (head.x < 0 || head.y < 0 || head.x >= game.cols || head.y >= game.rows) {
    game.status = 'over';
    return game;
  }
  // The tail moves away this tick unless we grow, so the head may enter it.
  const body = eats ? game.snake : game.snake.slice(0, -1);
  if (body.some((c) => c.x === head.x && c.y === head.y)) {
    game.status = 'over';
    return game;
  }
  game.snake = [head, ...body];
  if (eats) {
    game.score += 1;
    if (game.snake.length === game.cols * game.rows) {
      game.food = null;
      game.status = 'won';
    } else placeFood(game);
  }
  return game;
}

export function placeFood(game) {
  const taken = new Set(game.snake.map((c) => c.y * game.cols + c.x));
  const free = [];
  for (let i = 0; i < game.cols * game.rows; i++) if (!taken.has(i)) free.push(i);
  const i = free[Math.floor(game.rnd() * free.length)];
  game.food = i === undefined ? null : { x: i % game.cols, y: Math.floor(i / game.cols) };
  return game.food;
}

// Projective map from the unit square to quad [TL, TR, BR, BL] (Heckbert's square-to-quad).
export function projector([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [(a * u + b * v + x0) / w, (d * u + e * v + y0) / w];
  };
}
