// Fathom — game state machine, sensing, scoring, predator orchestration.
import {
  PALETTE,
  FORAGER_SPEED,
  LURE_SPEED,
  LISTENER_PATROL,
  LISTENER_HUNT_TOP,
  LISTENER_ACCEL,
  FLARE_SPEED,
  LURE_LINGER,
  LISTENER_HUNT_TIME,
  FLARE_HUNT_TIME,
  VISION_MIN,
  VISION_MAX,
  BRIGHT_DECAY,
  BRIGHT_PER_PLANKTON,
  SONAR_COOLDOWN,
  SONAR_MARK_TIME,
  LISTENER_PULSE_INTERVAL,
  FLARE_INTERVAL,
  FLARE_CHARGE,
  FLARE_BLOOM,
  FLARE_RADIUS,
  INK_COOLDOWN,
  INK_RADIUS,
  INK_LIFE,
  START_LIVES,
  PLANKTON_PTS,
  DRIFTER_PTS,
  CLEAR_PTS,
  DRIFTER_INTERVAL,
  DRIFTER_LIFE,
  DRIFTER_SPEED,
  TILE,
  COLS,
  ROWS,
  tileCenterX,
  tileCenterY,
  colAtX,
  rowAtY,
  clamp,
  dist,
  Dir,
  opposite,
} from "./constants.js";
import { Maze } from "./maze.js";
import {
  Forager,
  Predator,
  Drifter,
  PredatorKind,
  advance,
  decideForager,
  decidePredator,
  decideDrifter,
  computeDistField,
} from "./creatures.js";
import { Input } from "./input.js";
import { Audio } from "./audio.js";

export type GameState =
  | "title"
  | "howto"
  | "dive"
  | "playing"
  | "paused"
  | "cleared"
  | "gameover";

interface Effect {
  type: "sonar" | "flare";
  x: number;
  y: number;
  t: number;
  dur: number;
  maxR: number;
  color: string;
}
interface Glow {
  set: Set<number>;
  expire: number;
}
interface Mark {
  id: number; // 0..2 predators, 3 drifter
  expire: number;
}
interface InkCloud {
  x: number;
  y: number;
  expire: number;
}

const CONTACT = 14;
const LISTENER_HUNT = 0;
const FLARE_HUNT = 1;

export class Game {
  maze: Maze;
  forager: Forager;
  predators: Predator[] = [];
  drifter: Drifter | null = null;
  remembered: Uint8Array;
  litTiles = new Set<number>();
  glows: Glow[] = [];
  marks: Mark[] = [];
  inks: InkCloud[] = [];
  effects: Effect[] = [];

  score = 0;
  lives = START_LIVES;
  depth = 1;
  state: GameState = "title";
  modeLabel = "TRENCH";

  now = 0;
  sonarCd = 0;
  inkCd = 0;
  diveTimer = 0;
  clearedTimer = 0;
  pendingDepth = 1;
  drifterTimer = DRIFTER_INTERVAL;
  trenchStart = 0;

  // listener / flare hunt windows keyed by predator index
  huntUntil: number[] = [0, 0, 0];

  menuIndex = 0;
  menuItems: string[] = [];
  pausedItems = ["RESUME", "RESTART", "QUIT TO MENU"];
  overItems = ["PLAY AGAIN", "MENU"];

  input: Input;
  audio: Audio;
  flash = 0; // brief red flash on getting caught

  constructor(input: Input, audio: Audio) {
    this.input = input;
    this.audio = audio;
    this.maze = new Maze();
    this.remembered = new Uint8Array(ROWS * COLS);
    this.forager = new Forager(
      tileCenterX(this.maze.startC),
      tileCenterY(this.maze.startR)
    );
    this.menuItems = ["DIVE", "HOW TO PLAY"];
    this.spawnPredators();
  }

  private spawnPredators() {
    const spots: [number, number, PredatorKind][] = [
      [17, 8, "lure"],
      [18, 8, "listener"],
      [17, 9, "flare"],
    ];
    this.predators = spots.map(([c, r, k]) => {
      const p = new Predator(tileCenterX(c), tileCenterY(r), k);
      p.releaseAt = this.now + [0, 5, 10][spots.indexOf([c, r, k] as any)];
      if (k === "listener") p.pulseTimer = LISTENER_PULSE_INTERVAL;
      if (k === "flare") p.flareTimer = FLARE_INTERVAL;
      return p;
    });
  }

