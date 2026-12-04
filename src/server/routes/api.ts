import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { ArchiveResponse, CarveRequest, CustomsResponse, DayResponse, ErrorResponse, ResultsResponse, SolveRequest, SolveResponse } from '../../shared/api';
import { addDays, puzzleNo, replay, solve, todayUTC } from '../../shared/floe';
import {
  commentScore, dayForPost, enableFlair, getBoard, getHeat, getLevel, getMe, getStats,
  listDays, UserError, hubPostId, markPlaying, markOpened, markHinted, postForDay, recordSolve, solvedMap, getFirstMoves, markSubscribed,
  createCustom, customMeta, isCustomKey, listCustoms,
} from '../core/store';

export const api = new Hono();

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const okKey = (k: unknown): k is string => typeof k === 'string' && ((DAY_RE.test(k) && k <= todayUTC()) || isCustomKey(k));
const err = (message: string) => ({ status: 'error', message }) as ErrorResponse;

async function resolveDay(q: string | undefined) {
  const today = todayUTC();
  if (q && DAY_RE.test(q) && q <= today && q >= '2026-12-01') return q;
  if (q && isCustomKey(q)) return q;
  const fromPost = await dayForPost(context.postId);
  return fromPost ?? today;
}

const nextReset = () => {
  const d = new Date();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - Date.now();
};

api.get('/day', async (c) => {
  try {
    const day = await resolveDay(c.req.query('day'));
    const username = (await reddit.getCurrentUsername()) ?? null;
    const [level, stats, me, postId] = await Promise.all([
      getLevel(day),
      getStats(day),
      username ? getMe(username, day) : Promise.resolve(null),
      postForDay(day),
    ]);
    if (username && !me?.solved) await markOpened(day, username).catch(() => undefined);
    const today = todayUTC();
    const meta = await customMeta(day);
    const hub = await hubPostId();
    const shownPost = hub && context.postId === hub ? hub : postId;
    return c.json<DayResponse>({
      day, no: meta ? 0 : puzzleNo(day), today, isToday: day === today, level, me, username, stats,
      postId: shownPost, subreddit: context.subredditName ?? '', nextResetMs: nextReset(),
      kind: meta ? 'custom' : 'daily', author: meta?.author, title: meta?.title,
    });
  } catch (e) {
    console.error('day failed', e);
    return c.json(err('Could not load the ice. Try again.'), 500);
  }
});

api.post('/start', async (c) => {
  const { day } = await c.req.json<{ day: string }>();
  const username = await reddit.getCurrentUsername();
  if (username && okKey(day)) await markPlaying(day, username);
  return c.json({ ok: true });
});

api.post('/hint', async (c) => {
  const { day, moves } = await c.req.json<{ day: string; moves: string }>();
  if (!okKey(day) || typeof moves !== 'string' || moves.length > 200) return c.json(err('Bad request'), 400);
  const lv = await getLevel(day);
  const r = replay(lv, moves);
  if (!r) return c.json(err('Bad moves'), 400);
  const s = solve({ ...lv, start: r.pos }, r.mask);
  const username = await reddit.getCurrentUsername();
  if (username) await markHinted(day, username);
  return c.json({ dir: s?.solution[0] ?? null });
});

