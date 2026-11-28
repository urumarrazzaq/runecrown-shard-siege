import type { RuneElement, RuneTile, SpecialType } from '../types/game';

export const BOARD_ROWS = 6;
export const BOARD_COLS = 7;
export const ELEMENTS: RuneElement[] = ['ember', 'tide', 'verdant', 'solar', 'void'];

let tileSeq = 1;
function nextTileId(): string {
  tileSeq += 1;
  return `tile_${tileSeq}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0 || 123456789;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pickElement(rng: () => number): RuneElement {
  return ELEMENTS[Math.floor(rng() * ELEMENTS.length)];
}

export function createInitialBoard(seed?: number): RuneTile[][] {
  const rng = seed ? createSeededRng(seed) : Math.random;
  let attempts = 0;

  while (attempts < 40) {
    attempts += 1;
    const grid: RuneTile[][] = [];
    for (let r = 0; r < BOARD_ROWS; r += 1) {
      const row: RuneTile[] = [];
      for (let c = 0; c < BOARD_COLS; c += 1) {
        let el = pickElement(rng);
        // Prevent initial 3-in-a-row horizontally or vertically
        while (
          (c >= 2 && row[c - 1].element === el && row[c - 2].element === el) ||
          (r >= 2 && grid[r - 1][c].element === el && grid[r - 2][c].element === el)
        ) {
          el = pickElement(rng);
        }
        row.push({
          id: nextTileId(),
          element: el,
          special: 'none',
          locked: 0,
          row: r,
          col: c,
        });
      }
      grid.push(row);
    }
    if (findHintMove(grid)) {
      return grid;
    }
  }
  // Fallback guaranteed board
  return createInitialBoard(Date.now());
}

export function cloneBoard(board: RuneTile[][]): RuneTile[][] {
  return board.map((row) => row.map((cell) => ({ ...cell })));
}

export function areAdjacent(a: { row: number; col: number }, b: { row: number; col: number }): boolean {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  return dr + dc === 1;
}

export interface MatchGroup {
  cells: { row: number; col: number }[];
  element: RuneElement;
  spawnSpecial: SpecialType;
  spawnAt: { row: number; col: number };
}

export function findMatches(
  board: RuneTile[][],
  preferredAnchor?: { row: number; col: number }
): MatchGroup[] {
  const horizRuns: { cells: { row: number; col: number }[]; element: RuneElement }[] = [];
  const vertRuns: { cells: { row: number; col: number }[]; element: RuneElement }[] = [];

  // Horizontal runs
  for (let r = 0; r < BOARD_ROWS; r += 1) {
    let c = 0;
    while (c < BOARD_COLS) {
      const el = board[r][c].element;
      let end = c + 1;
      while (end < BOARD_COLS && board[r][end].element === el) {
        end += 1;
      }
      if (end - c >= 3) {
        const cells = [];
        for (let k = c; k < end; k += 1) cells.push({ row: r, col: k });
        horizRuns.push({ cells, element: el });
      }
      c = end;
    }
  }

  // Vertical runs
  for (let c = 0; c < BOARD_COLS; c += 1) {
    let r = 0;
    while (r < BOARD_ROWS) {
      const el = board[r][c].element;
      let end = r + 1;
      while (end < BOARD_ROWS && board[end][c].element === el) {
        end += 1;
      }
      if (end - r >= 3) {
        const cells = [];
        for (let k = r; k < end; k += 1) cells.push({ row: k, col: c });
        vertRuns.push({ cells, element: el });
      }
      r = end;
    }
  }

  // Merge intersecting runs of the same element
  const allRuns = [...horizRuns.map((h) => ({ ...h, dir: 'h' as const })), ...vertRuns.map((v) => ({ ...v, dir: 'v' as const }))];
  const used = new Set<number>();
  const groups: MatchGroup[] = [];

  for (let i = 0; i < allRuns.length; i += 1) {
    if (used.has(i)) continue;
    used.add(i);
    const seedRun = allRuns[i];
    const cellMap = new Map<string, { row: number; col: number }>();
    seedRun.cells.forEach((cell) => cellMap.set(`${cell.row},${cell.col}`, cell));

    let maxSingleRun = seedRun.cells.length;
    let hasH = seedRun.dir === 'h';
    let hasV = seedRun.dir === 'v';

    let changed = true;
    while (changed) {
      changed = false;
      for (let j = 0; j < allRuns.length; j += 1) {
        if (used.has(j)) continue;
        const candidate = allRuns[j];
        if (candidate.element !== seedRun.element) continue;
        const intersects = candidate.cells.some((c) => cellMap.has(`${c.row},${c.col}`));
        if (intersects) {
          used.add(j);
          changed = true;
          candidate.cells.forEach((c) => cellMap.set(`${c.row},${c.col}`, c));
          maxSingleRun = Math.max(maxSingleRun, candidate.cells.length);
          if (candidate.dir === 'h') hasH = true;
          if (candidate.dir === 'v') hasV = true;
        }
      }
    }

    const cells = Array.from(cellMap.values());
    let spawnSpecial: SpecialType = 'none';
    if (maxSingleRun >= 5) {
      spawnSpecial = 'prism';
    } else if (hasH && hasV) {
      spawnSpecial = 'nova';
    } else if (maxSingleRun === 4) {
      spawnSpecial = hasH ? 'col' : 'row';
    }

    let spawnAt = cells[Math.floor(cells.length / 2)];
    if (preferredAnchor && cellMap.has(`${preferredAnchor.row},${preferredAnchor.col}`)) {
      spawnAt = preferredAnchor;
    }

    groups.push({
      cells,
      element: seedRun.element,
      spawnSpecial,
      spawnAt,
    });
  }

  return groups;
}

export function expandSpecialTriggers(
  board: RuneTile[][],
  initialCleared: Set<string>,
  prismTargetElement?: RuneElement
): { cleared: Set<string>; specialTriggered: SpecialType[] } {
  const cleared = new Set<string>(initialCleared);
  const processedSpecials = new Set<string>();
  const specialTriggered: SpecialType[] = [];
  const queue: { row: number; col: number }[] = [];

  for (const key of initialCleared) {
    const [r, c] = key.split(',').map(Number);
    queue.push({ row: r, col: c });
  }

  while (queue.length > 0) {
    const pos = queue.shift()!;
    const key = `${pos.row},${pos.col}`;
    if (processedSpecials.has(key)) continue;
    const tile = board[pos.row]?.[pos.col];
    if (!tile || tile.special === 'none') continue;

    processedSpecials.add(key);
    specialTriggered.push(tile.special);

    const addCell = (rr: number, cc: number) => {
      if (rr < 0 || rr >= BOARD_ROWS || cc < 0 || cc >= BOARD_COLS) return;
      const k = `${rr},${cc}`;
      if (!cleared.has(k)) {
        cleared.add(k);
        queue.push({ row: rr, col: cc });
      }
    };

    if (tile.special === 'row') {
      for (let c = 0; c < BOARD_COLS; c += 1) addCell(pos.row, c);
    } else if (tile.special === 'col') {
      for (let r = 0; r < BOARD_ROWS; r += 1) addCell(r, pos.col);
    } else if (tile.special === 'nova') {
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          addCell(pos.row + dr, pos.col + dc);
        }
      }
    } else if (tile.special === 'prism') {
      const targetEl = prismTargetElement ?? tile.element;
      for (let r = 0; r < BOARD_ROWS; r += 1) {
        for (let c = 0; c < BOARD_COLS; c += 1) {
          if (board[r][c].element === targetEl) {
            addCell(r, c);
          }
        }
      }
    }
  }

  return { cleared, specialTriggered };
}

export function applyGravityAndRefill(
  board: RuneTile[][],
  cleared: Set<string>,
  spawns: { row: number; col: number; element: RuneElement; special: SpecialType }[],
  rng: () => number = Math.random
): { nextBoard: RuneTile[][]; unlockedCount: number } {
  const working = cloneBoard(board);
  let unlockedCount = 0;

  // Adjacent locks shatter when adjacent tile clears
  const adjacentBreak = new Set<string>();
  for (const key of cleared) {
    const [r, c] = key.split(',').map(Number);
    const neighbors = [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ];
    for (const [nr, nc] of neighbors) {
      if (nr >= 0 && nr < BOARD_ROWS && nc >= 0 && nc < BOARD_COLS) {
        adjacentBreak.add(`${nr},${nc}`);
      }
    }
  }

  for (const key of adjacentBreak) {
    if (cleared.has(key)) continue;
    const [r, c] = key.split(',').map(Number);
    if (working[r][c].locked > 0) {
      working[r][c].locked = Math.max(0, working[r][c].locked - 1);
      unlockedCount += 1;
    }
  }

  const spawnMap = new Map<string, { element: RuneElement; special: SpecialType }>();
  for (const s of spawns) {
    if (s.special !== 'none') {
      spawnMap.set(`${s.row},${s.col}`, { element: s.element, special: s.special });
    }
  }

  const nextBoard: RuneTile[][] = Array.from({ length: BOARD_ROWS }, () => []);

  for (let c = 0; c < BOARD_COLS; c += 1) {
    const survivors: RuneTile[] = [];
    for (let r = BOARD_ROWS - 1; r >= 0; r -= 1) {
      const k = `${r},${c}`;
      const tile = working[r][c];
      if (cleared.has(k)) {
        if (spawnMap.has(k)) {
          const sp = spawnMap.get(k)!;
          survivors.push({
            id: nextTileId(),
            element: sp.element,
            special: sp.special,
            locked: 0,
            row: r,
            col: c,
            isNew: false,
          });
        } else if (tile.locked > 0) {
          // Locked tile survives clearing once but loses its lock!
          unlockedCount += 1;
          survivors.push({
            ...tile,
            locked: tile.locked - 1,
            isNew: false,
          });
        }
      } else {
        survivors.push({ ...tile, isNew: false });
      }
    }

    // Fill from top
    while (survivors.length < BOARD_ROWS) {
      survivors.push({
        id: nextTileId(),
        element: pickElement(rng),
        special: 'none',
        locked: 0,
        row: 0,
        col: c,
        isNew: true,
      });
    }

    // Survivors is bottom-to-top, map back to top-to-bottom rows
    for (let r = 0; r < BOARD_ROWS; r += 1) {
      const tile = survivors[BOARD_ROWS - 1 - r];
      tile.row = r;
      tile.col = c;
      nextBoard[r][c] = tile;
    }
  }

  return { nextBoard, unlockedCount };
}

export function findHintMove(
  board: RuneTile[][]
): { from: { row: number; col: number }; to: { row: number; col: number } } | null {
  const dirs = [
    [0, 1],
    [1, 0],
  ];

  for (let r = 0; r < BOARD_ROWS; r += 1) {
    for (let c = 0; c < BOARD_COLS; c += 1) {
      if (board[r][c].locked > 0) continue;
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= BOARD_ROWS || nc >= BOARD_COLS) continue;
        if (board[nr][nc].locked > 0) continue;

        // Prism swap is always valid
        if (board[r][c].special === 'prism' || board[nr][nc].special === 'prism') {
          return { from: { row: r, col: c }, to: { row: nr, col: nc } };
        }

        const test = cloneBoard(board);
        const tmp = test[r][c];
        test[r][c] = { ...test[nr][nc], row: r, col: c };
        test[nr][nc] = { ...tmp, row: nr, col: nc };

        if (findMatches(test).length > 0) {
          return { from: { row: r, col: c }, to: { row: nr, col: nc } };
        }
      }
    }
  }

  return null;
}

export function reshuffleBoard(board: RuneTile[][]): RuneTile[][] {
  const fresh = createInitialBoard();
  // Preserve locks on random spots if any existed
  let lockCount = 0;
  for (const row of board) {
    for (const t of row) {
      if (t.locked > 0) lockCount += 1;
    }
  }
  let placed = 0;
  while (placed < lockCount) {
    const r = Math.floor(Math.random() * BOARD_ROWS);
    const c = Math.floor(Math.random() * BOARD_COLS);
    if (fresh[r][c].locked === 0) {
      fresh[r][c].locked = 1;
      placed += 1;
    }
  }
  return fresh;
}
