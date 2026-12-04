// Floe: the daily ice puzzle. Shared by client (play) and server (generate + verify).
// Rules: a slide carries you until the next tile is a rock, the edge or the
// still-sealed den, or until you land on snow or the open den. Fish are picked up as you pass over them.
// Collect every fish, then stop in the den.
// Weekend floes add cracked ice: it gives way once you slide off it and then
// blocks like a rock for the rest of the run.
// Midweek floes add currents ('^' '>' 'v' '<'): sliding onto one turns you to
// its direction and you keep sliding.

export type Dir = 'U' | 'D' | 'L' | 'R';
export const DIRS: Dir[] = ['U', 'R', 'D', 'L'];
const DX: Record<Dir, number> = { U: 0, D: 0, L: -1, R: 1 };
const DY: Record<Dir, number> = { U: -1, D: 1, L: 0, R: 0 };

// '.' ice, '#' rock, 'o' snow (you stop on it), '^' '>' 'v' '<' current
export type Level = {
  w: number;
  h: number;
  cells: string; // row-major, length w*h
  start: number;
  den: number;
  fish: number[];
  par: number;
  tier: number; // 0 (Monday, gentle) .. 6 (Sunday, tough)
  cracks?: number[]; // cracked-ice tiles (weekends)
};

export type SlideResult = {
  moved: boolean;
  to: number;
  path: number[]; // every cell entered, in order (excludes the start cell)
  mask: number; // state after the slide: fish bits, then broken-crack bits
};

// low bits: fish caught. Bits above: cracked tiles that have broken.
export const fullMask = (lv: Pick<Level, 'fish'>) => (1 << lv.fish.length) - 1;
export const brokenBit = (lv: Pick<Level, 'fish'>, ci: number) => 1 << (lv.fish.length + ci);
export const isBroken = (lv: Pick<Level, 'fish' | 'cracks'>, mask: number, cell: number) => {
  const ci = lv.cracks?.indexOf(cell) ?? -1;
  return ci >= 0 && !!(mask & brokenBit(lv, ci));
};

export const CURRENT: Record<string, Dir> = { '^': 'U', '>': 'R', v: 'D', '<': 'L' };

export function slide(lv: Level, from: number, dir0: Dir, mask: number): SlideResult {
  let dir = dir0;
  let guard = lv.w * lv.h * 4; // currents can form a loop; the ice gives up eventually
  let x = from % lv.w;
  let y = Math.floor(from / lv.w);
  const path: number[] = [];
  let m = mask;
  const full = (1 << lv.fish.length) - 1;
  const cracks = lv.cracks ?? [];
  let cur = from;
  for (;;) {
    if (--guard < 0) break;
    const nx = x + DX[dir];
    const ny = y + DY[dir];
    if (nx < 0 || ny < 0 || nx >= lv.w || ny >= lv.h) break;
    const ni = ny * lv.w + nx;
    const c = lv.cells[ni];
    if (c === '#') break;
    // the den is sealed with a snow door until every fish is caught
    if (ni === lv.den && (m & full) !== full) break;
    // broken ice is open water now
    const nci = cracks.indexOf(ni);
    if (nci >= 0 && m & (1 << (lv.fish.length + nci))) break;
    // the tile we slide off gives way if it was cracked
    const cci = cracks.indexOf(cur);
    if (cci >= 0) m |= 1 << (lv.fish.length + cci);
    cur = ni;
    x = nx;
    y = ny;
    path.push(ni);
    const f = lv.fish.indexOf(ni);
    if (f >= 0) m |= 1 << f;
    if (c === 'o' || ni === lv.den) break;
    const turn = CURRENT[c!];
    if (turn) dir = turn;
  }
  const to = y * lv.w + x;
  return { moved: path.length > 0, to, path, mask: m };
}

export const isWin = (lv: Level, pos: number, mask: number) =>
  pos === lv.den && (mask & fullMask(lv)) === fullMask(lv);

