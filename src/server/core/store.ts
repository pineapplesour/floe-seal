import { redis, reddit, context } from '@devvit/web/server';
import { generate, puzzleNo, prettyDay, todayUTC, replay, stars, addDays, solve, TIER_NAMES, W, H } from '../../shared/floe';
import type { Level } from '../../shared/floe';
import type { BoardRow, Me, Stats } from '../../shared/api';

const V = 'v2:';
const k = {
  level: (d: string) => `${V}lv:${d}`,
  post: (d: string) => `${V}post:${d}`,
  postDay: (p: string) => `${V}postday:${p}`,
  res: (d: string) => `${V}res:${d}`, // hash user -> json
  hist: (d: string) => `${V}hist:${d}`, // hash moves -> count
  heat: (d: string) => `${V}heat:${d}`, // hash cell -> count
  lb: (d: string) => `${V}lb:${d}`, // zset user -> moves*100000 + secs
  plays: (d: string) => `${V}plays:${d}`, // hash user -> 1 (opened & moved)
  pin: (d: string) => `${V}pin:${d}`, // stickied score thread comment id
  user: (u: string) => `${V}user:${u}`,
  first: (d: string) => `${V}first:${d}`,
  commented: (d: string) => `${V}cm:${d}`,
  days: `${V}days`, // zset day -> puzzleNo
  custom: (id: string) => `${V}custom:${id}`, // json {level, author, title, at}
  customs: `${V}customs`, // zset key -> created ms
  carved: (u: string, d: string) => `${V}carved:${u}:${d}`,
  hinted: (d: string) => `${V}hinted:${d}`, // hash user -> 1 (asked the server for a hint)
  opened: (d: string) => `${V}opened:${d}`, // hash user -> first open ms (timer fallback)
  hub: `${V}hub`, // id of the pinned post that always shows today's floe
};

export async function hubPostId() {
  return (await redis.get(k.hub)) ?? null;
}

// One pinned post that always opens the current floe, so a link to it never goes stale.
export async function createHubPost() {
  const existing = await hubPostId();
  if (existing) return { id: existing, created: false };
  const post = await reddit.submitCustomPost({
    title: "Play today's Floe (this post always opens the current puzzle)",
    entry: 'default',
    postData: { hub: true },
    textFallback: { text: "Floe, the daily ice puzzle. Open this post on new Reddit or the app to play today's floe." },
  });
  await redis.set(k.hub, post.id);
  try {
    await post.sticky(1);
  } catch (e) {
    console.error('sticky failed', e);
  }
  return { id: post.id, created: true };
}

export async function markOpened(day: string, username: string) {
  await redis.hSetNX(k.opened(day), username, String(Date.now()));
}

export async function markHinted(day: string, username: string) {
  await redis.hSet(k.hinted(day), { [username]: '1' });
}

export const isCustomKey = (key: string) => /^c[a-z0-9]{8}$/.test(key);
export type CustomMeta = { author: string; title: string; at: number };

export async function customMeta(key: string): Promise<CustomMeta | null> {
  if (!isCustomKey(key)) return null;
  const raw = await redis.get(k.custom(key));
  if (!raw) return null;
  const j = JSON.parse(raw) as { author: string; title: string; at: number };
  return { author: j.author, title: j.title, at: j.at };
}

export async function getLevel(day: string): Promise<Level> {
  if (isCustomKey(day)) {
    const raw = await redis.get(k.custom(day));
    if (!raw) throw new Error('Unknown community floe');
    return (JSON.parse(raw) as { level: Level }).level;
  }
  const cached = await redis.get(k.level(day));
  if (cached) return JSON.parse(cached) as Level;
  const lv = generate(day);
  await redis.set(k.level(day), JSON.stringify(lv));
  return lv;
}

export async function dayForPost(postId: string | undefined): Promise<string | null> {
  if (!postId) return null;
  const d = await redis.get(k.postDay(postId));
  return d ?? null;
}

export async function postForDay(day: string) {
  return (await redis.get(k.post(day))) ?? null;
}

