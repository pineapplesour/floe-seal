// node --experimental-strip-types scripts/check-generator.ts
import { addDays, generate, replay, solve, tierForDay, CRACKS_FROM, CURRENTS_FROM, CURRENT } from '../src/shared/floe.ts';
const ranges = [[5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 12], [11, 14]];
let bad = 0;
for (let i = 0; i < 180; i++) {
  const d = addDays('2026-12-01', i);
  const lv = generate(d);
  const s = solve(lv);
  const [lo, hi] = ranges[tierForDay(d)]!;
  const weekend = d >= CRACKS_FROM && tierForDay(d) >= 5;
  const midweek = d >= CURRENTS_FROM && (tierForDay(d) === 2 || tierForDay(d) === 3);
  const rides = s ? replay(lv, s.solution.join(''))!.trail.some((c) => CURRENT[lv.cells[c]!]) : false;
  const crossed = s && lv.cracks ? lv.cracks.some((c) => replay(lv, s.solution.join(''))!.trail.includes(c)) : false;
  if (!s || s.par !== lv.par || s.ways !== 1 || s.par < lo! || s.par > hi! || (weekend && !crossed) || (midweek && !rides)) {
    bad++;
    console.log('FAIL', d, s?.par, s?.ways);
  } else console.log(d, 'tier', tierForDay(d), 'par', lv.par, 'fish', lv.fish.length, lv.cracks ? `cracks ${lv.cracks.length} (best line crosses one)` : '', midweek ? 'currents (best line rides one)' : '');
}
console.log(bad ? `${bad} failures` : '180 days OK: par in the weekday range, exactly one optimal line each, every weekend floe from 2026-12-05 has cracks on its best line, every Wed/Thu floe from 2026-12-09 rides a current');
process.exit(bad ? 1 : 0);
