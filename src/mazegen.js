// Fathom — maze generation (plain JS so it can be validated under Node).
// Produces a symmetric, fully-connected, looped trench with a central den and a
// horizontal wrap tunnel. See specs/playfield.md and specs/overview.md.

export const COLS = 36;
export const ROWS = 18;

export const DEN_ROW0 = 7;
export const DEN_ROW1 = 9;
export const DEN_COL0 = 15;
export const DEN_COL1 = 20;
export const WRAP_ROW = 12;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inMaze(c, r) {
  return c >= 0 && c < COLS && r >= 0 && r < ROWS;
}

// Would opening (c,r) create a fully-open 2x2 block? (checks the four 2x2
// squares that include (c,r)). grid: Uint8Array, 1=wall 0=open.
function wouldMake2x2(grid, c, r) {
  // four squares that include (c,r):
  const squares = [
    [
      [c - 1, r - 1],
      [c, r - 1],
      [c - 1, r],
      [c, r],
    ],
    [
      [c, r - 1],
      [c + 1, r - 1],
      [c, r],
      [c + 1, r],
    ],
    [
      [c - 1, r],
      [c, r],
      [c - 1, r + 1],
      [c, r + 1],
    ],
    [
      [c, r],
      [c + 1, r],
      [c, r + 1],
      [c + 1, r + 1],
    ],
  ];
  for (const sq of squares) {
    let all = true;
    for (const [cc, rr] of sq) {
      if (cc === c && rr === r) continue; // the candidate counts as open
      if (!inMaze(cc, rr) || grid[rr * COLS + cc] !== 0) {
        all = false;
        break;
      }
    }
    if (all) return true;
  }
  return false;
}

export function generateMaze(seed) {
  const rng = mulberry32(seed);
  const grid = new Uint8Array(ROWS * COLS).fill(1);

  const open = (c, r) => {
    if (inMaze(c, r)) grid[r * COLS + c] = 0;
  };
  const isOpen = (c, r) => inMaze(c, r) && grid[r * COLS + c] === 0;
  const mirror = () => {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c <= 17; c++) {
        grid[r * COLS + (COLS - 1 - c)] = grid[r * COLS + c];
      }
    }
  };

  // 1) DFS perfect maze over left-half rooms (odd rows/cols, c in 1..17).
  const visited = new Uint8Array(ROWS * COLS);
  const stack = [[1, 1]];
  open(1, 1);
  visited[1 * COLS + 1] = 1;
  const dirs = [
    [0, -2],
    [0, 2],
    [-2, 0],
    [2, 0],
  ];
  while (stack.length) {
    const [r, c] = stack[stack.length - 1];
    const cand = [];
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (
        nc >= 1 &&
        nc <= 17 &&
        nr >= 1 &&
        nr <= ROWS - 2 &&
        nr % 2 === 1 &&
        visited[nr * COLS + nc] === 0
      ) {
        cand.push([nc, nr, dc, dr]);
      }
    }
    if (cand.length) {
      const [nc, nr, dc, dr] = cand[(rng() * cand.length) | 0];
      open(c + dc / 2, r + dr / 2); // wall between
      open(nc, nr);
      visited[nr * COLS + nc] = 1;
      stack.push([nr, nc]);
    } else {
      stack.pop();
    }
  }
  mirror();

  // 2) Remove dead ends + sprinkle loops (operate on left half, then mirror).
  const isBorder = (c, r) =>
    c === 0 || c === COLS - 1 || r === 0 || r === ROWS - 1;

  const neighborsOpen = (c, r) => {
    let n = 0;
    if (isOpen(c - 1, r)) n++;
    if (isOpen(c + 1, r)) n++;
    if (isOpen(c, r - 1)) n++;
    if (isOpen(c, r + 1)) n++;
    return n;
  };

  // Dead-end removal over left half.
  for (let pass = 0; pass < 2; pass++) {
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 0; c <= 17; c++) {
        if (!isOpen(c, r)) continue;
        if (neighborsOpen(c, r) >= 2) continue;
        // try to open a wall neighbor (not border) toward open space.
        const opts = [];
        for (const [dc, dr] of [
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ]) {
          const nc = c + dc;
          const nr = r + dr;
          if (!inMaze(nc, nr) || isBorder(nc, nr)) continue;
          if (isOpen(nc, nr)) continue;
          if (wouldMake2x2(grid, nc, nr)) continue;
          opts.push([nc, nr]);
        }
        if (opts.length) {
          const [nc, nr] = opts[(rng() * opts.length) | 0];
          open(nc, nr);
        }
      }
    }
    mirror();
  }

  // Random loops.
  for (let r = 1; r < ROWS - 1; r++) {
    for (let c = 0; c <= 17; c++) {
      if (isOpen(c, r)) continue;
      if (isBorder(c, r)) continue;
      if (wouldMake2x2(grid, c, r)) continue;
      const horiz = isOpen(c - 1, r) && isOpen(c + 1, r);
      const vert = isOpen(c, r - 1) && isOpen(c, r + 1);
      if ((horiz || vert) && rng() < 0.16) open(c, r);
    }
  }
  mirror();

  // 3) Den chamber (rows 7..9, cols 15..20), enclosed except gates.
  for (let r = DEN_ROW0; r <= DEN_ROW1; r++) {
    for (let c = DEN_COL0; c <= DEN_COL1; c++) open(c, r);
  }
  for (let c = DEN_COL0; c <= DEN_COL1; c++) {
    open(c, DEN_ROW0 - 1); // tentatively open top wall (gates set below)
    grid[(DEN_ROW1 + 1) * COLS + c] = 1; // bottom wall solid
  }
  for (let r = DEN_ROW0; r <= DEN_ROW1; r++) {
    grid[r * COLS + (DEN_COL0 - 1)] = 1; // left wall
    grid[r * COLS + (DEN_COL1 + 1)] = 1; // right wall
  }
  // Gates on top edge (symmetric pair at cols 17,18).
  const gateTiles = [];
  for (const gc of [17, 18]) {
    grid[(DEN_ROW0 - 1) * COLS + gc] = 0;
    gateTiles.push([gc, DEN_ROW0 - 1]);
  }
  // Throat: vertical corridor from gate up to row 3 rooms.
  for (let rr = DEN_ROW0 - 1; rr >= 3; rr--) {
    open(17, rr);
    open(18, rr);
  }
  // Re-seal the rest of the den top wall.
  for (let c = DEN_COL0; c <= DEN_COL1; c++) {
    if (c === 17 || c === 18) continue;
    grid[(DEN_ROW0 - 1) * COLS + c] = 1;
  }

  // 4) Wrap tunnel (row 12) pierces left/right border.
  open(0, WRAP_ROW);
  open(1, WRAP_ROW);
  open(COLS - 1, WRAP_ROW);
  open(COLS - 2, WRAP_ROW);

  // 5) Forager start pocket (lower half, on centerline: cols 17,18 row 14).
  open(17, 14);
  open(18, 14);
  const startC = 17;
  const startR = 14;

  return {
    grid,
    gateTiles,
    denInterior: (c, r) =>
      c >= DEN_COL0 && c <= DEN_COL1 && r >= DEN_ROW0 && r <= DEN_ROW1,
    startC,
    startR,
    seed,
  };
}

