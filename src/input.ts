// Fathom — keyboard input. Arrows or WASD for movement, Space sonar, Shift ink,
// Esc/P pause, Enter/Space confirm, Up/Down menu nav.
import { Dir } from "./constants.js";

const DIR_KEYS: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  KeyW: "up",
  KeyS: "down",
  KeyA: "left",
  KeyD: "right",
};

export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private dirStack: Dir[] = [];
  private target: EventTarget;

  constructor(target: EventTarget = window) {
    this.target = target;
    target.addEventListener("keydown", (e) => this.onDown(e as KeyboardEvent));
    target.addEventListener("keyup", (e) => this.onUp(e as KeyboardEvent));
    window.addEventListener("blur", () => {
      this.down.clear();
      this.dirStack = [];
    });
  }

  private onDown(e: KeyboardEvent) {
    const code = e.code;
    if (
      code in DIR_KEYS ||
      code === "Space" ||
      code === "ShiftLeft" ||
      code === "ShiftRight" ||
      code === "Escape" ||
      code === "KeyP" ||
      code === "Enter"
    ) {
      e.preventDefault();
    }
    if (!e.repeat) this.pressed.add(code);
    this.down.add(code);
    if (code in DIR_KEYS) {
      const d = DIR_KEYS[code];
      this.dirStack = this.dirStack.filter((x) => x !== d);
      this.dirStack.push(d);
    }
  }
  private onUp(e: KeyboardEvent) {
    this.down.delete(e.code);
    if (e.code in DIR_KEYS) {
      const d = DIR_KEYS[e.code];
      this.dirStack = this.dirStack.filter((x) => x !== d);
    }
  }

  desiredDir(): Dir {
    return this.dirStack.length ? this.dirStack[this.dirStack.length - 1] : "none";
  }

  held(code: string) {
    return this.down.has(code);
  }
  justPressed(code: string) {
    return this.pressed.has(code);
  }
  consume(code: string) {
    this.pressed.delete(code);
  }
  endFrame() {
    this.pressed.clear();
  }
}