export async function createDailyPost(day = todayUTC()) {
  const existing = await redis.get(k.post(day));
  if (existing) return { id: existing, created: false };
  const lv = await getLevel(day);
  const no = puzzleNo(day);
  const post = await reddit.submitCustomPost({
    title: `Floe #${no} · ${prettyDay(day)} · ${TIER_NAMES[lv.tier]} ice, par ${lv.par}`,
    entry: 'default',
    postData: { day, no },
    textFallback: { text: `Floe #${no}: today's ice puzzle. Open this post on new Reddit or the app to play.` },
  });
  await redis.set(k.post(day), post.id);
  await redis.set(k.postDay(post.id), day);
  await redis.zAdd(k.days, { member: day, score: no });
  try {
    const c = await reddit.submitComment({
      id: post.id,
      text: `Score thread for Floe #${no}. Finished? Use "Comment my score" in the game and your result lands here as a reply, so the main thread stays free for talk about routes and near misses.`,
      runAs: 'APP',
    });
    await c.distinguish(true);
    await redis.set(k.pin(day), c.id);
  } catch (e) {
    console.error('pin comment failed', e);
  }
  return { id: post.id, created: true };
}

export async function getMe(username: string, day: string): Promise<Me> {
  const [u, r, cm] = await Promise.all([
    redis.hGetAll(k.user(username)),
    redis.hGet(k.res(day), username),
    redis.hGet(k.commented(day), username),
  ]);
  const res = r ? (JSON.parse(r) as { moves: number; hinted: boolean; par: number; route?: string }) : null;
  // streak is broken if the last solved day is older than yesterday
  let streak = Number(u.streak ?? 0);
  const last = u.last;
  const today = todayUTC();
  if (last && last !== today && last !== addDays(today, -1)) {
    streak = 0;
    // a lapsed streak should not keep showing as flair: reset it once
    if (u.flair === '1' && u.streak !== '0') {
      await redis.hSet(k.user(username), { streak: '0' });
      await setStreakFlair(username, 0).catch(() => undefined);
    }
  }
  return {
    solved: !!res,
    moves: res?.moves,
    stars: res ? stars(res.moves, res.par, res.hinted) : undefined,
    route: res?.route,
    subscribed: u.sub === '1',
    hinted: res?.hinted,
    streak,
    maxStreak: Number(u.max ?? 0),
    played: Number(u.played ?? 0),
    pars: Number(u.pars ?? 0),
    commented: !!cm,
    flair: u.flair === '1',
  };
}

export async function getStats(day: string): Promise<Stats> {
  const [hist, players] = await Promise.all([redis.hGetAll(k.hist(day)), redis.hLen(k.plays(day))]);
  const lv = await getLevel(day);
  let solvers = 0;
  let atPar = 0;
  for (const [m, c] of Object.entries(hist)) {
    solvers += Number(c);
    if (Number(m) <= lv.par) atPar += Number(c);
  }
  const h: Record<string, number> = {};
  for (const [m, c] of Object.entries(hist)) h[m] = Number(c);
  return { players: Math.max(players, solvers), solvers, atPar, hist: h };
}

export async function getHeat(day: string, lv: Level) {
  const h = await redis.hGetAll(k.heat(day));
  const out = new Array<number>(lv.w * lv.h).fill(0);
  for (const [cell, c] of Object.entries(h)) out[Number(cell)] = Number(c);
  return out;
}

export async function getBoard(day: string, username: string | null) {
  const top = await redis.zRange(k.lb(day), 0, 9, { by: 'rank' });
  const rows: BoardRow[] = [];
  const raw = top.length ? await redis.hMGet(k.res(day), top.map((t) => t.member)) : [];
  top.forEach((t, i) => {
    const r = raw[i] ? (JSON.parse(raw[i]!) as { moves: number; secs: number; hinted: boolean; route?: string }) : null;
    rows.push({ user: t.member, moves: r?.moves ?? Math.floor(t.score / 100000), secs: r?.secs ?? t.score % 100000, hinted: !!r?.hinted, route: r?.route ?? '' });
  });
  let rank: number | null = null;
  if (username) {
    const zr = await redis.zRank(k.lb(day), username);
    rank = zr === undefined ? null : zr + 1;
  }
  return { board: rows, rank };
}

// the clock starts on the server at the first slide, so times cannot be faked
export async function markPlaying(day: string, username: string) {
  await redis.hSetNX(k.plays(day), username, String(Date.now()));
}

