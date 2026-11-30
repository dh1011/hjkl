import { expect, test, type Page } from "@playwright/test";
import {
  advance,
  CHASER_STARTS,
  key,
  MAZE_LIVES,
  newMaze,
  RUNNER_START,
  steer,
  togglePause,
  totalPellets,
  type MazeState,
} from "../lib/game/maze";

function run(state: MazeState, ticks: number) {
  let next = state;
  for (let i = 0; i < ticks; i += 1) next = advance(next);
  return next;
}

test.describe("maze rules", () => {
  test("the runner eats dots and stops at walls", () => {
    let state = steer(newMaze(), "left");
    state = run(state, 3);
    expect(state.runner).toEqual({ x: RUNNER_START.x - 3, y: RUNNER_START.y });
    expect(state.pellets.size).toBe(totalPellets - 3);
    state = run(state, 10);
    // Row 11 has a wall at x = 4.
    expect(state.runner).toEqual({ x: 5, y: RUNNER_START.y });
  });

  test("a queued turn is taken at the next opening", () => {
    let state = run(steer(newMaze(), "left"), 1);
    expect(state.runner).toEqual({ x: 9, y: 11 });
    // Row 12 is walled under x = 9 and 8 and opens at x = 7.
    state = run(steer(state, "down"), 2);
    expect(state.runner).toEqual({ x: 7, y: 11 });
    state = run(state, 1);
    expect(state.runner).toEqual({ x: 7, y: 12 });
  });

  test("pause stops time, and the last dot wins", () => {
    let state = togglePause(run(steer(newMaze(), "right"), 1));
    expect(run(state, 5)).toBe(state);
    state = togglePause(state);
    const next = { x: state.runner.x + 1, y: state.runner.y };
    state = { ...state, pellets: new Set([key(next)]) };
    expect(advance(state).status).toBe("won");
  });

  test("bugs catch an idle runner, costing lives until game over", () => {
    let state = steer(newMaze(), "left");
    for (let life = MAZE_LIVES; life > 0; life -= 1) {
      let ticks = 0;
      while (state.status === "running" && ticks < 500) {
        state = advance(state);
        ticks += 1;
      }
      expect(state.lives).toBe(life - 1);
      if (life > 1) {
        expect(state.status).toBe("caught");
        expect(state.runner).toEqual(RUNNER_START);
        expect(state.chasers.map((chaser) => chaser.position)).toEqual(CHASER_STARTS);
        state = steer(state, "left");
      }
    }
    expect(state.status).toBe("over");
    expect(steer(state, "up")).toBe(state);
  });
});

const board = (page: Page) => page.getByRole("img", { name: /Maze game board/ });
const runnerX = (page: Page) =>
  page.locator(".maze-runner").getAttribute("data-x").then(Number);

async function openMaze(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Play Maze" }).click();
  await expect(board(page)).toBeVisible();
}

test("maze plays with hjkl and restarts after game over", async ({ context }) => {
  test.setTimeout(120000);
  const page = await context.newPage();
  await openMaze(page);
  await expect(page.locator(".maze-page")).toHaveAttribute("data-state", "ready");
  await expect(page.locator(".maze-wall").first()).toBeVisible();
  await expect(page.locator(".maze-bug")).toHaveCount(3);
  await expect(page.locator(".maze-dot")).toHaveCount(totalPellets);
  await expect(page.locator(".maze-controls")).toContainText("space pause");

  await page.keyboard.press("h");
  await expect.poll(() => runnerX(page), { intervals: [20], timeout: 3000 }).toBe(5);
  await expect(board(page)).toHaveAttribute("aria-label", /Dots 5 of/);

  await page.keyboard.press("Space");
  await expect(page.locator(".maze-page")).toHaveAttribute("data-state", "paused");
  await page.keyboard.press("Space");
  await expect(page.locator(".maze-page")).toHaveAttribute("data-state", "running");

  for (const lives of [2, 1]) {
    await expect(page.locator(".maze-page")).toHaveAttribute("data-state", "caught", {
      timeout: 20000,
    });
    await expect(board(page)).toHaveAttribute("aria-label", new RegExp(`Lives ${lives}\\.`));
    await page.keyboard.press("l");
  }
  await expect(page.locator("#maze-status")).toContainText("Game over", { timeout: 20000 });
  await expect(page.locator(".maze-shell #maze-status")).toBeVisible();

  await page.keyboard.press("r");
  await expect(page.locator(".maze-page")).toHaveAttribute("data-state", "ready");
  await expect(board(page)).toHaveAttribute("aria-label", /Dots 0 of .*Lives 3\./);
});

test("maze keys stay inside the game", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/");
  const shuffle = page.getByRole("button", { name: "Shuffle skill order" });
  const shuffled = await shuffle.getAttribute("aria-pressed");
  await page.getByRole("button", { name: "Play Maze" }).click();
  await expect(board(page)).toBeVisible();
  // `s` toggles shuffle and `j`/`k` move focus on the picker; none may leak.
  for (const key of ["s", "j", "k", "x", "Enter"]) await page.keyboard.press(key);
  await expect(board(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".selection-page")).toBeVisible();
  await expect(shuffle).toHaveAttribute("aria-pressed", shuffled ?? "false");
  await expect(page.locator(".maze-page")).toHaveCount(0);
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1440, height: 1000 },
  { width: 1920, height: 1080 },
]) {
  test(`maze fits a ${viewport.width}x${viewport.height} window`, async ({ context }) => {
    const page = await context.newPage();
    await page.setViewportSize(viewport);
    await openMaze(page);
    const box = await page.locator(".maze-shell").boundingBox();
    const controls = await page.locator(".maze-controls").boundingBox();
    expect(box && controls).toBeTruthy();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(controls!.y + controls!.height).toBeLessThanOrEqual(viewport.height);
    const cell = await page.locator(".maze-cell").first().boundingBox();
    expect(Math.abs(cell!.width - cell!.height)).toBeLessThan(1.5);
    const scroll = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    }));
    expect(scroll).toEqual({ x: 0, y: 0 });
  });
}
