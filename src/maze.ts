// Fathom — Maze wrapper (typed layer over the JS generator).
import {
  generateMaze,
  COLS,
  ROWS,
  WRAP_ROW,
  DEN_ROW0,
  DEN_ROW1,
  DEN_COL0,
  DEN_COL1,
} from "./mazegen.js";
import {
  tileCenterX,
  tileCenterY,
  colAtX,
  rowAtY,
  DIR_VEC,
  Dir,
} from "./constants.js";

const MAZE_SEED = 79;

export class Maze {
  cols = COLS;
  rows = ROWS;
  wrapRow = WRAP_ROW;
  grid: Uint8Array;
  startC: number;
  startR: number;
  gateTiles: [number, number][];
  private gateSet: Set<number>;
  private denFn: (c: number, r: number) => boolean;
  plankton: Uint8Array; // 1 = alive
  planktonTotal = 0;

  constructor() {
    const m = generateMaze(MAZE_SEED);
    this.grid = m.grid;
    this.startC = m.startC;
    this.startR = m.startR;
    this.gateTiles = m.gateTiles;
    this.denFn = m.denInterior;
    this.gateSet = new Set(m.gateTiles.map(([c, r]) => r * COLS + c));
    // plankton on every open tile not in den, not gate, not wrap edge.
    this.plankton = new Uint8Array(ROWS * COLS);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!this.isOpen(c, r)) continue;
        if (this.isDen(c, r) || this.isGate(c, r)) continue;
        if (r === WRAP_ROW && (c === 0 || c === COLS - 1)) continue;
        this.plankton[r * COLS + c] = 1;
        this.planktonTotal++;
      }
    }
  }

  idx(c: number, r: number) {
    return r * COLS + c;
  }
  inBounds(c: number, r: number) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS;
  }
  isWall(c: number, r: number) {
    if (!this.inBounds(c, r)) return true;
    return this.grid[r * COLS + c] === 1;
  }
  isOpen(c: number, r: number) {
    return this.inBounds(c, r) && this.grid[r * COLS + c] === 0;
  }
  isGate(c: number, r: number) {
    return this.gateSet.has(r * COLS + c);
  }
  isDen(c: number, r: number) {
    return this.denFn(c, r);
  }
  foragerPassable(c: number, r: number) {
    return this.isOpen(c, r) && !this.isDen(c, r) && !this.isGate(c, r);
  }
  predatorPassable(c: number, r: number) {
    return this.isOpen(c, r);
  }

  // Wall autotile connection mask (N=1,E=2,S=4,W=8).
  autotile(c: number, r: number): number {
    let m = 0;
    if (this.isWall(c, r - 1)) m |= 1;
    if (this.isWall(c + 1, r)) m |= 2;
    if (this.isWall(c, r + 1)) m |= 4;
    if (this.isWall(c - 1, r)) m |= 8;
    return m;
  }

  // Next tile in a direction, wrapping the tunnel row.
  nextTile(c: number, r: number, dir: Dir): [number, number] {
    if (dir === "none") return [c, r];
    const v = DIR_VEC[dir];
    let nc = c + v.x;
    let nr = r + v.y;
    if (nr === WRAP_ROW && nc < 0) nc = COLS - 1;
    if (nr === WRAP_ROW && nc >= COLS) nc = 0;
    return [nc, nr];
  }

  passableDir(c: number, r: number, dir: Dir, fn: typeof this.foragerPassable) {
    const [nc, nr] = this.nextTile(c, r, dir);
    return fn.call(this, nc, nr);
  }

  denCenter() {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let r = DEN_ROW0; r <= DEN_ROW1; r++) {
      for (let c = DEN_COL0; c <= DEN_COL1; c++) {
        if (this.isOpen(c, r)) {
          sx += tileCenterX(c);
          sy += tileCenterY(r);
          n++;
        }
      }
    }
    return { x: sx / n, y: sy / n };
  }

  nearestGate(c: number, r: number): [number, number] {
    let best = this.gateTiles[0];
    let bd = Infinity;
    for (const [gc, gr] of this.gateTiles) {
      const d = Math.abs(gc - c) + Math.abs(gr - r);
      if (d < bd) {
        bd = d;
        best = [gc, gr];
      }
    }
    return best;
  }

  planktonLeft() {
    let n = 0;
    for (let i = 0; i < this.plankton.length; i++) n += this.plankton[i];
    return n;
  }
}

export { COLS, ROWS, tileCenterX, tileCenterY, colAtX, rowAtY, WRAP_ROW };