// ---- validation helpers (used by the seed picker) ----
export function validateMaze(m) {
  const { grid } = m;
  const isOpen = (c, r) => inMaze(c, r) && grid[r * COLS + c] === 0;

  // connectivity (with wrap)
  const seen = new Uint8Array(ROWS * COLS);
  const q = [[m.startC, m.startR]];
  seen[m.startR * COLS + m.startC] = 1;
  const openNeighbors = (c, r) => {
    const out = [];
    if (isOpen(c - 1, r)) out.push([c - 1, r]);
    if (isOpen(c + 1, r)) out.push([c + 1, r]);
    if (isOpen(c, r - 1)) out.push([c, r - 1]);
    if (isOpen(c, r + 1)) out.push([c, r + 1]);
    if (r === WRAP_ROW && c === 0) out.push([COLS - 1, r]);
    if (r === WRAP_ROW && c === COLS - 1) out.push([0, r]);
    return out;
  };
  while (q.length) {
    const [c, r] = q.pop();
    for (const [nc, nr] of openNeighbors(c, r)) {
      if (!seen[nr * COLS + nc]) {
        seen[nr * COLS + nc] = 1;
        q.push([nc, nr]);
      }
    }
  }
  let totalOpen = 0;
  let unreached = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (isOpen(c, r)) {
        totalOpen++;
        if (!seen[r * COLS + c]) unreached++;
      }
    }
  }

  // symmetry
  let asym = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (grid[r * COLS + c] !== grid[r * COLS + (COLS - 1 - c)]) asym++;

  // dead ends (corridor tiles only; den interior + mouth + start exempt)
  const exempt = (c, r) => {
    if (m.denInterior(c, r)) return true;
    if (c >= 17 && c <= 18 && r >= 3 && r <= DEN_ROW0) return true; // mouth/throat
    if (c === 17 && r === 14) return true;
    if (c === 18 && r === 14) return true;
    if (r === WRAP_ROW && (c === 0 || c === COLS - 1)) return true;
    return false;
  };
  let deadEnds = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!isOpen(c, r) || exempt(c, r)) continue;
      if (openNeighbors(c, r).length < 2) deadEnds++;
    }
  }

  return { totalOpen, unreached, asym, deadEnds };
}