// Breadth-first search over (position, fish mask). Returns optimal length,
// one optimal solution and how many distinct optimal move sequences exist.
export function solve(lv: Omit<Level, 'par'>, mask0 = 0): {
  par: number;
  solution: Dir[];
  ways: number;
  reachable: number;
} | null {
  const full = (1 << lv.fish.length) - 1;
  const n = lv.w * lv.h;
  const key = (p: number, m: number) => m * n + p;
  const dist = new Map<number, number>();
  const ways = new Map<number, number>();
  const prev = new Map<number, [number, Dir]>();
  const k0 = key(lv.start, mask0);
  dist.set(k0, 0);
  ways.set(k0, 1);
  let frontier = [k0];
  let depth = 0;
  let goal = -1;
  const lvp = lv as Level;
  while (frontier.length && goal < 0) {
    const next: number[] = [];
    for (const k of frontier) {
      const p = k % n;
      const m = Math.floor(k / n);
      for (const d of DIRS) {
        const r = slide(lvp, p, d, m);
        if (!r.moved) continue;
        const nk = key(r.to, r.mask);
        const seen = dist.get(nk);
        if (seen === undefined) {
          dist.set(nk, depth + 1);
          ways.set(nk, ways.get(k) ?? 1);
          prev.set(nk, [k, d]);
          next.push(nk);
        } else if (seen === depth + 1) {
          ways.set(nk, Math.min(1e6, (ways.get(nk) ?? 0) + (ways.get(k) ?? 1)));
        }
      }
    }
    depth++;
    for (const k of next) if (k % n === lv.den && (Math.floor(k / n) & full) === full) goal = k;
    frontier = next;
  }
  if (goal < 0) return null;
  const solution: Dir[] = [];
  let k = goal;
  while (k !== k0) {
    const [pk, d] = prev.get(k)!;
    solution.unshift(d);
    k = pk;
  }
  return { par: solution.length, solution, ways: ways.get(goal) ?? 1, reachable: dist.size };
}

// Replays a move string. Returns null if any move is illegal (does not move).
export function replay(lv: Level, moves: string) {
  let pos = lv.start;
  let mask = 0;
  const trail: number[] = [lv.start];
  for (const ch of moves) {
    if (!'UDLR'.includes(ch)) return null;
    const r = slide(lv, pos, ch as Dir, mask);
    if (!r.moved) return null;
    pos = r.to;
    mask = r.mask;
    trail.push(...r.path);
  }
  return { pos, mask, trail, won: isWin(lv, pos, mask) };
}

// ---------- deterministic daily generation ----------

function hashStr(s: string) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Monday gentle -> Sunday tough
const TIERS = [
  { par: [5, 6], fish: 2, rocks: [9, 12], snow: [1, 2] },
  { par: [6, 7], fish: 2, rocks: [9, 12], snow: [1, 2] },
  { par: [7, 8], fish: 3, rocks: [9, 13], snow: [1, 2] },
  { par: [8, 9], fish: 3, rocks: [10, 13], snow: [1, 3] },
  { par: [9, 10], fish: 3, rocks: [10, 14], snow: [1, 3] },
  { par: [10, 12], fish: 4, rocks: [10, 14], snow: [2, 3] },
  { par: [11, 14], fish: 4, rocks: [11, 15], snow: [2, 3] },
];

export const W = 7;
export const H = 9;

export function tierForDay(day: string) {
  const d = new Date(day + 'T00:00:00Z').getUTCDay(); // 0 Sun
  return (d + 6) % 7; // Mon=0 .. Sun=6
}

// weekend floes (from the first Saturday on) bring cracked ice
export const CRACKS_FROM = '2026-12-05';
const crackCount = (day: string, tier: number) => (day >= CRACKS_FROM && tier >= 5 ? 2 : 0);
// Wednesday and Thursday floes (from the second week on) bring currents
export const CURRENTS_FROM = '2026-12-09';
const currentCount = (day: string, tier: number) => (day >= CURRENTS_FROM && (tier === 2 || tier === 3) ? 2 : 0);

