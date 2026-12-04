import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './index.css';

import type { PointerEvent as RPointerEvent } from 'react';
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type {
  ArchiveResponse,
  CustomsResponse,
  DayResponse,
  Me,
  ResultsResponse,
  SolveResponse,
} from '../shared/api';
import {
  addDays,
  isWin,
  prettyDay,
  replay,
  slide,
  solve,
  stars as starsFor,
  tierForDay,
  TIER_NAMES,
} from '../shared/floe';
import type { Dir, Level } from '../shared/floe';
import { Board, Seal } from './Board';
import { Carve } from './Carve';
import { fmtCountdown, getJSON, postJSON, starStr } from './net';
import { isMuted, setMuted, sfx } from './sfx';

type Run = { pos: number; mask: number; moves: string; trail: number[] };
type Ghost = { pos: number; ms: number; face: 1 | -1 };
type Watch = { key: string; label: string; route: string };

const STEP_MS = 75;
const DIR_WORD: Record<string, string> = {
  U: 'up',
  D: 'down',
  L: 'left',
  R: 'right',
};

const Histogram = ({
  hist,
  par,
  mine,
}: {
  hist: Record<string, number>;
  par: number;
  mine?: number;
}) => {
  const keys = Object.keys(hist).map(Number);
  if (!keys.length) return null;
  const lo = Math.min(par, ...keys);
  const hi = Math.max(par + 3, ...keys);
  const top = Math.max(1, ...Object.values(hist));
  const cols = [];
  for (let m = lo; m <= hi && cols.length < 12; m++) cols.push(m);
  return (
    <div className="hist" aria-label="How many slides everyone needed">
      {cols.map((m) => {
        const c = hist[String(m)] ?? 0;
        return (
          <div
            key={m}
            className={`col${m === mine ? ' mine' : ''}${m === par ? ' par' : ''}`}
          >
            <div
              className="bar"
              style={{ height: `${Math.max(4, (c / top) * 100)}%` }}
            >
              {c > 0 && <span>{c}</span>}
            </div>
            <div className="lab">{m === par ? `${m}★` : m}</div>
          </div>
        );
      })}
    </div>
  );
};

