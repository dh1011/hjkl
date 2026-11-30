export type Point = { x: number; y: number };
export type Direction = "left" | "down" | "up" | "right";
export type MazeStatus = "ready" | "running" | "paused" | "caught" | "over" | "won";

export type Chaser = {
  position: Point;
  direction: Direction;
};

export type MazeState = {
  status: MazeStatus;
  runner: Point;
  direction: Direction | null;
  queued: Direction | null;
  chasers: Chaser[];
  pellets: Set<string>;
  lives: number;
  tick: number;
};

// # wall, . pellet, R runner start, C chaser start, space open floor.
export const MAZE_LAYOUT = [
  "#####################",
  "#.........#.........#",
  "#.###.###.#.###.###.#",
  "#...................#",
  "#.###.#.#####.#.###.#",
  "#.....#...#...#.....#",
  "#####.###.#.###.#####",
  "#........CCC........#",
  "#####.#.#####.#.#####",
  "#.....#...#...#.....#",
  "#.###.###.#.###.###.#",
  "#...#.....R.....#...#",
  "###.#.#.#####.#.#.###",
  "#.....#...#...#.....#",
  "#####################",
] as const;

export const MAZE_COLUMNS = MAZE_LAYOUT[0].length;
export const MAZE_ROWS = MAZE_LAYOUT.length;
export const MAZE_LIVES = 3;
/** Ticks each chaser waits before leaving its start, in order. */
export const CHASER_RELEASE = [6, 18, 30];

export const MOVES: Record<Direction, Point> = {
  left: { x: -1, y: 0 },
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
};
const OPPOSITE: Record<Direction, Direction> = {
  left: "right",
  right: "left",
  up: "down",
  down: "up",
};
const DIRECTIONS: Direction[] = ["up", "left", "down", "right"];

export const key = (point: Point) => `${point.x},${point.y}`;
export const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

function find(char: string): Point[] {
  const found: Point[] = [];
  MAZE_LAYOUT.forEach((row, y) => {
    [...row].forEach((cell, x) => {
      if (cell === char) found.push({ x, y });
    });
  });
  return found;
}

export const RUNNER_START = find("R")[0];
export const CHASER_STARTS = find("C");
const PELLETS = find(".").map(key);

export function isWall(point: Point) {
  return (MAZE_LAYOUT[point.y]?.[point.x] ?? "#") === "#";
}

function stepFrom(point: Point, direction: Direction): Point {
  const delta = MOVES[direction];
  return { x: point.x + delta.x, y: point.y + delta.y };
}

function canMove(point: Point, direction: Direction) {
  return !isWall(stepFrom(point, direction));
}

function startingActors() {
  return {
    runner: RUNNER_START,
    direction: null,
    queued: null,
    chasers: CHASER_STARTS.map((position) => ({ position, direction: "up" as Direction })),
    tick: 0,
  };
}

export function newMaze(): MazeState {
  return {
    ...startingActors(),
    status: "ready",
    pellets: new Set(PELLETS),
    lives: MAZE_LIVES,
  };
}

export const totalPellets = PELLETS.length;

/** Queue a direction; it is taken at the next open turn. */
export function steer(state: MazeState, direction: Direction): MazeState {
  if (state.status === "over" || state.status === "won") return state;
  return {
    ...state,
    queued: direction,
    status: "running",
  };
}

export function togglePause(state: MazeState): MazeState {
  if (state.status === "running") return { ...state, status: "paused" };
  if (state.status === "paused") return { ...state, status: "running" };
  return state;
}

function distance(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function chaserTarget(index: number, state: MazeState, runner: Point): Point {
  if (index === 1 && state.direction) {
    const ahead = MOVES[state.direction];
    return { x: runner.x + ahead.x * 4, y: runner.y + ahead.y * 4 };
  }
  if (index === 2 && distance(state.chasers[2].position, runner) < 36)
    return { x: 1, y: MAZE_ROWS - 2 };
  return runner;
}

function moveChaser(chaser: Chaser, target: Point): Chaser {
  const options = DIRECTIONS.filter(
    (direction) => direction !== OPPOSITE[chaser.direction] && canMove(chaser.position, direction),
  );
  const choices = options.length > 0 ? options : [OPPOSITE[chaser.direction]];
  let best = choices[0];
  let bestDistance = Infinity;
  for (const direction of choices) {
    const value = distance(stepFrom(chaser.position, direction), target);
    if (value < bestDistance) {
      best = direction;
      bestDistance = value;
    }
  }
  return { position: stepFrom(chaser.position, best), direction: best };
}

function caught(runner: Point, chasers: Chaser[]) {
  return chasers.some((chaser) => samePoint(chaser.position, runner));
}

function loseLife(state: MazeState): MazeState {
  const lives = state.lives - 1;
  if (lives <= 0) return { ...state, lives: 0, status: "over" };
  return { ...state, ...startingActors(), lives, status: "caught" };
}

/** Advance the maze by one tick: the runner moves, then the chasers. */
export function advance(state: MazeState): MazeState {
  if (state.status !== "running") return state;
  const tick = state.tick + 1;

  let direction = state.direction;
  if (state.queued && canMove(state.runner, state.queued)) direction = state.queued;
  const runner =
    direction && canMove(state.runner, direction)
      ? stepFrom(state.runner, direction)
      : state.runner;

  let pellets = state.pellets;
  if (pellets.has(key(runner))) {
    pellets = new Set(pellets);
    pellets.delete(key(runner));
  }
  const moved: MazeState = { ...state, runner, direction, pellets, tick };
  if (pellets.size === 0) return { ...moved, status: "won" };
  if (caught(runner, state.chasers)) return loseLife(moved);

  // Chasers move three ticks in four, so a steady runner can pull away.
  const chasersMove = tick % 4 !== 0;
  const chasers = state.chasers.map((chaser, index) =>
    chasersMove && tick > CHASER_RELEASE[index]
      ? moveChaser(chaser, chaserTarget(index, moved, runner))
      : chaser,
  );
  const next = { ...moved, chasers };
  return caught(runner, chasers) ? loseLife(next) : next;
}