  // ---- depth scaling ----
  depthScale() {
    return Math.min(1.4, 1 + 0.08 * (this.depth - 1));
  }
  sonarRange() {
    return Math.max(5, 9 - (this.depth - 1));
  }

  // ---- lifecycle ----
  startGame() {
    this.score = 0;
    this.lives = START_LIVES;
    this.depth = 1;
    this.beginTrench(true);
  }
  private beginTrench(freshMaze: boolean) {
    if (freshMaze) {
      this.maze = new Maze();
      this.remembered = new Uint8Array(ROWS * COLS);
    }
    this.forager.x = tileCenterX(this.maze.startC);
    this.forager.y = tileCenterY(this.maze.startR);
    this.forager.dir = "none";
    this.forager.desiredDir = "none";
    this.forager.G = 0;
    this.spawnPredators();
    this.drifter = null;
    this.drifterTimer = DRIFTER_INTERVAL;
    this.inks = [];
    this.glows = [];
    this.marks = [];
    this.effects = [];
    this.sonarCd = 0;
    this.inkCd = 0;
    this.trenchStart = this.now;
    this.diveTimer = 3.0;
    this.state = "dive";
  }
  loseLife() {
    this.lives--;
    this.audio.caught();
    this.flash = 0.4;
    if (this.lives <= 0) {
      this.state = "gameover";
      return;
    }
    // re-place forager & predators, keep fog & plankton
    this.forager.x = tileCenterX(this.maze.startC);
    this.forager.y = tileCenterY(this.maze.startR);
    this.forager.dir = "none";
    this.forager.desiredDir = "none";
    this.forager.G = 0;
    this.spawnPredators();
    this.drifter = null;
    this.inks = [];
    this.glows = [];
    this.marks = [];
    this.effects = [];
    this.drifterTimer = DRIFTER_INTERVAL;
    this.trenchStart = this.now;
    this.diveTimer = 3.0;
    this.state = "dive";
  }

  // ---- input (once per frame) ----
  handleInput() {
    const i = this.input;
    if (
      i.justPressed("ArrowUp") ||
      i.justPressed("KeyW") ||
      i.justPressed("ArrowDown") ||
      i.justPressed("KeyS") ||
      i.justPressed("Enter") ||
      i.justPressed("Space") ||
      i.justPressed("Escape") ||
      i.justPressed("KeyP") ||
      i.justPressed("ShiftLeft") ||
      i.justPressed("ShiftRight")
    ) {
      this.audio.unlock();
    }
    const up = i.justPressed("ArrowUp") || i.justPressed("KeyW");
    const down = i.justPressed("ArrowDown") || i.justPressed("KeyS");
    const confirm = i.justPressed("Enter") || i.justPressed("Space");
    const back = i.justPressed("Escape");

    if (this.state === "title") {
      if (up) this.menuIndex = (this.menuIndex - 1 + this.menuItems.length) % this.menuItems.length;
      if (down) this.menuIndex = (this.menuIndex + 1) % this.menuItems.length;
      if (confirm) {
        if (this.menuItems[this.menuIndex] === "DIVE") this.startGame();
        else this.state = "howto";
      }
    } else if (this.state === "howto") {
      if (back || confirm) this.state = "title";
    } else if (this.state === "playing") {
      if (i.justPressed("Space")) this.emitSonar();
      if (i.justPressed("ShiftLeft") || i.justPressed("ShiftRight")) this.dropInk();
      if (back || i.justPressed("KeyP")) {
        this.state = "paused";
        this.menuIndex = 0;
      }
    } else if (this.state === "paused") {
      if (up) this.menuIndex = (this.menuIndex - 1 + this.pausedItems.length) % this.pausedItems.length;
      if (down) this.menuIndex = (this.menuIndex + 1) % this.pausedItems.length;
      if (confirm) {
        const it = this.pausedItems[this.menuIndex];
        if (it === "RESUME") this.state = "playing";
        else if (it === "RESTART") this.startGame();
        else this.state = "title";
      }
      if (back) this.state = "playing";
    } else if (this.state === "gameover") {
      if (up) this.menuIndex = (this.menuIndex - 1 + this.overItems.length) % this.overItems.length;
      if (down) this.menuIndex = (this.menuIndex + 1) % this.overItems.length;
      if (confirm) {
        if (this.overItems[this.menuIndex] === "PLAY AGAIN") this.startGame();
        else this.state = "title";
      }
    }
    // dike stale edges
    i.endFrame();
  }