export async function recordSolve(
  day: string,
  username: string,
  moves: string,
  secs: number,
  hinted: boolean
): Promise<{ official: boolean; moves: number; par: number } | { error: string }> {
  const lv = await getLevel(day);
  const r = replay(lv, moves);
  if (!r || !r.won) return { error: 'That route does not finish the puzzle.' };
  const n = moves.length;
  // hints are tracked on the server; the client flag can only add a penalty
  if ((await redis.hGet(k.hinted(day), username)) === '1') hinted = true;
  // the clock starts on the first slide (/start). If that call never arrived,
  // fall back to the time since the post was opened, but never more than the
  // client's own count, so a tab left open does not cost hours
  const started = Number(await redis.hGet(k.plays(day), username));
  const opened = Number(await redis.hGet(k.opened(day), username));
  const serverSecs =
    started > 1e12
      ? (Date.now() - started) / 1000
      : opened > 1e12
        ? Math.min((Date.now() - opened) / 1000, Math.max(secs, moves.length))
        : secs;
  const s = Math.max(1, Math.min(99999, Math.round(serverSecs)));
  const first = await redis.hSetNX(k.res(day), username, JSON.stringify({ moves: n, secs: s, hinted, par: lv.par, route: moves }));
  if (!first) return { official: false, moves: n, par: lv.par };
  await redis.hSetNX(k.plays(day), username, '1');
  await redis.hIncrBy(k.hist(day), String(n), 1);
  // leaderboard: fewest slides, then fastest; hinted runs sort after clean ones
  await redis.zAdd(k.lb(day), { member: username, score: (hinted ? 50 : 0) * 100000 + n * 100000 + s });
  // the ice remembers: every tile a winning run crossed
  const seen = new Set(r.trail);
  for (const cell of seen) await redis.hIncrBy(k.heat(day), String(cell), 1);
  await redis.hIncrBy(k.first(day), moves[0]!, 1);
  // streaks count only today's puzzle; archive days never touch them
  if (day === todayUTC()) {
    const u = await redis.hGetAll(k.user(username));
    const last = u.last;
    let streak = Number(u.streak ?? 0);
    if (last === day) {
      // already counted
    } else if (last && last === addDays(day, -1)) streak += 1;
    else streak = 1;
    const max = Math.max(streak, Number(u.max ?? 0));
    await redis.hSet(k.user(username), { streak: String(streak), last: day, max: String(max) });
    if (u.flair === '1') await setStreakFlair(username, streak).catch(() => undefined);
  }
  await redis.hIncrBy(k.user(username), 'played', 1);
  if (n <= lv.par && !hinted) await redis.hIncrBy(k.user(username), 'pars', 1);
  return { official: true, moves: n, par: lv.par };
}

export async function setStreakFlair(username: string, streak: number) {
  const sub = context.subredditName;
  if (!sub) return;
  await reddit.setUserFlair({
    subredditName: sub,
    username,
    text: streak > 0 ? `❄ ${streak}-day floe streak` : '❄ floe walker',
    backgroundColor: '#1d4e89',
    textColor: 'light',
  });
}

export async function enableFlair(username: string, day: string) {
  await redis.hSet(k.user(username), { flair: '1' });
  const me = await getMe(username, day);
  await setStreakFlair(username, me.streak);
  return me;
}

export class UserError extends Error {}

// the score line is built here from the stored result, never from client text
export async function scoreLine(day: string, username: string) {
  const raw = await redis.hGet(k.res(day), username);
  if (!raw) throw new UserError('Finish the floe first');
  const r = JSON.parse(raw) as { moves: number; hinted: boolean; par: number };
  const meta = await customMeta(day);
  const name = meta ? `"${meta.title}" (a community floe)` : `Floe #${puzzleNo(day)}`;
  const st = stars(r.moves, r.par, r.hinted);
  let streak = 0;
  if (!meta && day === todayUTC()) streak = Number((await redis.hGet(k.user(username), 'streak')) ?? 0);
  return `${name}: ${r.moves} slides (par ${r.par}) ${'★'.repeat(st)}${'☆'.repeat(3 - st)}${r.hinted ? ' with hints' : ''}${streak > 1 ? ` · ${streak}-day streak` : ''}`;
}

export async function commentScore(day: string, username: string, message: string, fromPost?: string) {
  // on the always-today hub post, results are posted right there as top-level comments
  const hub = await hubPostId();
  const onHub = !!fromPost && fromPost === hub;
  const postId = onHub ? hub : await postForDay(day);
  if (!postId) throw new UserError('No post for this day');
  if ((await redis.hGet(k.commented(day), username)) === '1') throw new UserError('Your score is already in the thread');
  const text = await scoreLine(day, username);
  const pin = await redis.get(k.pin(day));
  const msg = message.trim().slice(0, 500);
  const body = msg ? `${text}\n\n${msg}` : text;
  const parent = onHub || msg || !pin ? postId : pin;
  await reddit.submitComment({ id: parent as `t3_${string}`, text: body, runAs: 'USER' });
  await redis.hSet(k.commented(day), { [username]: '1' });
}

export async function listDays() {
  return await redis.zRange(k.days, 0, -1, { by: 'rank' });
}

