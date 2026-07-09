// Fathom — entry point: load assets, scale the stage, run the loop.
import { FIXED_DT, STAGE_W, STAGE_H } from "./constants.js";
import { Assets } from "./assets.js";
import { Input } from "./input.js";
import { Audio } from "./audio.js";
import { Game } from "./game.js";
import { render, setLifeGlyph } from "./render.js";

async function boot() {
  const canvas = document.getElementById("stage") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;

  const input = new Input(window);
  const audio = new Audio();
  const assets = await Assets.load();
  setLifeGlyph(assets.glimmerfin[0]);

  const game = new Game(input, audio);
  (window as any).__game = game;

  function resize() {
    const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
    canvas.style.width = Math.floor(STAGE_W * scale) + "px";
    canvas.style.height = Math.floor(STAGE_H * scale) + "px";
  }
  window.addEventListener("resize", resize);
  resize();

  let last = performance.now();
  let acc = 0;
  function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    game.handleInput();
    acc += dt;
    let steps = 0;
    while (acc >= FIXED_DT && steps < 480) {
      game.fixedUpdate(FIXED_DT);
      acc -= FIXED_DT;
      steps++;
    }
    game.computeSensing();
    render(game, assets, ctx);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
  const el = document.getElementById("stage-wrap");
  if (el) el.innerHTML = `<pre style="color:#f66;padding:20px">${String(e)}</pre>`;
});