  // ---- abilities ----
  emitSonar() {
    if (this.sonarCd > 0) return;
    this.sonarCd = SONAR_COOLDOWN;
    this.audio.sonar();
    const fc = this.forager.tileC();
    const fr = this.forager.tileR();
    const E = this.sonarRange();
    const set = new Set<number>();
    // BFS flood through open tiles
    const q: number[] = [fr * COLS + fc];
    const seen = new Set<number>([fr * COLS + fc]);
    let head = 0;
    const distArr = new Int32Array(ROWS * COLS).fill(-1);
    distArr[fr * COLS + fc] = 0;
    while (head < q.length) {
      const cur = q[head++];
      const c = cur % COLS;
      const r = (cur / COLS) | 0;
      const d = distArr[cur];
      if (d >= E) continue;
      for (const dir of ["up", "down", "left", "right"] as Dir[]) {
        const [nc, nr] = this.maze.nextTile(c, r, dir);
        if (!this.maze.isOpen(nc, nr)) continue;
        const ni = nr * COLS + nc;
        if (seen.has(ni)) continue;
        seen.add(ni);
        distArr[ni] = d + 1;
        q.push(ni);
        set.add(ni);
      }
    }
    for (const idx of set) this.remembered[idx] = 1;
    this.glows.push({ set, expire: this.now + 0.6 });
    // mark predators & drifter inside flooded set
    this.predators.forEach((p, id) => {
      if (set.has(this.maze.idx(p.tileC(), p.tileR())))
        this.marks.push({ id, expire: this.now + SONAR_MARK_TIME });
    });
    if (
      this.drifter &&
      set.has(this.maze.idx(this.drifter.tileC(), this.drifter.tileR()))
    )
      this.marks.push({ id: 3, expire: this.now + SONAR_MARK_TIME });
    // heard by listener
    this.huntUntil[LISTENER_HUNT] = this.now + LISTENER_HUNT_TIME;
    this.effects.push({
      type: "sonar",
      x: this.forager.x,
      y: this.forager.y,
      t: 0,
      dur: 0.7,
      maxR: E * TILE,
      color: PALETTE.sonar,
    });
  }

  dropInk() {
    if (this.inkCd > 0) return;
    this.inkCd = INK_COOLDOWN;
    this.audio.ink();
    this.inks.push({
      x: this.forager.x,
      y: this.forager.y,
      expire: this.now + INK_LIFE,
    });
  }

  private isBlinded(p: Predator): boolean {
    for (const ink of this.inks) {
      const inside = dist(p.x, p.y, ink.x, ink.y) < INK_RADIUS;
      const seg =
        !inside && this.segIntersectsCircle(this.forager.x, this.forager.y, p.x, p.y, ink.x, ink.y, INK_RADIUS);
      if (inside || seg) return true;
    }
    return false;
  }

