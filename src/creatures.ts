// Fathom — creatures (forager, predators, bonus drifter) and grid-locked motion.
import {
  TILE,
  COLS,
  ROWS,
  tileCenterX,
  tileCenterY,
  colAtX,
  rowAtY,
  DIR_VEC,
  Dir,
  opposite,
} from "./constants.js";
import { Maze } from "./maze.js";

export type PredatorKind = "lure" | "listener" | "flare";

export class Creature {
  x: number;
  y: number;
  dir: Dir = "none";
  speed = 0;
  animT = 0;
  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }
  tileC() {
    return colAtX(this.x);
  }
  tileR() {
    return rowAtY(this.y);
  }
}

export class Forager extends Creature {
  desiredDir: Dir = "none";
  G = 0; // brightness 0..1
  face: Dir = "up";
  spawnX: number;
  spawnY: number;
  constructor(x: number, y: number) {
    super(x, y);
    this.spawnX = x;
    this.spawnY = y;
  }
}

export class Predator extends Creature {
  kind: PredatorKind;
  state: "waiting" | "active" = "waiting";
  releaseAt = 0;
  huntActive = false;
  fixC = 0;
  fixR = 0;
  fixExpire = 0;
  distField: Int32Array | null = null;
  lastFixC = -1;
  lastFixR = -1;
  speedCurrent = 0;
  blind = false;
  // flare state
  flareTimer = 0; // counts down to next flare
  flarePhase: "idle" | "charge" | "bloom" | "fade" = "idle";
  flarePhaseT = 0;
  // listener pulse state
  pulseTimer = 0;
  spawnX: number;
  spawnY: number;
  constructor(x: number, y: number, kind: PredatorKind) {
    super(x, y);
    this.kind = kind;
    this.spawnX = x;
    this.spawnY = y;
  }
}

export class Drifter extends Creature {
  life = 0;
  constructor(x: number, y: number) {
    super(x, y);
    this.dir = "up";
    this.speed = 0;
  }
}

// Breadth-first distance field over predator-passable tiles from a target tile.
export function computeDistField(
  maze: Maze,
  tc: number,
  tr: number
): Int32Array {
  const dist = new Int32Array(ROWS * COLS).fill(-1);
  if (!maze.predatorPassable(tc, tr)) return dist;
  const q: number[] = [tr * COLS + tc];
  dist[tr * COLS + tc] = 0;
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const c = cur % COLS;
    const r = (cur / COLS) | 0;
    const d = dist[cur];
    for (const dir of ["up", "down", "left", "right"] as Dir[]) {
      const [nc, nr] = maze.nextTile(c, r, dir);
      const ni = nr * COLS + nc;
      if (maze.predatorPassable(nc, nr) && dist[ni] === -1) {
        dist[ni] = d + 1;
        q.push(ni);
      }
    }
  }
  return dist;
}

type DecideFn = (cr: Creature, c: number, r: number, maze: Maze) => void;

// Advance a creature along the tile grid for dt seconds, deciding direction at
// each tile center via decideFn. Handles tunnel-wrap teleport at the wrap row.
export function advance(
  cr: Creature,
  dt: number,
  maze: Maze,
  decide: DecideFn
) {
  let remaining = cr.speed * dt;
  let guard = 0;
  while (remaining > 1e-6 && guard++ < 8) {
    const c = colAtX(cr.x);
    const r = rowAtY(cr.y);
    const cx = tileCenterX(c);
    const cy = tileCenterY(r);
    const atCenter =
      Math.abs(cr.x - cx) < 0.5 && Math.abs(cr.y - cy) < 0.5;
    if (atCenter) {
      cr.x = cx;
      cr.y = cy;
      if (r === maze.wrapRow) {
        if (cr.dir === "left" && c === 0) cr.x = tileCenterX(COLS - 1);
        else if (cr.dir === "right" && c === COLS - 1) cr.x = tileCenterX(0);
      }
      if (cr.dir === "none") {
        decide(cr, c, r, maze);
        if (cr.dir === "none") return;
      } else {
        decide(cr, c, r, maze);
        if (cr.dir === "none") return;
      }
      continue;
    }
    const v = DIR_VEC[cr.dir];
    const ncx = cx + v.x * TILE;
    const ncy = cy + v.y * TILE;
    let distToNext = v.x !== 0 ? ncx - cr.x : ncy - cr.y;
    if (distToNext <= 0) continue;
    if (remaining < distToNext) {
      cr.x += v.x * remaining;
      cr.y += v.y * remaining;
      return;
    } else {
      cr.x = ncx;
      cr.y = ncy;
      remaining -= distToNext;
    }
  }
}

export function decideForager(cr: Creature, c: number, r: number, maze: Maze) {
  const f = cr as Forager;
  const desired = f.desiredDir;
  if (
    desired !== "none" &&
    maze.passableDir(c, r, desired, maze.foragerPassable)
  ) {
    f.dir = desired;
    return;
  }
  if (
    f.dir !== "none" &&
    maze.passableDir(c, r, f.dir, maze.foragerPassable)
  ) {
    return;
  }
  f.dir = "none";
}

export function decidePredator(
  cr: Creature,
  c: number,
  r: number,
  maze: Maze
) {
  const p = cr as Predator;
  const passable = (d: Dir) => maze.passableDir(c, r, d, maze.predatorPassable);
  const opts = (["up", "down", "left", "right"] as Dir[]).filter(
    (d) => d !== "none" && passable(d)
  );
  if (opts.length === 0) {
    p.dir = "none";
    return;
  }
  let choice: Dir;
  // Listener hunts but can only corner when slow enough.
  const listenerCornerLocked =
    p.kind === "listener" &&
    p.huntActive &&
    p.speedCurrent > 130 &&
    opts.includes(p.dir);
  if (listenerCornerLocked) {
    choice = p.dir; // overshoot: keep going straight
  } else if (p.huntActive && p.distField) {
    let best = Infinity;
    let bestDir: Dir = p.dir;
    for (const d of opts) {
      const [nc, nr] = maze.nextTile(c, r, d);
      const dd = p.distField[nr * COLS + nc];
      if (dd >= 0 && dd < best) {
        best = dd;
        bestDir = d;
      }
    }
    choice = bestDir;
    // avoid reversing unless it is the only option
    if (choice === opposite(p.dir) && opts.length > 1) {
      const nonRev = opts.filter((d) => d !== opposite(p.dir));
      let b2 = Infinity;
      let b2d: Dir = nonRev[0];
      for (const d of nonRev) {
        const [nc, nr] = maze.nextTile(c, r, d);
        const dd = p.distField[nr * COLS + nc];
        if (dd >= 0 && dd < b2) {
          b2 = dd;
          b2d = d;
        }
      }
      if (b2 !== Infinity) choice = b2d;
    }
  } else {
    let pool = opts.filter((d) => d !== opposite(p.dir));
    if (pool.length === 0) pool = opts;
    choice = pool[(Math.random() * pool.length) | 0];
  }
  p.dir = choice;
}

export function decideDrifter(cr: Creature, c: number, r: number, maze: Maze) {
  const passable = (d: Dir) => maze.passableDir(c, r, d, maze.foragerPassable);
  const opts = (["up", "down", "left", "right"] as Dir[]).filter(
    (d) => d !== "none" && passable(d)
  );
  if (opts.length === 0) {
    cr.dir = "none";
    return;
  }
  let pool = opts.filter((d) => d !== opposite(cr.dir));
  if (pool.length === 0) pool = opts;
  cr.dir = pool[(Math.random() * pool.length) | 0];
}
