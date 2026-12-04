// node --experimental-strip-types scripts/check-generator.ts
import { addDays, generate, solve, tierForDay } from '../src/shared/floe.ts';
const ranges = [[5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 12], [11, 14]];
let bad = 0;
for (let i = 0; i < 180; i++) {
  const d = addDays('2026-12-01', i);
  const lv = generate(d);
  const s = solve(lv);
  const [lo, hi] = ranges[tierForDay(d)]!;
  if (!s || s.par !== lv.par || s.ways !== 1 || s.par < lo! || s.par > hi!) {
    bad++;
    console.log('FAIL', d, s?.par, s?.ways);
  }
}
console.log(bad ? `${bad} failures` : '180 days OK: in range, one optimal line each');
process.exit(bad ? 1 : 0);
