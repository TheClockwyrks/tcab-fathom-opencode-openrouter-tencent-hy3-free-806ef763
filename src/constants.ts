// Fathom — shared constants and small helpers.
// All coordinates in logical pixels on the fixed 1280x720 stage.

export const STAGE_W = 1280;
export const STAGE_H = 720;

export const TILE = 32;
export const COLS = 36;
export const ROWS = 18;
export const ORIGIN_X = 64;
export const ORIGIN_Y = 80;

// Maze region spans x:[64,1216], y:[80,656].
export function tileCenterX(c: number): number {
  return ORIGIN_X + c * TILE + TILE / 2;
}
export function tileCenterY(r: number): number {
  return ORIGIN_Y + r * TILE + TILE / 2;
}
export function colAtX(x: number): number {
  return Math.floor((x - ORIGIN_X) / TILE);
}
export function rowAtY(y: number): number {
  return Math.floor((y - ORIGIN_Y) / TILE);
}
export function inMaze(c: number, r: number): boolean {
  return c >= 0 && c < COLS && r >= 0 && r < ROWS;
}

export const PALETTE = {
  fog: "#03060c",
  water: "#0a1422",
  wall: "#16293d",
  rim: "#24506b",
  forager: "#46f0e0",
  plankton: "#b8f5c8",
  sonar: "#5ef2ff",
  lure: "#ffd166",
  listener: "#c46bff",
  flare: "#ff7a59",
  ink: "#0b0a1f",
  text: "#e6edf3",
  textDim: "#8a94a6",
} as const;

// Movement / timing.
export const FORAGER_SPEED = 128; // px/s
export const FIXED_DT = 1 / 120; // simulation step

export const LURE_SPEED = 116;
export const LISTENER_PATROL = 120;
export const LISTENER_HUNT_TOP = 184;
export const LISTENER_ACCEL = 50; // px/s^2
export const LISTENER_TURN_SPEED = 130; // max speed at which it can corner
export const FLARE_SPEED = 116;

export const LURE_LINGER = 2.0;
export const LISTENER_HUNT_TIME = 5.0;
export const FLARE_HUNT_TIME = 4.0;

// Sensing.
export const VISION_MIN = 96;
export const VISION_MAX = 160;
export const BRIGHT_DECAY = 0.9; // half-life seconds
export const BRIGHT_PER_PLANKTON = 0.34;
export const SONAR_COOLDOWN = 3.5;
export const SONAR_RANGE = 9; // tiles, depth 1
export const SONAR_MARK_TIME = 1.5;
export const LISTENER_PULSE_INTERVAL = 3.0;
export const FLARE_INTERVAL = 7.0;
export const FLARE_CHARGE = 0.5;
export const FLARE_BLOOM = 1.0;
export const FLARE_RADIUS = 192;

export const INK_COOLDOWN = 8.0;
export const INK_RADIUS = 80;
export const INK_LIFE = 3.0;

// Flow.
export const START_LIVES = 3;
export const PLANKTON_PTS = 10;
export const DRIFTER_PTS = 200;
export const CLEAR_PTS = 500;
export const DRIFTER_INTERVAL = 25.0;
export const DRIFTER_LIFE = 12.0;
export const DRIFTER_SPEED = 64;

export const DEN_ROW0 = 7;
export const DEN_ROW1 = 9;
export const DEN_COL0 = 15;
export const DEN_COL1 = 20;
export const WRAP_ROW = 12;

export type Dir = "up" | "down" | "left" | "right" | "none";

export const DIR_VEC: Record<Exclude<Dir, "none">, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export function opposite(d: Dir): Dir {
  switch (d) {
    case "up":
      return "down";
    case "down":
      return "up";
    case "left":
      return "right";
    case "right":
      return "left";
    default:
      return "none";
  }
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
