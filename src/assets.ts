// Fathom — asset loading. All art is provided under /assets as per-asset PNG
// folders. URLs are resolved relative to the module so the build runs under any
// base path (specs/assets.md). Effects are pre-tinted at load.
import { PALETTE } from "./constants.js";

interface Folder {
  [index: string]: HTMLImageElement;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("failed to load " + url));
    img.src = url;
  });
}

function tint(src: HTMLImageElement, color: string): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = src.width;
  cv.height = src.height;
  const cx = cv.getContext("2d")!;
  cx.drawImage(src, 0, 0);
  cx.globalCompositeOperation = "multiply";
  cx.fillStyle = color;
  cx.fillRect(0, 0, cv.width, cv.height);
  return cv;
}

export class Assets {
  glimmerfin: HTMLImageElement[] = [];
  lanternjaw: HTMLImageElement[] = [];
  gloamfin: HTMLImageElement[] = [];
  flarefish: HTMLImageElement[] = [];
  sonar: HTMLImageElement[] = [];
  flareBloom: HTMLImageElement[] = [];
  trench: HTMLImageElement[] = [];
  sonarCyan: HTMLCanvasElement[] = [];
  sonarViolet: HTMLCanvasElement[] = [];

  static async load(): Promise<Assets> {
    const mods = import.meta.glob("../assets/**/*.png", {
      eager: true,
      query: "?url",
      import: "default",
    }) as Record<string, string>;
    const a = new Assets();
    const collect = (folder: string, out: HTMLImageElement[]) => {
      const re = new RegExp(`/assets/${folder}/(\\d+)\\.png$`);
      const entries = Object.entries(mods)
        .filter(([p]) => re.test(p))
        .sort((x, y) => {
          const ix = parseInt(x[0].match(re)![1], 10);
          const iy = parseInt(y[0].match(re)![1], 10);
          return ix - iy;
        });
      return Promise.all(entries.map(([, url]) => loadImage(url))).then(
        (imgs) => {
          out.push(...imgs);
        }
      );
    };
    await Promise.all([
      collect("glimmerfin", a.glimmerfin),
      collect("lanternjaw", a.lanternjaw),
      collect("gloamfin", a.gloamfin),
      collect("flarefish", a.flarefish),
      collect("sonar-pulse", a.sonar),
      collect("flare-bloom", a.flareBloom),
      collect("trench-walls", a.trench),
    ]);
    for (const f of a.sonar) {
      a.sonarCyan.push(tint(f, PALETTE.sonar));
      a.sonarViolet.push(tint(f, PALETTE.listener));
    }
    return a;
  }
}
