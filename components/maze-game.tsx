"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { GameMark } from "@/components/game-mark";
import {
  advance,
  type Direction,
  isWall,
  key,
  MAZE_COLUMNS,
  MAZE_LIVES,
  MAZE_ROWS,
  type MazeState,
  newMaze,
  steer,
  togglePause,
  totalPellets,
} from "@/lib/game/maze";

const TICK_MS = 160;
const KEY_DIRECTIONS: Record<string, Direction> = {
  h: "left",
  j: "down",
  k: "up",
  l: "right",
};

export function MazeGame({ onExit }: { onExit: () => void }) {
  const [game, setGame] = useState<MazeState>(newMaze);
  const gameRef = useRef(game);
  const update = useCallback((next: (state: MazeState) => MazeState) => {
    gameRef.current = next(gameRef.current);
    setGame(gameRef.current);
  }, []);
  const reset = useCallback(() => update(() => newMaze()), [update]);
  const status = game.status;
  const finished = status === "over" || status === "won";

  useEffect(() => {
    if (status !== "running") return;
    const timer = window.setInterval(() => update(advance), TICK_MS);
    return () => window.clearInterval(timer);
  }, [status, update]);

  useEffect(() => {
    const consume = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      const current = gameRef.current.status;
      const direction = KEY_DIRECTIONS[event.key.toLowerCase()];
      if (direction) {
        consume(event);
        update((state) => steer(state, direction));
      } else if (event.key === " ") {
        consume(event);
        update(togglePause);
      } else if (
        (event.key === "r" || event.key === "Enter") &&
        (current === "over" || current === "won")
      ) {
        consume(event);
        reset();
      } else if (event.key === "Escape" || event.key === "q") {
        consume(event);
        onExit();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onExit, reset, update]);

  const cells = useMemo(
    () =>
      Array.from({ length: MAZE_COLUMNS * MAZE_ROWS }, (_, index) => {
        const point = { x: index % MAZE_COLUMNS, y: Math.floor(index / MAZE_COLUMNS) };
        return { ...point, id: key(point), wall: isWall(point) };
      }),
    [],
  );
  const chaserCells = new Map(game.chasers.map((chaser, index) => [key(chaser.position), index]));
  const runnerCell = key(game.runner);
  const eaten = totalPellets - game.pellets.size;

  const message =
    status === "ready"
      ? "Choose a direction to begin."
      : status === "caught"
        ? "Caught. Choose a direction to go again."
        : status === "paused"
          ? "Paused."
          : status === "over"
            ? "Game over"
            : status === "won"
              ? "You win"
              : "Collect every dot. Avoid the bugs.";

  return (
    <main className="worm-page maze-page" data-state={status}>
      <header className="selection-toolbar worm-toolbar">
        <button
          className="selection-brand worm-home"
          aria-label="Back to practice"
          onClick={onExit}
        >
          <span className="selection-mark" aria-hidden="true">
            <GameMark />
          </span>
          <span className="worm-wordmark" aria-hidden="true">
            <span className="worm-wordmark-text">hjkl</span>
            <span className="worm-wordmark-arrows">
              <ArrowLeft />
              <ArrowDown />
              <ArrowUp />
              <ArrowRight />
            </span>
          </span>
        </button>
        <button className="text-button worm-exit" aria-label="Exit Maze" onClick={onExit}>
          <kbd>esc</kbd>
          <span>Back</span>
        </button>
      </header>

      <section
        className="worm-shell maze-shell"
        aria-describedby={finished ? "maze-status" : undefined}
      >
        <div
          className="maze-board"
          role="img"
          aria-label={`Maze game board. Dots ${eaten} of ${totalPellets}. Lives ${game.lives}. ${message}`}
          style={{
            gridTemplateColumns: `repeat(${MAZE_COLUMNS}, 1fr)`,
            gridTemplateRows: `repeat(${MAZE_ROWS}, 1fr)`,
          }}
        >
          {cells.map((cell) => {
            const chaser = chaserCells.get(cell.id);
            const classes = ["maze-cell"];
            if (cell.wall) classes.push("maze-wall");
            else if (game.pellets.has(cell.id)) classes.push("maze-dot");
            if (cell.id === runnerCell) classes.push("maze-runner");
            if (chaser !== undefined) classes.push("maze-bug", `maze-bug-${chaser}`);
            return (
              <span
                key={cell.id}
                data-x={cell.x}
                data-y={cell.y}
                className={classes.join(" ")}
              />
            );
          })}
        </div>
        {(status === "ready" || status === "caught") && (
          <p className="maze-hint" aria-hidden="true">
            {status === "caught" ? "Caught" : "Ready"}
          </p>
        )}
        {finished && (
          <div id="maze-status" className="worm-result" role="status">
            <strong>{status === "won" ? "You win" : "Game over"}</strong>
            <span className="maze-result-score">
              {eaten}/{totalPellets} dots
            </span>
            <button className="text-button" onClick={reset}>
              <kbd>r</kbd> {status === "won" ? "Play again" : "Try again"}
            </button>
          </div>
        )}
      </section>

      <div className="command-guide worm-controls maze-controls" aria-label="Game controls">
        <span><kbd>h</kbd> left</span>
        <span><kbd>j</kbd> down</span>
        <span><kbd>k</kbd> up</span>
        <span><kbd>l</kbd> right</span>
        <span><kbd>space</kbd> pause</span>
        <span className="maze-tally">
          <span className="maze-score">
            {eaten}/{totalPellets}
          </span>
          <span className="maze-lives" aria-label={`${game.lives} lives`}>
            {Array.from({ length: MAZE_LIVES }, (_, index) => (
              <i key={index} data-spent={index >= game.lives} />
            ))}
          </span>
        </span>
      </div>
    </main>
  );
}