  // ---- geometry helpers ----
  lineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(d / 4));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      if (this.maze.isWall(colAtX(x), rowAtY(y))) return false;
    }
    return true;
  }
  segIntersectsCircle(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    r: number
  ): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return dist(ax, ay, cx, cy) < r;
    let t = ((cx - ax) * dx + (cy - ay) * dy) / len2;
    t = clamp(t, 0, 1);
    const px = ax + dx * t;
    const py = ay + dy * t;
    return dist(px, py, cx, cy) < r;
  }

  // ---- fixed-step simulation ----
  fixedUpdate(dt: number) {
    this.now += dt;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);

    if (this.state === "dive") {
      this.diveTimer -= dt;
      if (this.diveTimer <= 0) this.state = "playing";
      // predators idle in den during countdown
      return;
    }
    if (this.state === "cleared") {
      this.clearedTimer -= dt;
      if (this.clearedTimer <= 0) {
        this.depth = this.pendingDepth;
        this.beginTrench(true);
      }
      return;
    }
    if (this.state !== "playing") return;

    // timers
    this.sonarCd = Math.max(0, this.sonarCd - dt);
    this.inkCd = Math.max(0, this.inkCd - dt);

    // forager brightness decay
    this.forager.G *= Math.pow(0.5, dt / BRIGHT_DECAY);
    if (this.forager.G < 0.001) this.forager.G = 0;

    // forager movement
    this.forager.desiredDir = this.input.desiredDir();
    if (
      this.forager.dir !== "none" &&
      this.forager.desiredDir === opposite(this.forager.dir)
    ) {
      this.forager.dir = this.forager.desiredDir; // instant reverse
    }
    this.forager.speed = FORAGER_SPEED;
    if (this.forager.dir !== "none") this.forager.face = this.forager.dir;
    advance(this.forager, dt, this.maze, decideForager);
    this.forager.animT += dt;

    // eat plankton
    const fc = this.forager.tileC();
    const fr = this.forager.tileR();
    const fidx = this.maze.idx(fc, fr);
    if (this.maze.plankton[fidx]) {
      this.maze.plankton[fidx] = 0;
      this.score += PLANKTON_PTS;
      this.forager.G = clamp(this.forager.G + BRIGHT_PER_PLANKTON, 0, 1);
      this.audio.eat();
      if (this.maze.planktonLeft() === 0) {
        this.score += CLEAR_PTS;
        this.state = "cleared";
        this.clearedTimer = 2.5;
        this.pendingDepth = this.depth + 1;
        this.audio.descend();
        return;
      }
    }

    // predators
    this.updatePredators(dt);

    // drifter
    this.updateDrifter(dt);

    // ink expire
    this.inks = this.inks.filter((k) => k.expire > this.now);

    // glows / marks / effects expire
    this.glows = this.glows.filter((g) => g.expire > this.now);
    this.marks = this.marks.filter((m) => m.expire > this.now);
    for (const e of this.effects) e.t += dt;
    this.effects = this.effects.filter((e) => e.t < e.dur);
  }

  private updatePredators(dt: number) {
    const scale = this.depthScale();
    this.predators.forEach((p, id) => {
      p.animT += dt;
      if (p.state === "waiting") {
        if (this.now >= p.releaseAt) p.state = "active";
        else {
          p.dir = "none";
          p.speed = 0;
          return;
        }
      }
      const pc = p.tileC();
      const pr = p.tileR();
      const inDen = this.maze.isDen(pc, pr);
      p.blind = p.kind !== "listener" && this.isBlinded(p);

      let hunting = false;
      let fixC = p.fixC;
      let fixR = p.fixR;

      if (p.kind === "lure") {
        const R = 128 + 192 * this.forager.G;
        const d = dist(p.x, p.y, this.forager.x, this.forager.y);
        if (!p.blind && d <= R && this.lineOfSight(this.forager.x, this.forager.y, p.x, p.y)) {
          hunting = true;
          fixC = this.forager.tileC();
          fixR = this.forager.tileR();
          p.fixExpire = this.now + LURE_LINGER;
        } else if (this.now < p.fixExpire && !p.blind) {
          hunting = true;
        }
      } else if (p.kind === "listener") {
        if (this.now < this.huntUntil[LISTENER_HUNT]) {
          hunting = true;
          fixC = this.forager.tileC();
          fixR = this.forager.tileR();
        } else if (
          dist(p.x, p.y, this.forager.x, this.forager.y) <= 64
        ) {
          hunting = true;
          fixC = this.forager.tileC();
          fixR = this.forager.tileR();
          p.fixExpire = this.now + 0.6;
        } else if (this.now < p.fixExpire) {
          hunting = true;
        }
        // listener pulse tell
        p.pulseTimer -= dt;
        if (p.pulseTimer <= 0) {
          p.pulseTimer = LISTENER_PULSE_INTERVAL;
          this.listenerPulse(p);
        }
      } else if (p.kind === "flare") {
        // flare lifecycle
        p.flareTimer -= dt;
        if (p.flarePhase === "idle") {
          if (p.flareTimer <= 0) {
            p.flarePhase = "charge";
            p.flarePhaseT = FLARE_CHARGE;
          }
        } else if (p.flarePhase === "charge") {
          p.flarePhaseT -= dt;
          if (p.flarePhaseT <= 0) {
            p.flarePhase = "bloom";
            p.flarePhaseT = FLARE_BLOOM;
            this.audio.flare();
            // acquire if forager in bloom radius at bloom
            if (
              dist(p.x, p.y, this.forager.x, this.forager.y) <= FLARE_RADIUS &&
              this.lineOfSight(p.x, p.y, this.forager.x, this.forager.y)
            ) {
              this.huntUntil[FLARE_HUNT] = this.now + FLARE_HUNT_TIME;
            }
            this.flareBloom(p);
          }
        } else if (p.flarePhase === "bloom") {
          p.flarePhaseT -= dt;
          if (p.flarePhaseT <= 0) {
            p.flarePhase = "fade";
            p.flarePhaseT = 0.5;
          }
        } else if (p.flarePhase === "fade") {
          p.flarePhaseT -= dt;
          if (p.flarePhaseT <= 0) {
            p.flarePhase = "idle";
            p.flareTimer = FLARE_INTERVAL;
          }
        }
        if (this.now < this.huntUntil[FLARE_HUNT] && !p.blind) {
          hunting = true;
          fixC = this.forager.tileC();
          fixR = this.forager.tileR();
        } else if (this.now < p.fixExpire && !p.blind) {
          hunting = true;
        }
      }

      if (inDen) {
        const g = this.maze.nearestGate(pc, pr);
        hunting = true;
        fixC = g[0];
        fixR = g[1];
      }
      p.huntActive = hunting;
      if (hunting) {
        p.fixC = fixC;
        p.fixR = fixR;
        if (fixC !== p.lastFixC || fixR !== p.lastFixR || !p.distField) {
          p.distField = computeDistField(this.maze, fixC, fixR);
          p.lastFixC = fixC;
          p.lastFixR = fixR;
        }
      } else {
        p.distField = null;
      }

      // speed
      if (p.kind === "lure") p.speed = LURE_SPEED * scale;
      else if (p.kind === "flare") p.speed = FLARE_SPEED * scale;
      else {
        if (hunting) {
          p.speedCurrent = Math.min(
            LISTENER_HUNT_TOP * scale,
            p.speedCurrent + LISTENER_ACCEL * dt
          );
        } else {
          p.speedCurrent = Math.max(
            LISTENER_PATROL * scale,
            p.speedCurrent - LISTENER_ACCEL * dt
          );
        }
        p.speed = p.speedCurrent;
      }

      advance(p, dt, this.maze, decidePredator);

      // contact
      if (
        p.state === "active" &&
        dist(p.x, p.y, this.forager.x, this.forager.y) < CONTACT
      ) {
        this.loseLife();
        return;
      }
    });
  }

  private listenerPulse(p: Predator) {
    this.audio.listener();
    const set = new Set<number>();
    const pc = p.tileC();
    const pr = p.tileR();
    const R = 3;
    for (let r = pr - R; r <= pr + R; r++) {
      for (let c = pc - R; c <= pc + R; c++) {
        if (!this.maze.inBounds(c, r)) continue;
        if (dist(p.x, p.y, tileCenterX(c), tileCenterY(r)) > R * TILE) continue;
        if (this.maze.isWall(c, r)) continue;
        if (!this.lineOfSight(p.x, p.y, tileCenterX(c), tileCenterY(r))) continue;
        set.add(this.maze.idx(c, r));
        this.remembered[this.maze.idx(c, r)] = 1;
      }
    }
    this.glows.push({ set, expire: this.now + 0.5 });
    this.effects.push({
      type: "sonar",
      x: p.x,
      y: p.y,
      t: 0,
      dur: 0.7,
      maxR: R * TILE,
      color: PALETTE.listener,
    });
  }

  private flareBloom(p: Predator) {
    const set = new Set<number>();
    const pc = p.tileC();
    const pr = p.tileR();
    const R = Math.ceil(FLARE_RADIUS / TILE);
    for (let r = pr - R; r <= pr + R; r++) {
      for (let c = pc - R; c <= pc + R; c++) {
        if (!this.maze.inBounds(c, r)) continue;
        if (dist(p.x, p.y, tileCenterX(c), tileCenterY(r)) > FLARE_RADIUS) continue;
        if (this.maze.isWall(c, r)) continue;
        if (!this.lineOfSight(p.x, p.y, tileCenterX(c), tileCenterY(r))) continue;
        set.add(this.maze.idx(c, r));
        this.remembered[this.maze.idx(c, r)] = 1;
      }
    }
    this.glows.push({ set, expire: this.now + FLARE_BLOOM + 0.5 });
    this.predators.forEach((q, id) => {
      if (dist(p.x, p.y, q.x, q.y) <= FLARE_RADIUS)
        this.marks.push({ id, expire: this.now + FLARE_BLOOM + 0.5 });
    });
    if (this.drifter && dist(p.x, p.y, this.drifter.x, this.drifter.y) <= FLARE_RADIUS)
      this.marks.push({ id: 3, expire: this.now + FLARE_BLOOM + 0.5 });
    this.effects.push({
      type: "flare",
      x: p.x,
      y: p.y,
      t: 0,
      dur: FLARE_CHARGE + FLARE_BLOOM + 0.5,
      maxR: FLARE_RADIUS,
      color: PALETTE.flare,
    });
  }

  private updateDrifter(dt: number) {
    if (!this.maze.plankton || this.maze.planktonLeft() === 0) {
      // no drifter once trench cleared
    }
    if (this.drifter) {
      this.drifter.life -= dt;
      this.drifter.speed = DRIFTER_SPEED;
      advance(this.drifter, dt, this.maze, decideDrifter);
      const dc = this.drifter.tileC();
      const dr = this.drifter.tileR();
      if (
        dc === this.forager.tileC() &&
        dr === this.forager.tileR() &&
        dist(this.drifter.x, this.drifter.y, this.forager.x, this.forager.y) < 16
      ) {
        this.score += DRIFTER_PTS;
        this.drifter = null;
      } else if (this.drifter.life <= 0) {
        this.drifter = null;
      }
    } else {
      this.drifterTimer -= dt;
      if (this.drifterTimer <= 0 && this.maze.planktonLeft() > 0) {
        this.drifterTimer = DRIFTER_INTERVAL;
        const g = this.maze.gateTiles[0];
        this.drifter = new Drifter(tileCenterX(g[0]), tileCenterY(g[1]));
        this.drifter.life = DRIFTER_LIFE;
      }
    }
  }

  // ---- visibility for rendering (each frame) ----
  computeSensing() {
    this.litTiles.clear();
    const V = VISION_MIN + (VISION_MAX - VISION_MIN) * this.forager.G;
    const fx = this.forager.x;
    const fy = this.forager.y;
    const fc = this.forager.tileC();
    const fr = this.forager.tileR();
    const cr = Math.ceil(V / TILE) + 1;
    for (let r = fr - cr; r <= fr + cr; r++) {
      for (let c = fc - cr; c <= fc + cr; c++) {
        if (!this.maze.inBounds(c, r)) continue;
        const tx = tileCenterX(c);
        const ty = tileCenterY(r);
        if (dist(fx, fy, tx, ty) > V) continue;
        if (!this.lineOfSight(fx, fy, tx, ty)) continue;
        const idx = this.maze.idx(c, r);
        this.litTiles.add(idx);
        this.remembered[idx] = 1;
      }
    }
  }

  glowTiles(): Set<number> {
    const s = new Set<number>();
    for (const g of this.glows) for (const idx of g.set) s.add(idx);
    return s;
  }

  isVisibleEntity(x: number, y: number, id: number, kind: PredatorKind | "drifter"): boolean {
    const c = colAtX(x);
    const r = rowAtY(y);
    if (!this.maze.inBounds(c, r)) return false;
    const idx = this.maze.idx(c, r);
    if (this.litTiles.has(idx)) return true;
    for (const g of this.glows) if (g.set.has(idx)) return true;
    for (const m of this.marks) if (m.id === id && m.expire > this.now) return true;
    if (kind === "lure") {
      if (
        dist(this.forager.x, this.forager.y, x, y) <= 96 &&
        this.lineOfSight(this.forager.x, this.forager.y, x, y)
      )
        return true;
    }
    return false;
  }
}
