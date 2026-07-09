// Fathom — all drawing. Canvas 2D, pixel-art tiles/sprites (nearest neighbor),
// soft additive effects for light.
import { Assets } from "./assets.js";
import {
  PALETTE,
  STAGE_W,
  STAGE_H,
  TILE,
  COLS,
  ROWS,
  ORIGIN_X,
  ORIGIN_Y,
  VISION_MIN,
  VISION_MAX,
  tileCenterX,
  tileCenterY,
  colAtX,
  rowAtY,
  clamp,
  Dir,
  SONAR_COOLDOWN,
  INK_COOLDOWN,
} from "./constants.js";
import { Game } from "./game.js";
import { Forager, Predator, Drifter } from "./creatures.js";

function setFont(ctx: CanvasRenderingContext2D, px: number) {
  ctx.font = `${px}px ui-monospace, "Cascadia Code", Menlo, Consolas, monospace`;
}
function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  px: number,
  color: string,
  align: CanvasTextAlign = "left"
) {
  setFont(ctx, px);
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function predatorFrames(p: Predator): number {
  const moving = p.dir !== "none" && p.speed > 1;
  const base: Record<string, number> = {
    down: 0,
    up: 2,
    left: 4,
    right: 6,
  };
  if (p.kind === "lure" && !moving) {
    // lure-bob 8..13
    const f = Math.floor(p.animT * 6) % 6;
    return 8 + f;
  }
  const swim = Math.floor(p.animT * 6) % 2;
  return base[p.dir === "none" ? "down" : p.dir] + swim;
}

export function render(game: Game, assets: Assets, ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = false;
  // background
  ctx.fillStyle = PALETTE.fog;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);

  const glowSet = game.glowTiles();

  drawMaze(game, assets, ctx, glowSet);
  drawPlankton(game, assets, ctx, glowSet);
  drawInk(game, ctx);

  // lit-pocket glow around forager
  if (game.state === "playing" || game.state === "dive" || game.state === "paused" || game.state === "cleared") {
    const V = VISION_MIN + (VISION_MAX - VISION_MIN) * game.forager.G;
    const a = 0.22 + 0.28 * game.forager.G;
    const g = ctx.createRadialGradient(
      game.forager.x,
      game.forager.y,
      4,
      game.forager.x,
      game.forager.y,
      V
    );
    g.addColorStop(0, `rgba(70,240,224,${a})`);
    g.addColorStop(0.6, `rgba(70,240,224,${a * 0.4})`);
    g.addColorStop(1, "rgba(70,240,224,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = g;
    ctx.fillRect(
      game.forager.x - V,
      game.forager.y - V,
      V * 2,
      V * 2
    );
    ctx.globalCompositeOperation = "source-over";
  }

  drawEffects(game, assets, ctx);
  drawForager(game, assets, ctx);
  drawPredators(game, assets, ctx);
  drawDrifter(game, assets, ctx);

  drawHUD(game, ctx);
  drawOverlays(game, ctx);
}

function drawMaze(
  game: Game,
  assets: Assets,
  ctx: CanvasRenderingContext2D,
  glowSet: Set<number>
) {
  const m = game.maze;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = m.idx(c, r);
      const remembered = game.remembered[idx] === 1;
      const lit = game.litTiles.has(idx) || glowSet.has(idx);
      if (!remembered && !lit) continue; // unrevealed fog
      const x = ORIGIN_X + c * TILE;
      const y = ORIGIN_Y + r * TILE;
      let frame: HTMLImageElement;
      if (m.isWall(c, r)) frame = assets.trench[m.autotile(c, r)];
      else if (m.isGate(c, r)) frame = assets.trench[18];
      else frame = assets.trench[16];
      ctx.globalAlpha = 1;
      ctx.drawImage(frame, x, y, TILE, TILE);
      if (!lit) {
        // remembered -> dim
        ctx.fillStyle = "rgba(3,6,12,0.55)";
        ctx.fillRect(x, y, TILE, TILE);
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawPlankton(
  game: Game,
  _assets: Assets,
  ctx: CanvasRenderingContext2D,
  glowSet: Set<number>
) {
  const m = game.maze;
  ctx.globalCompositeOperation = "lighter";
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = m.idx(c, r);
      if (!m.plankton[idx]) continue;
      if (game.remembered[idx] !== 1) continue;
      const lit = game.litTiles.has(idx) || glowSet.has(idx);
      const x = tileCenterX(c);
      const y = tileCenterY(r);
      const a = lit ? 0.9 : 0.4;
      const rad = lit ? 7 : 5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(184,245,200,${a})`);
      g.addColorStop(1, "rgba(184,245,200,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawInk(game: Game, ctx: CanvasRenderingContext2D) {
  for (const k of game.inks) {
    const life = k.expire - game.now;
    const a = clamp(life / 1.0, 0.15, 0.9);
    const g = ctx.createRadialGradient(k.x, k.y, 4, k.x, k.y, 80);
    g.addColorStop(0, `rgba(11,10,31,${a})`);
    g.addColorStop(0.7, `rgba(11,10,31,${a * 0.8})`);
    g.addColorStop(1, "rgba(11,10,31,0)");
    ctx.fillStyle = g;
    ctx.fillRect(k.x - 80, k.y - 80, 160, 160);
  }
}

function drawEffects(game: Game, assets: Assets, ctx: CanvasRenderingContext2D) {
  ctx.globalCompositeOperation = "lighter";
  ctx.imageSmoothingEnabled = true;
  for (const e of game.effects) {
    const f = clamp(Math.floor((e.t / e.dur) * 8), 0, 7);
    if (e.type === "sonar") {
      const tinted = e.color === PALETTE.listener ? assets.sonarViolet[f] : assets.sonarCyan[f];
      const grow = 0.25 + 0.75 * (e.t / e.dur);
      const size = e.maxR * 2 * grow;
      ctx.globalAlpha = clamp(1 - e.t / e.dur, 0, 1);
      ctx.drawImage(tinted, e.x - size / 2, e.y - size / 2, size, size);
    } else {
      const img = assets.flareBloom[f];
      const size = e.maxR * 2;
      ctx.globalAlpha = clamp(1 - e.t / e.dur, 0, 1);
      ctx.drawImage(img, e.x - size / 2, e.y - size / 2, size, size);
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.imageSmoothingEnabled = false;
}

function glowDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  a: number
) {
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color.replace(")", `,${a})`).replace("rgb", "rgba"));
  g.addColorStop(1, color.replace(")", ",0)").replace("rgb", "rgba"));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalCompositeOperation = "source-over";
}

function drawForager(game: Game, assets: Assets, ctx: CanvasRenderingContext2D) {
  const f = game.forager;
  // glow
  glowDot(ctx, f.x, f.y, 22, "rgb(70,240,224)", 0.5);
  const base: Record<string, number> = {
    down: 0,
    up: 2,
    left: 4,
    right: 6,
  };
  const moving = f.dir !== "none";
  const swim = moving ? Math.floor(f.animT * 9) % 2 : 0;
  const frame = assets.glimmerfin[base[f.face] + swim];
  ctx.drawImage(frame, f.x - 16, f.y - 16, 32, 32);
}

function drawPredators(game: Game, assets: Assets, ctx: CanvasRenderingContext2D) {
  const colors: Record<string, string> = {
    lure: "rgb(255,209,102)",
    listener: "rgb(196,107,255)",
    flare: "rgb(255,122,89)",
  };
  game.predators.forEach((p, id) => {
    if (!game.isVisibleEntity(p.x, p.y, id, p.kind)) return;
    glowDot(ctx, p.x, p.y, 20, colors[p.kind], 0.55);
    const fr = predatorFrames(p);
    const img =
      p.kind === "lure"
        ? assets.lanternjaw[fr]
        : p.kind === "listener"
        ? assets.gloamfin[fr]
        : assets.flarefish[fr];
    ctx.drawImage(img, p.x - 16, p.y - 16, 32, 32);
  });
}

function drawDrifter(game: Game, _assets: Assets, ctx: CanvasRenderingContext2D) {
  if (!game.drifter) return;
  const d = game.drifter;
  if (!game.isVisibleEntity(d.x, d.y, 3, "drifter")) return;
  glowDot(ctx, d.x, d.y, 18, "rgb(184,245,200)", 0.6);
  glowDot(ctx, d.x, d.y, 9, "rgb(70,240,224)", 0.7);
}

// ---------------- HUD ----------------
function drawHUD(game: Game, ctx: CanvasRenderingContext2D) {
  // top strip
  text(ctx, String(game.score).padStart(6, "0"), 28, 54, 46, PALETTE.text, "left");
  text(ctx, game.modeLabel, STAGE_W - 28, 44, 22, PALETTE.textDim, "right");

  // bottom strip
  const by = STAGE_H - 26;
  // lives icons
  for (let i = 0; i < game.lives; i++) {
    const lx = 28 + i * 30;
    const ly = STAGE_H - 38;
    if (_glyph) ctx.drawImage(_glyph, lx, ly, 24, 24);
  }
  // depth (right)
  text(ctx, `DEPTH ${game.depth}`, STAGE_W - 28, STAGE_H - 24, 24, PALETTE.text, "right");

  // gauges center
  const gw = 150;
  const gx = STAGE_W / 2 - gw - 20;
  drawGauge(ctx, gx, by - 6, gw, "SONAR", 1 - game.sonarCd / SONAR_COOLDOWN, PALETTE.sonar);
  drawGauge(ctx, gx + gw + 40, by - 6, gw, "INK", 1 - game.inkCd / INK_COOLDOWN, "#9aa6ff");
}

function drawGauge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  label: string,
  frac: number,
  color: string
) {
  const f = clamp(frac, 0, 1);
  text(ctx, label, x, y - 4, 14, PALETTE.textDim, "left");
  ctx.strokeStyle = "rgba(138,148,166,0.5)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, 12);
  ctx.fillStyle = f >= 1 ? color : "rgba(138,148,166,0.6)";
  ctx.fillRect(x + 1, y + 1, (w - 2) * f, 10);
}

// ---------------- overlays ----------------
function drawOverlays(game: Game, ctx: CanvasRenderingContext2D) {
  if (game.state === "title") drawTitle(game, ctx);
  else if (game.state === "howto") drawHowTo(game, ctx);
  else if (game.state === "dive") drawDive(game, ctx);
  else if (game.state === "cleared") drawCleared(game, ctx);
  else if (game.state === "paused") drawPaused(game, ctx);
  else if (game.state === "gameover") drawGameOver(game, ctx);

  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,60,60,${game.flash * 0.5})`;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }
}

function dim(ctx: CanvasRenderingContext2D, a = 0.72) {
  ctx.fillStyle = `rgba(3,6,12,${a})`;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

function drawTitle(game: Game, ctx: CanvasRenderingContext2D) {
  dim(ctx, 0.45);
  text(ctx, "FATHOM", STAGE_W / 2, 200, 92, PALETTE.forager, "center");
  text(ctx, "HUNT IN THE DARK", STAGE_W / 2, 244, 26, PALETTE.textDim, "center");
  const items = game.menuItems;
  items.forEach((it, i) => {
    const sel = i === game.menuIndex;
    const y = 360 + i * 52;
    if (sel) text(ctx, "▶", STAGE_W / 2 - 130, y, 30, PALETTE.forager, "center");
    text(ctx, it, STAGE_W / 2, y, 34, sel ? PALETTE.forager : PALETTE.textDim, "center");
  });
  text(ctx, "ARROWS/WASD move · SPACE sonar · SHIFT ink · ESC pause", STAGE_W / 2, STAGE_H - 40, 18, PALETTE.textDim, "center");
}

function drawHowTo(game: Game, ctx: CanvasRenderingContext2D) {
  dim(ctx, 0.82);
  text(ctx, "HOW TO PLAY", STAGE_W / 2, 90, 44, PALETTE.forager, "center");
  const lines = [
    "Graze plankton in the light of your own glow — but stay in the dark to",
    "evade the three predators that hunt by your signals.",
    "",
    "THE LURE (amber) tracks your LIGHT. Eat to glow, but go dim to slip away.",
    "THE LISTENER (violet) hunts your SOUND. Pinging sonar feeds it — juke it",
    "around corners; it cannot turn at speed.",
    "THE FLARE-FISH (orange) only sees in its flare. Break its light or ink it.",
    "",
    "SPACE = sonar pulse (floods corridors, finds predators, but is loud).",
    "SHIFT = ink cloud (blinds the Lure and Flare-fish, not the Listener).",
    "Clear every plankton to descend to a deeper, deadlier trench.",
    "",
    "ESC / ENTER to return.",
  ];
  lines.forEach((l, i) =>
    text(ctx, l, STAGE_W / 2, 150 + i * 34, 20, PALETTE.text, "center")
  );
}

function drawDive(game: Game, ctx: CanvasRenderingContext2D) {
  const n = Math.ceil(game.diveTimer);
  text(ctx, "DIVE", STAGE_W / 2, STAGE_H / 2 - 10, 80, PALETTE.forager, "center");
  text(ctx, String(n), STAGE_W / 2, STAGE_H / 2 + 70, 56, PALETTE.text, "center");
}

function drawCleared(game: Game, ctx: CanvasRenderingContext2D) {
  dim(ctx, 0.5);
  text(ctx, `DEPTH ${game.depth} CLEARED`, STAGE_W / 2, STAGE_H / 2, 56, PALETTE.forager, "center");
}

function drawPaused(game: Game, ctx: CanvasRenderingContext2D) {
  dim(ctx, 0.7);
  text(ctx, "PAUSED", STAGE_W / 2, 180, 60, PALETTE.forager, "center");
  game.pausedItems.forEach((it, i) => {
    const sel = i === game.menuIndex;
    const y = 320 + i * 52;
    if (sel) text(ctx, "▶", STAGE_W / 2 - 130, y, 30, PALETTE.forager, "center");
    text(ctx, it, STAGE_W / 2, y, 32, sel ? PALETTE.forager : PALETTE.textDim, "center");
  });
}

function drawGameOver(game: Game, ctx: CanvasRenderingContext2D) {
  dim(ctx, 0.8);
  text(ctx, "GAME OVER", STAGE_W / 2, 200, 78, PALETTE.flare, "center");
  text(ctx, `SCORE  ${game.score}`, STAGE_W / 2, 300, 40, PALETTE.text, "center");
  text(ctx, `DEPTH REACHED  ${game.depth}`, STAGE_W / 2, 350, 30, PALETTE.textDim, "center");
  game.overItems.forEach((it, i) => {
    const sel = i === game.menuIndex;
    const y = 440 + i * 52;
    if (sel) text(ctx, "▶", STAGE_W / 2 - 140, y, 30, PALETTE.forager, "center");
    text(ctx, it, STAGE_W / 2, y, 34, sel ? PALETTE.forager : PALETTE.textDim, "center");
  });
}

// small helper to get a forager glyph for HUD lives without exposing assets
let _glyph: HTMLImageElement | null = null;
// set glyph from outside (called by main once assets are loaded)
export function setLifeGlyph(img: HTMLImageElement) {
  _glyph = img;
}