function candidate(r: () => number, tier: number, nCracks = 0, nCurrents = 0): Omit<Level, 'par'> {
  const t = TIERS[tier]!;
  const n = W * H;
  const cells = new Array<string>(n).fill('.');
  const pick = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const free = () => {
    for (;;) {
      const i = Math.floor(r() * n);
      if (cells[i] === '.') return i;
    }
  };
  const rocks = pick(t.rocks[0]!, t.rocks[1]!);
  for (let i = 0; i < rocks; i++) cells[free()] = '#';
  const snow = pick(t.snow[0]!, t.snow[1]!);
  for (let i = 0; i < snow; i++) cells[free()] = 'o';
  const start = free();
  cells[start] = 'S';
  const den = free();
  cells[den] = 'D';
  const fish: number[] = [];
  for (let i = 0; i < t.fish; i++) {
    const f = free();
    cells[f] = 'F';
    fish.push(f);
  }
  const cracks: number[] = [];
  for (let i = 0; i < nCracks; i++) {
    const c = free();
    cells[c] = 'C';
    cracks.push(c);
  }
  for (let i = 0; i < nCurrents; i++) cells[free()] = '^>v<'[Math.floor(r() * 4)]!;
  const clean = cells
    .map((c) => (c === 'S' || c === 'D' || c === 'F' || c === 'C' ? '.' : c))
    .join('');
  return nCracks
    ? { w: W, h: H, cells: clean, start, den, fish, tier, cracks }
    : { w: W, h: H, cells: clean, start, den, fish, tier };
}

export function generate(day: string, salt = ''): Level {
  const tier = tierForDay(day);
  const t = TIERS[tier]!;
  const r = rng(hashStr('floe:' + day + salt));
  let best: { lv: Level; score: number } | null = null;
  for (let attempt = 0; attempt < 1500; attempt++) {
    const nc = crackCount(day, tier);
    const nu = currentCount(day, tier);
    const c = candidate(r, tier, nc, nu);
    const s = solve(c);
    if (!s) continue;
    if (nc) {
      // the cracks must change the puzzle: the best line crosses one, and
      // without cracks the floe would play differently
      const run = replay({ ...c, par: s.par }, s.solution.join(''));
      if (!run || !c.cracks!.some((x) => run.trail.includes(x))) continue;
      const plain = solve({ ...c, cracks: [] });
      if (plain && plain.par === s.par && plain.solution.join('') === s.solution.join('')) continue;
    }
    if (nu) {
      // the best line must ride a current, and the floe must play differently without them
      const run = replay({ ...c, par: s.par }, s.solution.join(''));
      if (!run || !run.trail.some((x) => CURRENT[c.cells[x]!])) continue;
      const plain = solve({ ...c, cells: c.cells.replace(/[\^>v<]/g, '.') });
      if (plain && plain.par === s.par && plain.solution.join('') === s.solution.join('')) continue;
    }
    if (s.par < t.par[0]! || s.par > t.par[1]!) continue;
    // fish must matter: reaching the den alone should be clearly shorter
    const direct = solve({ ...c, fish: [] });
    if (!direct || direct.par > s.par - 2) continue;
    // a single optimal line keeps par honest and gives a real "aha"
    if (s.ways > 1) continue;
    const score = -Math.log2(s.ways) * 3 + Math.min(s.reachable, 120) / 20 + r();
    if (!best || score > best.score) best = { lv: { ...c, par: s.par }, score };
    if (attempt > 250 && best) break;
  }
  // practically never needed, but bounded: try a few new salts
  if (!best) {
    if (salt.length > 20) throw new Error('no floe for ' + day);
    return generate(day, salt + '+');
  }
  return best.lv;
}

// ---------- calendar helpers ----------
export const EPOCH = '2026-12-01';
export const todayUTC = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
export const puzzleNo = (day: string) =>
  Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(EPOCH + 'T00:00:00Z')) / 86400000) + 1;
export const addDays = (day: string, n: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const prettyDay = (day: string) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
export const TIER_NAMES = ['Calm', 'Mild', 'Brisk', 'Breezy', 'Choppy', 'Stormy', 'Blizzard'];

export const stars = (moves: number, par: number, hinted = false) =>
  Math.max(1, (moves <= par ? 3 : moves <= par + 2 ? 2 : 1) - (hinted ? 1 : 0));
