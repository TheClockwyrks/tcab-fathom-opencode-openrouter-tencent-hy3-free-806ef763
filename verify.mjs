// Fathom — verification + proof capture using the project's Playwright.
// Serves the production build under a non-root sub-path, drives the game in
// headless Chromium, and writes the proof artifacts to proof/.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = "/work/dist";
const SUB = "/sub/path";
const PROOF = "/work/proof";
const VID = "/tmp/fathom-vid";
fs.mkdirSync(PROOF, { recursive: true });
fs.mkdirSync(VID, { recursive: true });

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".css": "text/css",
  ".json": "application/json",
  ".webm": "video/webm",
};

const server = http.createServer((req, res) => {
  let url = (req.url || "/").split("?")[0];
  if (url === SUB || url === SUB + "/") url = SUB + "/index.html";
  if (url.startsWith(SUB + "/")) {
    let p = url.slice(SUB.length + 1);
    if (p === "" || p.endsWith("/")) p += "index.html";
    const fp = path.join(ROOT, p);
    fs.readFile(fp, (e, buf) => {
      if (e) {
        res.writeHead(404);
        res.end("not found");
      } else {
        res.writeHead(200, {
          "content-type": TYPES[path.extname(fp)] || "application/octet-stream",
        });
        res.end(buf);
      }
    });
  } else {
    res.writeHead(404);
    res.end("not found");
  }
});

await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const base = `http://localhost:${port}${SUB}/`;
console.log("serving", base);

const errors = [];
const browser = await chromium.launch({ args: ["--no-sandbox"] });

async function newPage(record) {
  const ctxOpts = { viewport: { width: 1280, height: 720 } };
  if (record) {
    ctxOpts.recordVideo = { dir: VID, size: { width: 1280, height: 720 } };
  }
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("console: " + m.text());
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  return { ctx, page };
}

async function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------- title ----------
{
  const { ctx, page } = await newPage(false);
  await page.goto(base);
  await page.waitForSelector("#stage");
  await wait(700);
  await page.screenshot({ path: path.join(PROOF, "title.png") });
  // sanity: menu present
  const st = await page.evaluate(() => window.__game.state);
  console.log("title state:", st);
  await ctx.close();
}

// ---------- gameplay (with a guaranteed-visible predator) ----------
{
  const { ctx, page } = await newPage(false);
  await page.goto(base);
  await page.waitForSelector("#stage");
  await wait(400);
  await page.keyboard.press("Enter"); // DIVE
  await wait(3400); // dive countdown -> playing
  // move a little and raise brightness
  await page.keyboard.down("ArrowLeft");
  await wait(500);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("ArrowUp");
  await wait(500);
  await page.keyboard.up("ArrowUp");
  // force a predator adjacent + ping so it is visible
  await page.evaluate(() => {
    const g = window.__game;
    const m = g.maze;
    const offs = [
      [0, -32], [0, 32], [-32, 0], [32, 0],
      [0, -64], [0, 64], [-64, 0], [64, 0],
    ];
    for (const [dx, dy] of offs) {
      const x = g.forager.x + dx;
      const y = g.forager.y + dy;
      const c = Math.floor((x - 64) / 32);
      const r = Math.floor((y - 80) / 32);
      if (m.foragerPassable(c, r)) {
        const p = g.predators[1];
        p.x = x; p.y = y; p.state = "active"; p.dir = "none";
        break;
      }
    }
    g.emitSonar();
  });
  await wait(300);
  await page.screenshot({ path: path.join(PROOF, "gameplay.png") });
  const info = await page.evaluate(() => ({
    state: window.__game.state,
    remembered: window.__game.remembered.reduce((a, b) => a + b, 0),
    plankton: window.__game.maze.planktonLeft(),
  }));
  console.log("gameplay:", JSON.stringify(info));
  await ctx.close();
}

// ---------- game over ----------
{
  const { ctx, page } = await newPage(false);
  await page.goto(base);
  await page.waitForSelector("#stage");
  await wait(400);
  await page.keyboard.press("Enter");
  await wait(3400);
  await page.evaluate(() => {
    const g = window.__game;
    g.lives = 1;
    g.loseLife();
  });
  await wait(300);
  await page.screenshot({ path: path.join(PROOF, "game-over.png") });
  const st = await page.evaluate(() => window.__game.state);
  console.log("gameover state:", st);
  await ctx.close();
}

// ---------- sonar clip ----------
{
  const { ctx, page } = await newPage(true);
  await page.goto(base);
  await page.waitForSelector("#stage");
  await wait(400);
  await page.keyboard.press("Enter");
  await wait(3400);
  // head up toward the den where predators roams
  await page.keyboard.down("ArrowUp");
  await wait(800);
  await page.keyboard.up("ArrowUp");
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Space");
    await wait(350);
    await page.keyboard.down("ArrowLeft");
    await wait(250);
    await page.keyboard.up("ArrowLeft");
    await page.keyboard.down("ArrowDown");
    await wait(250);
    await page.keyboard.up("ArrowDown");
  }
  await wait(600);
  await ctx.close();
  renameLatest(VID, path.join(PROOF, "sonar.webm"));
}

// ---------- hunt clip ----------
{
  const { ctx, page } = await newPage(true);
  await page.goto(base);
  await page.waitForSelector("#stage");
  await wait(400);
  await page.keyboard.press("Enter");
  await wait(3400);
  // attract predators: ping and move to raise brightness
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Space");
    await page.keyboard.down("ArrowUp");
    await wait(300);
    await page.keyboard.up("ArrowUp");
    await page.keyboard.down("ArrowRight");
    await wait(300);
    await page.keyboard.up("ArrowRight");
    await page.keyboard.press("Space");
    await page.keyboard.down("ArrowDown");
    await wait(300);
    await page.keyboard.up("ArrowDown");
  }
  await wait(400);
  await ctx.close();
  renameLatest(VID, path.join(PROOF, "hunt.webm"));
}

function renameLatest(dir, dest) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".webm"));
  if (!files.length) {
    console.error("NO VIDEO FILE");
    return;
  }
  files.sort(
    (a, b) =>
      fs.statSync(path.join(dir, b)).mtimeMs -
      fs.statSync(path.join(dir, a)).mtimeMs
  );
  fs.renameSync(path.join(dir, files[0]), dest);
  console.log("wrote", dest, files[0]);
}

await browser.close();
server.close();

console.log("\n=== CONSOLE/PAGE ERRORS ===");
if (errors.length === 0) console.log("none");
else errors.forEach((e) => console.log(e));
console.log("=== END ===");