api.post('/solve', async (c) => {
  const body = await c.req.json<SolveRequest>();
  const username = await reddit.getCurrentUsername();
  if (!okKey(body.day)) return c.json(err('Unknown day'), 400);
  if (typeof body.moves !== 'string' || body.moves.length > 200) return c.json(err('Bad moves'), 400);
  const lv = await getLevel(body.day);
  if (!username) {
    // logged out: verify and show community results, but nothing is saved
    const [stats, heat, b, first] = await Promise.all([getStats(body.day), getHeat(body.day, lv), getBoard(body.day, null), getFirstMoves(body.day)]);
    return c.json<SolveResponse>({
      ok: true, official: false, moves: body.moves.length, par: lv.par, stars: 0,
      me: { solved: false, streak: 0, maxStreak: 0, played: 0, pars: 0 }, stats, heat, board: b.board, rank: null, first,
    });
  }
  const r = await recordSolve(body.day, username, body.moves, Number(body.secs) || 0, !!body.hinted);
  if ('error' in r) return c.json(err(r.error), 400);
  const [me, stats, heat, b, first] = await Promise.all([
    getMe(username, body.day), getStats(body.day), getHeat(body.day, lv), getBoard(body.day, username), getFirstMoves(body.day),
  ]);
  return c.json<SolveResponse>({
    ok: true, official: r.official, moves: r.moves, par: r.par, stars: me.stars ?? 1,
    me, stats, heat, board: b.board, rank: b.rank, first,
  });
});

api.get('/results', async (c) => {
  const day = await resolveDay(c.req.query('day'));
  const username = (await reddit.getCurrentUsername()) ?? null;
  const lv = await getLevel(day);
  const [stats, heat, b, first] = await Promise.all([getStats(day), getHeat(day, lv), getBoard(day, username), getFirstMoves(day)]);
  return c.json<ResultsResponse>({ stats, heat, board: b.board, rank: b.rank, first });
});

api.post('/comment', async (c) => {
  const { day, message } = await c.req.json<{ day: string; message: string }>();
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(err('Log in to comment'), 401);
  if (!okKey(day)) return c.json(err('Unknown day'), 400);
  try {
    await commentScore(day, username, String(message ?? ''), context.postId);
    return c.json({ ok: true });
  } catch (e) {
    if (e instanceof UserError) return c.json(err(e.message), 400);
    console.error('comment failed', e);
    return c.json(err('Could not post the comment.'), 500);
  }
});

api.post('/flair', async (c) => {
  const { day } = await c.req.json<{ day: string }>();
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(err('Log in first'), 401);
  try {
    const me = await enableFlair(username, DAY_RE.test(day) ? day : todayUTC());
    return c.json({ ok: true, me });
  } catch (e) {
    console.error('flair failed', e);
    return c.json(err('Could not set flair here.'), 500);
  }
});

api.post('/subscribe', async (c) => {
  try {
    await reddit.subscribeToCurrentSubreddit();
    const username = await reddit.getCurrentUsername();
    if (username) await markSubscribed(username);
    return c.json({ ok: true });
  } catch (e) {
    console.error('subscribe failed', e);
    return c.json(err('Could not join right now.'), 500);
  }
});

api.get('/archive', async (c) => {
  const username = await reddit.getCurrentUsername();
  const today = todayUTC();
  const posted = await listDays();
  const set = new Set(posted.map((p) => p.member));
  // always offer the last 14 days, even before posts existed
  for (let i = 0; i < 14; i++) {
    const d = addDays(today, -i);
    if (d >= '2026-12-01') set.add(d);
  }
  const days = [...set].filter((d) => d <= today).sort().reverse().slice(0, 30);
  const solved = username ? await solvedMap(username, days) : {};
  const out: ArchiveResponse = { days: [] };
  for (const d of days) {
    const lv = await getLevel(d);
    const pid = await postForDay(d);
    out.days.push({ day: d, no: puzzleNo(d), par: lv.par, tier: lv.tier, solved: d in solved, moves: solved[d], postId: pid ?? undefined });
  }
  return c.json(out);
});

api.get('/customs', async (c) => {
  return c.json<CustomsResponse>({ floes: await listCustoms() });
});

api.post('/carve', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(err('Log in to post a floe'), 401);
  const body = await c.req.json<CarveRequest>();
  try {
    const r = await createCustom(username, body);
    if ('error' in r) return c.json(err(r.error), 400);
    return c.json({ ok: true, ...r });
  } catch (e) {
    console.error('carve failed', e);
    return c.json(err('Could not post your floe.'), 500);
  }
});