export async function solvedMap(username: string, days: string[]) {
  const out: Record<string, number> = {};
  for (const d of days) {
    const r = await redis.hGet(k.res(d), username);
    if (r) out[d] = (JSON.parse(r) as { moves: number }).moves;
  }
  return out;
}

export async function getFirstMoves(day: string) {
  const h = await redis.hGetAll(k.first(day));
  const out: Record<string, number> = {};
  for (const [d, c] of Object.entries(h)) out[d] = Number(c);
  return out;
}

export async function markSubscribed(username: string) {
  await redis.hSet(k.user(username), { sub: '1' });
}

const CELL_OK = /^[.#o^>v<]{63}$/;

export async function createCustom(
  username: string,
  spec: { cells: string; start: number; den: number; fish: number[]; cracks?: number[]; title: string }
): Promise<{ postId: string; key: string; par: number } | { error: string }> {
  const { cells, start, den, fish } = spec;
  if (typeof cells !== 'string' || !CELL_OK.test(cells)) return { error: 'Bad board' };
  const spots = [start, den, ...fish];
  if (!Array.isArray(fish) || fish.length < 1 || fish.length > 4) return { error: 'Place one to four fish' };
  if (spots.some((i) => !Number.isInteger(i) || i < 0 || i >= 63 || cells[i] !== '.')) return { error: 'Seal, den and fish need open ice' };
  if (new Set(spots).size !== spots.length) return { error: 'Two things share a tile' };
  const cracks = spec.cracks ?? [];
  if (!Array.isArray(cracks) || cracks.length > 4) return { error: 'Four cracks at most' };
  if (cracks.some((i) => !Number.isInteger(i) || i < 0 || i >= 63 || cells[i] !== '.' || spots.includes(i)))
    return { error: 'Cracks need open ice' };
  if (new Set(cracks).size !== cracks.length) return { error: 'Two cracks share a tile' };
  const level: Level = { w: W, h: H, cells, start, den, fish, par: 0, tier: 3 };
  if (cracks.length) level.cracks = cracks;
  const s = solve(level);
  if (!s) return { error: 'No way to finish this floe yet' };
  if (s.par < 3) return { error: 'Too easy: par must be at least 3' };
  const direct = solve({ ...level, fish: [] });
  if (direct && direct.par >= s.par) return { error: 'The fish are all on the easy path. Move one so it takes a detour.' };
  level.par = s.par;
  const today = todayUTC();
  const n = await redis.incrBy(k.carved(username, today), 1);
  await redis.expire(k.carved(username, today), 2 * 86400);
  if (n > 3) return { error: 'Three floes a day is the limit. Come back tomorrow.' };
  const id = 'c' + Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  // plain words only: no links, mentions or markdown in a post title
  const title =
    String(spec.title ?? '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\b[ur]\/\w+/gi, '')
      .replace(/[[\]()*_`~>#|\\<{}^]/g, '')
      .replace(/\p{Cc}/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || 'Untitled floe';
  await redis.set(k.custom(id), JSON.stringify({ level, author: username, title, at: Date.now() }));
  const post = await reddit.submitCustomPost({
    title: `Community floe: "${title}" by u/${username} · par ${s.par}`,
    entry: 'default',
    postData: { key: id },
    runAs: 'USER',
    userGeneratedContent: { text: `${title}. A floe carved by u/${username}, ${fish.length} fish, par ${s.par}.` },
    textFallback: { text: `A community-made Floe puzzle: ${title}. Open on new Reddit or the app to play.` },
  });
  await redis.set(k.post(id), post.id);
  await redis.set(k.postDay(post.id), id);
  await redis.zAdd(k.customs, { member: id, score: Date.now() });
  try {
    const c = await reddit.submitComment({
      id: post.id,
      text: `Score thread for "${title}". Results posted with "Comment my score" land here as replies.`,
      runAs: 'APP',
    });
    await c.distinguish(true);
    await redis.set(k.pin(id), c.id);
  } catch (e) {
    console.error('pin comment failed', e);
  }
  return { postId: post.id, key: id, par: s.par };
}

export async function listCustoms(limit = 20) {
  const rows = await redis.zRange(k.customs, 0, limit - 1, { by: 'rank', reverse: true });
  const out: { key: string; title: string; author: string; par: number; solvers: number; postId: string | null }[] = [];
  for (const r of rows) {
    const raw = await redis.get(k.custom(r.member));
    if (!raw) continue;
    const j = JSON.parse(raw) as { level: Level; author: string; title: string };
    const solvers = await redis.hLen(k.res(r.member));
    out.push({ key: r.member, title: j.title, author: j.author, par: j.level.par, solvers, postId: await postForDay(r.member) });
  }
  return out;
}