// one-time playable tutorial for brand new players: three slides on a tiny floe
const DEMO: Level = { w: 5, h: 2, cells: '....#.....', start: 0, den: 9, fish: [2], par: 3, tier: 0 };
const seenDemo = () => {
  try {
    return localStorage.getItem('floe-demo') === '1';
  } catch {
    return false;
  }
};
const Demo = ({ onDone }: { onDone: () => void }) => {
  const [st, setSt] = useState({ pos: DEMO.start, mask: 0, ms: 0, face: 1 as 1 | -1, n: 0, last: 'none' as string });
  const won = st.pos === DEMO.den && st.mask === 1;
  const go = useCallback(
    (d: Dir) => {
      if (won) return;
      const r = slide(DEMO, st.pos, d, st.mask);
      if (!r.moved) {
        sfx.bump();
        setSt((s) => ({ ...s, last: 'blocked' }));
        return;
      }
      sfx.slide(r.path.length);
      const caught = r.mask & ~st.mask;
      if (caught) window.setTimeout(() => sfx.fish(0), 200);
      setSt({ pos: r.to, mask: r.mask, ms: 90 + r.path.length * STEP_MS, face: d === 'L' ? -1 : d === 'R' ? 1 : st.face, n: st.n + 1, last: caught ? 'caught' : 'moved' });
      if (r.to === DEMO.den && r.mask === 1) window.setTimeout(() => sfx.win(), 300);
    },
    [st, won]
  );
  useEffect(() => {
    const m: Record<string, Dir> = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R' };
    const onKey = (e: KeyboardEvent) => {
      const d = m[e.key];
      if (d) {
        e.preventDefault();
        e.stopImmediatePropagation();
        go(d);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [go]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const text = won
    ? 'You got it. Same rules on the real floe, just more ice.'
    : st.last === 'blocked'
      ? 'Something is in the way there. Try another direction.'
      : st.n === 0
        ? 'Swipe the board or tap an arrow. The seal slides until a rock or the edge stops it. Try right.'
        : !st.mask
          ? 'The den stays sealed until the fish is caught. Slide over the fish.'
          : st.last === 'caught'
            ? 'Caught it on the way! The den is open now. Slide into it.'
            : 'Now find a slide that ends in the den.';
  return (
    <div className="demo" role="dialog" aria-label="How to play">
      <div className="demo-card">
        <b>Try it: catch the fish, then rest in the den</b>
        <div
          className="demo-board"
          onPointerDown={(e) => (touch.current = { x: e.clientX, y: e.clientY })}
          onPointerUp={(e) => {
            const t = touch.current;
            touch.current = null;
            if (!t) return;
            const dx = e.clientX - t.x;
            const dy = e.clientY - t.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
            go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U');
          }}
        >
          <Board
            level={DEMO}
            pos={st.pos}
            mask={st.mask}
            trail={[]}
            slideMs={st.ms}
            face={st.face}
            mood={won ? 'happy' : 'idle'}
            ghosts={st.n === 0}
          />
        </div>
        <p>{text}</p>
        {!won && (
          <div className="demo-pad">
            {(['L', 'U', 'D', 'R'] as Dir[]).map((d) => (
              <button key={d} className="btn small" aria-label={`Slide ${DIR_WORD[d]}`} onClick={() => go(d)}>
                {d === 'L' ? '←' : d === 'U' ? '↑' : d === 'D' ? '↓' : '→'}
              </button>
            ))}
          </div>
        )}
        <button className={`btn${won ? ' primary' : ' ghost small'}`} onClick={onDone}>
          {won ? "Play today's floe" : 'Skip'}
        </button>
      </div>
    </div>
  );
};

const Tip = ({ text }: { text: string }) => (
  <div className={text ? 'tip' : 'tip empty'} key={text} aria-live="polite">
    {text}
  </div>
);

// split a slide into straight legs (currents can turn the seal mid-slide)
const legs = (from: number, path: number[]) => {
  const out: { end: number; n: number; dir: Dir }[] = [];
  let prev = from;
  for (const c of path) {
    const dir: Dir = c === prev + 1 ? 'R' : c === prev - 1 ? 'L' : c > prev ? 'D' : 'U';
    const last = out[out.length - 1];
    if (last && last.dir === dir) {
      last.end = c;
      last.n++;
    } else out.push({ end: c, n: 1, dir });
    prev = c;
  }
  return out;
};

const countBits = (n: number) => {
  let c = 0;
  while (n) {
    c += n & 1;
    n >>= 1;
  }
  return c;
};

const msToMidnightUTC = () => {
  const d = new Date();
  return (
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) -
    Date.now()
  );
};

const fmtSecs = (s: number) =>
  s < 60
    ? `${s}s`
    : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;

export const App = () => {
  const [data, setData] = useState<DayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [shownMask, setShownMask] = useState(0);
  const [quietMask, setQuietMask] = useState(0);
  const [slideMs, setSlideMs] = useState(0);
  const [face, setFace] = useState<1 | -1>(1);
  const [mood, setMood] = useState<'idle' | 'slide' | 'happy'>('idle');
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<Dir | null>(null);
  const [hinted, setHinted] = useState(false);
  const [hintArmed, setHintArmed] = useState(false);
  const [seg, setSeg] = useState<{ pos: number; ms: number } | null>(null);
  const [restarts, setRestarts] = useState(0);
  const [bump, setBump] = useState<Dir | null>(null);
  const [result, setResult] = useState<SolveResponse | ResultsResponse | null>(
    null
  );
  const [lastMoves, setLastMoves] = useState<number | null>(null);
  const [view, setView] = useState<'play' | 'results' | 'carve'>('play');
  const [hints, setHints] = useState(0);
  const [customs, setCustoms] = useState<CustomsResponse | null>(null);
  const [archTab, setArchTab] = useState<'daily' | 'community'>('daily');
  const [moreTab, setMoreTab] = useState<'routes' | 'board' | 'make' | null>('routes');
  const [demo, setDemo] = useState(() => !seenDemo());
  const [sheet, setSheet] = useState<null | 'archive' | 'comment' | 'board'>(
    null
  );
  const [archive, setArchive] = useState<ArchiveResponse | null>(null);
  const [practice, setPractice] = useState(false);
  const [msg, setMsg] = useState('');
  const [posting, setPosting] = useState(false);
  const [showHeat, setShowHeat] = useState(false);
  const [watching, setWatching] = useState<string>('me');
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  const t0 = useRef<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const tick = useRef(0);
  const ghostTimers = useRef<number[]>([]);
  const [, force] = useState(0);

  const stopGhost = () => {
    ghostTimers.current.forEach((t) => window.clearTimeout(t));
    ghostTimers.current = [];
    setGhost(null);
  };

  const load = useCallback(async (day?: string) => {
    setError(null);
    setData(null);
    setResult(null);
    setSheet(null);
    stopGhost();
    try {
      const d = await getJSON<DayResponse>(
        `/api/day${day ? `?day=${day}` : ''}`
      );
      setData(d);
      setHint(null);
      setHinted(false);
      setHints(0);
      setRestarts(0);
      setLastMoves(null);
      setWatching('me');
      t0.current = null;
      if (d.me?.solved) {
        const all = (1 << d.level.fish.length) - 1;
        setRun({
          pos: d.level.den,
          mask: all,
          moves: d.me.route ?? '',
          trail: [],
        });
        setShownMask(all);
        setQuietMask(all);
        setMood('happy');
        setPractice(true);
        setView('results');
        setResult(await getJSON<ResultsResponse>(`/api/results?day=${d.day}`));
      } else {
        setRun({
          pos: d.level.start,
          mask: 0,
          moves: '',
          trail: [d.level.start],
        });
        setShownMask(0);
        setQuietMask(0);
        setMood('idle');
        setPractice(false);
        setView('play');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the ice.');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const id = window.setInterval(() => force((x) => x + 1), 30000);
    return () => window.clearInterval(id);
  }, [load]);

  const lv: Level | null = data?.level ?? null;
  const full = lv ? (1 << lv.fish.length) - 1 : 0;

  const finish = useCallback(
    async (moves: string) => {
      if (!data) return;
      const secs = t0.current ? (Date.now() - t0.current) / 1000 : 0;
      setLastMoves(moves.length);
      try {
        const r = await postJSON<SolveResponse>('/api/solve', {
          day: data.day,
          moves,
          secs,
          hinted,
          restarts,
        });
        setResult(r);
        setData((d) =>
          d ? { ...d, me: r.official || !d.me ? r.me : d.me } : d
        );
        window.setTimeout(() => {
          setWatching('me');
          setView('results');
        }, 1100);
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Could not save your run');
      }
    },
    [data, hinted, restarts]
  );

  const move = useCallback(
    (d: Dir) => {
      if (!lv || !run || busy || view !== 'play') return;
      if (isWin(lv, run.pos, run.mask)) return;
      setHintArmed(false);
      const r = slide(lv, run.pos, d, run.mask);
      if (!r.moved) {
        setBump(d);
        sfx.bump();
        window.setTimeout(() => setBump(null), 220);
        return;
      }
      if (!t0.current) {
        t0.current = Date.now();
        if (data)
          void postJSON('/api/start', { day: data.day }).catch(() => undefined);
      }
      setHint(null);
      if (d === 'L') setFace(-1);
      if (d === 'R') setFace(1);
      const ms = 90 + r.path.length * STEP_MS;
      setSlideMs(ms);
      const L = legs(run.pos, r.path);
      if (L.length > 1) {
        // ride the currents leg by leg
        setSeg({ pos: L[0]!.end, ms: 90 + L[0]!.n * STEP_MS });
        let at = 90 + L[0]!.n * STEP_MS;
        for (const leg of L.slice(1)) {
          const t = at;
          window.setTimeout(() => {
            setSeg({ pos: leg.end, ms: leg.n * STEP_MS });
            if (leg.dir === 'L') setFace(-1);
            if (leg.dir === 'R') setFace(1);
          }, t);
          at += leg.n * STEP_MS;
        }
        window.setTimeout(() => setSeg(null), ms + 20);
      }
      setMood('slide');
      setBusy(true);
      sfx.slide(r.path.length);
      let caught = countBits(run.mask & full);
      // cracked ice gives way right behind the seal
      const cracks = lv.cracks ?? [];
      const breakAt = (cell: number, at: number) => {
        const ci = cracks.indexOf(cell);
        if (ci < 0 || run.mask & (1 << (lv.fish.length + ci))) return;
        window.setTimeout(() => {
          setShownMask((m) => m | (1 << (lv.fish.length + ci)));
          sfx.crack();
        }, at);
      };
      breakAt(run.pos, 60);
      r.path.slice(0, -1).forEach((cell, idx) => breakAt(cell, 90 + (idx + 1) * STEP_MS));
      r.path.forEach((cell, idx) => {
        const f = lv.fish.indexOf(cell);
        if (f >= 0 && !(run.mask & (1 << f))) {
          const n = caught++;
          window.setTimeout(
            () => {
              setShownMask((m) => m | (1 << f));
              sfx.fish(n);
            },
            90 + (idx + 0.6) * STEP_MS
          );
        }
      });
      const next: Run = {
        pos: r.to,
        mask: r.mask,
        moves: run.moves + d,
        trail: [...run.trail, ...r.path],
      };
      setRun(next);
      const my = ++tick.current;
      window.setTimeout(() => {
        if (my !== tick.current) return;
        setBusy(false);
        setShownMask(next.mask);
        if (isWin(lv, next.pos, next.mask)) {
          setMood('happy');
          sfx.win();
          if (navigator.vibrate) navigator.vibrate([20, 40, 30]);
          void finish(next.moves);
        } else {
          setMood('idle');
          if (lv.cells[next.pos] === 'o') sfx.snow();
          else sfx.thud();
          if (navigator.vibrate) navigator.vibrate(8);
        }
      }, ms);
    },
    [lv, run, busy, view, data, finish, full]
  );

  const restart = useCallback(() => {
    if (!lv) return;
    tick.current++;
    stopGhost();
    setBusy(false);
    setHintArmed(false);
    setRun({ pos: lv.start, mask: 0, moves: '', trail: [lv.start] });
    setShownMask(0);
    setQuietMask(0);
    setSlideMs(0);
    setMood('idle');
    setHint(null);
    setRestarts((n) => n + 1);
  }, [lv]);

  // hints come from the server, which also records that this run used one
  const askHint = useCallback(async () => {
    if (!lv || !run || busy || !data) return;
    // the first hint of a run asks once: it costs a star and the board rank
    if (!hinted && !hintArmed) {
      setHintArmed(true);
      window.setTimeout(() => setHintArmed(false), 4000);
      return;
    }
    setHintArmed(false);
    try {
      const r = await postJSON<{ dir: Dir | null }>('/api/hint', {
        day: data.day,
        moves: run.moves,
      });
      if (!r.dir) {
        showToast('No way forward from here. Restart and try a new line.');
        return;
      }
      setHint(r.dir);
      setHinted(true);
      setHints((n) => n + 1);
    } catch {
      showToast('Could not reach the ice for a hint. Try again.');
    }
  }, [lv, run, busy, data, hinted, hintArmed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m: Record<string, Dir> = {
        ArrowUp: 'U',
        ArrowDown: 'D',
        ArrowLeft: 'L',
        ArrowRight: 'R',
        w: 'U',
        s: 'D',
        a: 'L',
        d: 'R',
      };
      const d = m[e.key];
      if (d) {
        e.preventDefault();
        move(d);
      } else if (e.key === 'r') restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, restart]);

  const onTouchStart = (e: RPointerEvent) => {
    touch.current = { x: e.clientX, y: e.clientY };
  };
  const onTouchEnd = (e: RPointerEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    move(
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U'
    );
  };

  // replay any route with a ghost seal on the results board
  const playGhost = useCallback(
    (w: Watch) => {
      if (!lv) return;
      stopGhost();
      setWatching(w.key);
      let pos = lv.start;
      let mask = 0;
      let at = 250;
      setGhost({ pos, ms: 0, face: 1 });
      let f: 1 | -1 = 1;
      for (const ch of w.route) {
        const r = slide(lv, pos, ch as Dir, mask);
        if (!r.moved) break;
        if (ch === 'L') f = -1;
        if (ch === 'R') f = 1;
        let t = at;
        for (const [li, leg] of legs(pos, r.path).entries()) {
          if (leg.dir === 'L') f = -1;
          if (leg.dir === 'R') f = 1;
          const legMs = (li === 0 ? 90 : 0) + leg.n * STEP_MS;
          const g = { pos: leg.end, ms: legMs, face: f };
          ghostTimers.current.push(window.setTimeout(() => setGhost(g), t));
          t += legMs;
        }
        at = t + 160;
        pos = r.to;
        mask = r.mask;
      }
      ghostTimers.current.push(
        window.setTimeout(() => setGhost(null), at + 500)
      );
    },
    [lv]
  );

  const tip = useMemo(() => {
    if (!lv || !run || view !== 'play') return '';
    if (hintArmed)
      return 'Tap Hint again to see one slide. A hinted run loses a star and ranks after clean runs.';
    if (hint) return `Hint: slide ${DIR_WORD[hint]}. Hinted runs lose a star.`;
    if (run.moves.length === 0 && /[\^>v<]/.test(lv.cells))
      return 'Rocks, edges and snow drifts stop you. Midweek twist: a current arrow turns you its way and you keep sliding.';
    if (run.moves.length === 0 && lv.cracks?.length)
      return 'Rocks, edges and snow drifts stop you. Weekend twist: a cracked tile breaks once you slide off it, then blocks like a rock.';
    if (run.moves.length === 0)
      return 'Swipe or use the arrows. The seal keeps sliding until a rock, a snow drift or the edge stops it.';
    if (isWin(lv, run.pos, run.mask) && !busy) return '';
    const left = lv.fish.length - countBits(shownMask & full);
    const broke = shownMask >> lv.fish.length;
    if (broke && run.moves.length < 5 && !busy)
      return 'Crack! That ice is gone now and blocks like a rock. Weekend floes are about the order.';
    if (left > 0 && run.moves.length < 3)
      return `Catch every fish to melt the snow door on the den. ${left} to go.`;
    if (left === 0 && !busy)
      return 'The den is open. Stop inside it to finish.';
    if (run.moves.length > lv.par + 4 && !hinted)
      return 'Lost? Restart is free, or tap Hint for one nudge.';
    if (busy) return 'Wheee...';
    if (left > 0) return `${left} fish to go, then the den.`;
    return '';
  }, [lv, run, view, hint, busy, shownMask, hinted, full, hintArmed]);

  const openArchive = async () => {
    setSheet('archive');
    try {
      if (!archive) setArchive(await getJSON<ArchiveResponse>('/api/archive'));
      if (!customs) setCustoms(await getJSON<CustomsResponse>('/api/customs'));
    } catch {
      showToast('Could not load past floes');
    }
  };

  const me: Me | null = data?.me ?? null;
  const solvedMoves = me?.moves ?? lastMoves ?? run?.moves.length ?? 0;
  const myStars = me?.stars ?? (lv ? starsFor(solvedMoves, lv.par, hinted) : 1);

  const shareText = () => {
    if (!data || !lv) return '';
    const streak = me?.streak ?? 0;
    const name =
      data.kind === 'custom'
        ? `"${data.title}" (a community floe)`
        : `Floe #${data.no}`;
    return `${name}: ${solvedMoves} slides (par ${lv.par}) ${starStr(myStars)}${me?.hinted ? ' with hints' : ''}${streak > 1 && data.isToday ? ` · ${streak}-day streak` : ''}`;
  };

  const postComment = async () => {
    if (!data) return;
    setPosting(true);
    try {
      await postJSON('/api/comment', {
        day: data.day,
        message: msg,
      });
      setData((d) =>
        d && d.me ? { ...d, me: { ...d.me, commented: true } } : d
      );
      setSheet(null);
      setMsg('');
      showToast(
        msg.trim() ? 'Posted to the thread' : 'Added to the score thread'
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not comment');
    } finally {
      setPosting(false);
    }
  };

  const joinSub = async () => {
    try {
      await postJSON('/api/subscribe', {});
      setData((d) =>
        d && d.me ? { ...d, me: { ...d.me, subscribed: true } } : d
      );
      showToast(`Joined r/${data?.subreddit}. See you on tomorrow's ice.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not join');
    }
  };

  const flair = async () => {
    if (!data) return;
    try {
      const r = await postJSON<{ me: Me }>('/api/flair', { day: data.day });
      setData((d) => (d ? { ...d, me: r.me } : d));
      showToast('Your streak now shows next to your name here');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not set flair');
    }
  };

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  const watches: Watch[] = useMemo(() => {
    if (!lv || !data) return [];
    const out: Watch[] = [];
    const mine = me?.route || run?.moves || '';
    if (mine) out.push({ key: 'me', label: 'You', route: mine });
    for (const b of result?.board ?? []) {
      if (out.length >= 5) break;
      if (b.user === data.username || !b.route) continue;
      out.push({ key: b.user, label: `u/${b.user}`, route: b.route });
    }
    const par = solve(lv)?.solution.join('');
    if (par)
      out.push({ key: 'par', label: `Par line (${lv.par})`, route: par });
    return out;
  }, [lv, data, me, run, result]);

  if (error)
    return (
      <div className="screen center">
        <p className="muted">{error}</p>
        <button className="btn primary" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  if (!data || !lv || !run)
    return (
      <div className="screen center">
        <div className="loader" aria-label="Loading" />
      </div>
    );

  const stats = result?.stats ?? data.stats;
  const fishLeft = lv.fish.length - countBits(shownMask & full);
  const sameCount = stats.hist[String(solvedMoves)] ?? 0;
  const pctPar = stats.solvers
    ? Math.round((stats.atPar / stats.solvers) * 100)
    : 0;
  const first = result?.first ?? {};
  const firstTotal = Object.values(first).reduce((a, b) => a + b, 0);
  const topFirst = Object.entries(first).sort((a, b) => b[1] - a[1])[0];
  const tomorrow = addDays(data.today, 1);
  const watched = watches.find((w) => w.key === watching);
  const routeCells =
    view === 'results' && watched
      ? (replay(lv, watched.route)?.trail ?? null)
      : null;
  const routeStops: number[] = [];
  if (routeCells && watched) {
    let p = lv.start;
    let m = 0;
    for (const ch of watched.route) {
      const r = slide(lv, p, ch as Dir, m);
      if (!r.moved) break;
      routeStops.push(r.to);
      p = r.to;
      m = r.mask;
    }
  }

  return (
    <div className={`screen game ${view}`}>
      <header className="top">
        <div className="title">
          <span className="logo">
            floe
            <i className="dot" />
          </span>
          <span className="sub">
            {data.kind === 'custom'
              ? `"${data.title}" by u/${data.author}`
              : `#${data.no} · ${prettyDay(data.day).split(',')[0]} · ${TIER_NAMES[lv.tier]} ice`}
          </span>
        </div>
        <div className="top-right">
          <button
            className="icon"
            aria-label={muted ? 'Sound off' : 'Sound on'}
            onClick={toggleMute}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          {view === 'play' ? (
            <div className="counter" aria-live="polite">
              <b>{run.moves.length}</b>
              <span>/ par {lv.par}</span>
            </div>
          ) : (
            <button className="chip" onClick={() => void openArchive()}>
              Past floes
            </button>
          )}
        </div>
      </header>

      {view === 'play' && (
        <div className="hud">
          <div className="fishbar" aria-label={`${fishLeft} fish left`}>
            <span className="hudlab">Fish</span>
            {lv.fish.map((_, i) => (
              <span key={i} className={shownMask & (1 << i) ? 'f on' : 'f'} />
            ))}
            <span className="arrowto">→</span>
            <span className={`denpip${(shownMask & full) === full ? ' on' : ''}`} />
            <span className="hudlab">
              {(shownMask & full) === full ? 'Den open' : 'Den'}
            </span>
          </div>
          {practice && (
            <span className="badge">practice run, score already saved</span>
          )}
          {!data.isToday && !practice && data.kind === 'daily' && (
            <span className="badge">archive: no streak</span>
          )}
          {data.kind === 'custom' && !practice && (
            <span className="badge">community floe</span>
          )}
        </div>
      )}

      {view === 'carve' ? (
        <Carve onClose={() => setView(me?.solved ? 'results' : 'play')} />
      ) : (
        <div className="body">
          <div
            className={`stage${bump ? ` bump-${bump}` : ''}`}
            onPointerDown={onTouchStart}
            onPointerUp={onTouchEnd}
          >
            <Board
              level={lv}
              pos={seg?.pos ?? run.pos}
              mask={shownMask}
              quietMask={quietMask}
              trail={view === 'play' ? run.trail : []}
              slideMs={seg?.ms ?? slideMs}
              face={face}
              mood={mood}
              hint={hint}
              ghosts={
                view === 'play' &&
                run.moves.length === 0 &&
                (me?.played ?? 0) < 2
              }
              heat={
                view === 'results' && showHeat ? (result?.heat ?? null) : null
              }
              route={routeCells}
              stops={routeStops}
              ghost={ghost}
              hideSeal={!!ghost}
              tucked={view === 'results' && run.pos === lv.den}
            />
          </div>

          {view === 'play' ? (
            <>
              <Tip text={tip} />
              <div className="controls">
                <button
                  className="btn ghost small"
                  onClick={restart}
                  disabled={run.moves.length === 0}
                >
                  Restart
                </button>
                <div className="pad">
                  <button
                    aria-label="Slide up"
                    className="arrow up"
                    onClick={() => move('U')}
                  />
                  <button
                    aria-label="Slide left"
                    className="arrow left"
                    onClick={() => move('L')}
                  />
                  <button
                    aria-label="Slide down"
                    className="arrow down"
                    onClick={() => move('D')}
                  />
                  <button
                    aria-label="Slide right"
                    className="arrow right"
                    onClick={() => move('R')}
                  />
                </div>
                <button
                  className="btn ghost small"
                  onClick={() => void askHint()}
                  disabled={busy}
                >
                  {hintArmed ? 'Sure? −1★' : hints ? `Hint (used ${hints})` : 'Hint'}
                </button>
              </div>
            </>
          ) : (
            <div className="result">
              <div className="score">
                <div>
                  <div className="big">
                    {solvedMoves} <small>slides</small>
                  </div>
                  <div className="muted">
                    par {lv.par} ·{' '}
                    <span className="stars">{starStr(myStars)}</span>
                    {me?.hinted ? ' · hints used' : ''}
                  </div>
                </div>
                {me && me.streak > 0 && (
                  <div className="streak">
                    <b>{me.streak}</b>
                    <span>day streak</span>
                  </div>
                )}
              </div>
              <p className="line">
                {solvedMoves <= lv.par
                  ? me?.hinted || hinted
                    ? 'Par line, with a hint (one star off). '
                    : 'You found the par line. '
                  : `${solvedMoves - lv.par} over par. `}
                {stats.solvers >= 3
                  ? `${pctPar}% of ${stats.solvers} solvers did${sameCount > 1 ? `; ${sameCount - 1} other${sameCount > 2 ? 's' : ''} also took ${solvedMoves}.` : '.'}`
                  : stats.solvers === 2
                    ? 'One other player has crossed this floe so far.'
                    : 'You are the first one across. Your route starts the chart.'}
              </p>
              {stats.solvers >= 3 && (
                <Histogram hist={stats.hist} par={lv.par} mine={solvedMoves} />
              )}
              <div className="actions">
                {me && !me.commented && data.postId && (
                  <button
                    className="btn primary"
                    onClick={() => setSheet('comment')}
                  >
                    Comment my score
                  </button>
                )}
                {me && !me.subscribed && (
                  <button className="btn" onClick={() => void joinSub()}>
                    Join r/{data.subreddit}
                  </button>
                )}
              </div>
              <div className="tomorrow">
                <svg
                  className="mini-seal"
                  viewBox="-50 -40 100 80"
                  aria-hidden="true"
                >
                  <Seal face={1} mood="idle" />
                </svg>
                <span>
                  Next floe in <b>{fmtCountdown(msToMidnightUTC())}</b>:{' '}
                  {prettyDay(tomorrow).split(',')[0]},{' '}
                  {TIER_NAMES[tierForDay(tomorrow)]} ice
                </span>
              </div>

              <div className="more" role="tablist" aria-label="More from today">
                {(
                  [
                    ['routes', 'Routes'],
                    ['board', 'Board'],
                    ['make', 'Make one'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={moreTab === id}
                    className={moreTab === id ? 'on' : ''}
                    onClick={() => setMoreTab(moreTab === id ? null : id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {moreTab === 'routes' && (
                <div className="card">
                  <div className="watch-head">
                    <b>Watch a route</b>
                    <button
                      className="link"
                      onClick={() => setShowHeat((v) => !v)}
                    >
                      {showHeat ? 'Hide' : 'Show'} everyone&apos;s tracks
                    </button>
                  </div>
                  <div className="chips">
                    {watches.map((w) => (
                      <button
                        key={w.key}
                        className={`chip sm${watching === w.key ? ' on' : ''}`}
                        onClick={() => playGhost(w)}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                  {topFirst && firstTotal > 2 && (
                    <p className="muted small">
                      {Math.round((topFirst[1] / firstTotal) * 100)}% of solvers
                      opened by sliding {DIR_WORD[topFirst[0]]}.
                    </p>
                  )}
                </div>
              )}
              {moreTab === 'board' && (
                <div className="card">
                  <ol className="lb dark">
                    {(result?.board ?? []).slice(0, 5).map((b, i) => (
                      <li
                        key={b.user}
                        className={b.user === data.username ? 'me' : ''}
                      >
                        <span className="rk">{i + 1}</span>
                        <span className="nm">u/{b.user}</span>
                        <span className="mv">
                          {b.moves}
                          {b.moves <= lv.par ? '★' : ''}
                        </span>
                        <span className="tm">{fmtSecs(b.secs)}</span>
                      </li>
                    ))}
                  </ol>
                  {me && (
                    <p className="muted small">
                      You have crossed {me.played} floe
                      {me.played === 1 ? '' : 's'}, {me.pars} at par. Best
                      streak {me.maxStreak}.
                    </p>
                  )}
                  <div className="card-actions">
                    <button className="btn small" onClick={() => setSheet('board')}>
                      Full board
                    </button>
                    {me && !me.flair && me.streak > 0 && (
                      <button className="btn small" onClick={() => void flair()}>
                        Streak as flair
                      </button>
                    )}
                  </div>
                </div>
              )}
              {moreTab === 'make' && (
                <div className="card">
                  <p className="small">
                    Build your own floe with rocks, snow, fish and cracked ice.
                    The solver checks it as you go, and it gets its own post,
                    board and score thread.
                  </p>
                  <div className="card-actions">
                    <button
                      className="btn small primary"
                      onClick={() => setView('carve')}
                    >
                      Carve a floe
                    </button>
                    <button
                      className="btn small"
                      onClick={() => {
                        restart();
                        setPractice(true);
                        setView('play');
                      }}
                    >
                      Replay this one
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {demo && view === 'play' && run.moves.length === 0 && ((me?.played ?? 0) === 0 || location.search.includes('demo')) && (
        <Demo
          onDone={() => {
            setDemo(false);
            try {
              localStorage.setItem('floe-demo', '1');
            } catch {
              // storage can be blocked; the demo just shows again next time
            }
          }}
        />
      )}

      {sheet && (
        <div className="sheet-bg" onClick={() => setSheet(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            {sheet === 'comment' && (
              <>
                <h3>Comment my score</h3>
                <div className="preview">{shareText()}</div>
                <textarea
                  placeholder="Add a note about your route (optional). With a note it becomes a regular comment; without one it goes in the score thread."
                  value={msg}
                  maxLength={500}
                  onChange={(e) => setMsg(e.target.value)}
                />
                <p className="muted small">
                  Posted from your account. You can delete it any time.
                </p>
                <div className="actions">
                  <button className="btn" onClick={() => setSheet(null)}>
                    Cancel
                  </button>
                  <button
                    className="btn primary"
                    disabled={posting}
                    onClick={() => void postComment()}
                  >
                    {posting ? 'Posting...' : 'Post comment'}
                  </button>
                </div>
              </>
            )}
            {sheet === 'board' && (
              <>
                <h3>Floe #{data.no} board</h3>
                {(result?.board ?? []).length === 0 && (
                  <p className="muted">Nobody has finished yet.</p>
                )}
                <ol className="lb">
                  {(result?.board ?? []).map((b, i) => (
                    <li
                      key={b.user}
                      className={b.user === data.username ? 'me' : ''}
                    >
                      <span className="rk">{i + 1}</span>
                      <span className="nm">u/{b.user}</span>
                      <span className="mv">
                        {b.moves}
                        {b.moves <= lv.par ? '★' : ''}
                        {b.hinted ? ' · hint' : ''}
                      </span>
                      <span className="tm">{fmtSecs(b.secs)}</span>
                    </li>
                  ))}
                </ol>
                <p className="muted small">
                  Fewest slides wins. Time only breaks ties. Hinted runs sort
                  after clean ones.
                </p>
              </>
            )}
            {sheet === 'archive' && (
              <>
                <h3>More floes</h3>
                <div className="tabs">
                  <button
                    className={archTab === 'daily' ? 'on' : ''}
                    onClick={() => setArchTab('daily')}
                  >
                    Daily
                  </button>
                  <button
                    className={archTab === 'community' ? 'on' : ''}
                    onClick={() => setArchTab('community')}
                  >
                    Community made
                  </button>
                </div>
                {archTab === 'community' ? (
                  <>
                    <ul className="arch">
                      {customs?.floes.map((c) => (
                        <li key={c.key}>
                          <button
                            className={c.key === data.day ? 'cur' : ''}
                            onClick={() => void load(c.key)}
                          >
                            <span className="no">par {c.par}</span>
                            <span className="dd">
                              {c.title}
                              <small> by u/{c.author}</small>
                            </span>
                            <span className="tier">{c.solvers} solved</span>
                            <span className="st">play</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {customs && customs.floes.length === 0 && (
                      <p className="muted">
                        No community floes yet. Be the first to carve one.
                      </p>
                    )}
                    <button
                      className="btn primary wide"
                      onClick={() => {
                        setSheet(null);
                        setView('carve');
                      }}
                    >
                      Carve your own floe
                    </button>
                  </>
                ) : (
                  <>
                    <p className="muted small">
                      Calm on Monday, a blizzard by Sunday. Past days go on
                      their own board but never touch your streak.
                    </p>
                    {!archive && <div className="loader" />}
                    <ul className="arch">
                      {archive?.days.map((a) => (
                        <li key={a.day}>
                          <button
                            className={a.day === data.day ? 'cur' : ''}
                            onClick={() => void load(a.day)}
                          >
                            <span className="no">#{a.no}</span>
                            <span className="dd">{prettyDay(a.day)}</span>
                            <span className="tier">{TIER_NAMES[a.tier]}</span>
                            <span className="st">
                              {a.solved
                                ? `${a.moves}/${a.par}`
                                : `par ${a.par}`}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
