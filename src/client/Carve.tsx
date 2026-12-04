import { useMemo, useState } from 'react';
import type { MouseEvent as RMouseEvent } from 'react';
import { showToast, navigateToPost } from '@devvit/web/client';
import { H, solve, W } from '../shared/floe';
import type { Level } from '../shared/floe';
import { Board } from './Board';
import { postJSON } from './net';

type Tool = 'rock' | 'snow' | 'crack' | 'current' | 'fish' | 'seal' | 'den' | 'ice';
const NEXT_CURRENT: Record<string, string> = { '.': '>', '>': 'v', v: '<', '<': '^', '^': '.' };
const TOOLS: { id: Tool; label: string }[] = [
  { id: 'rock', label: 'Rock' },
  { id: 'snow', label: 'Snow' },
  { id: 'crack', label: 'Crack' },
  { id: 'current', label: 'Current' },
  { id: 'fish', label: 'Fish' },
  { id: 'seal', label: 'Seal' },
  { id: 'den', label: 'Den' },
  { id: 'ice', label: 'Erase' },
];

// a solvable starting floe (par 8) to remix; it must be changed before posting
const STARTER_CELLS =
  '.#..#...#....#..#.#..#........##....#..oo........#........##...';
type Draft = {
  cells: string[];
  start: number;
  den: number;
  fish: number[];
  cracks: number[];
};
const STARTER = (): Draft => ({
  cells: [...STARTER_CELLS],
  start: 19,
  den: 60,
  fish: [44, 26, 47],
  cracks: [],
});

const edits = (s: Draft) => {
  const b = STARTER();
  let n = 0;
  s.cells.forEach((c, i) => (n += c !== b.cells[i] ? 1 : 0));
  if (s.start !== b.start) n++;
  if (s.den !== b.den) n++;
  n +=
    s.fish.filter((f) => !b.fish.includes(f)).length +
    b.fish.filter((f) => !s.fish.includes(f)).length +
    s.cracks.length;
  return n;
};

export const Carve = ({ onClose }: { onClose: () => void }) => {
  const [st, setSt] = useState(STARTER);
  const [tool, setTool] = useState<Tool>('rock');
  const [title, setTitle] = useState('');
  const [posting, setPosting] = useState(false);

  const level: Level = useMemo(
    () => ({
      w: W,
      h: H,
      cells: st.cells.join(''),
      start: st.start,
      den: st.den,
      fish: st.fish,
      cracks: st.cracks,
      par: 0,
      tier: 3,
    }),
    [st]
  );
  const result = useMemo(() => solve(level), [level]);
  const direct = useMemo(() => solve({ ...level, fish: [] }), [level]);

  const paint = (i: number) => {
    setSt((s) => {
      const cells = [...s.cells];
      let { start, den } = s;
      let fish = s.fish.filter((f) => f !== i);
      let cracks = s.cracks.filter((c) => c !== i);
      const occupied = i === start || i === den;
      if (tool === 'rock' || tool === 'snow') {
        if (occupied) return s;
        cells[i] =
          tool === 'rock'
            ? cells[i] === '#'
              ? '.'
              : '#'
            : cells[i] === 'o'
              ? '.'
              : 'o';
      } else if (tool === 'current') {
        if (occupied) return s;
        cells[i] = NEXT_CURRENT[cells[i]!] ?? '>';
      } else if (tool === 'crack') {
        if (occupied) return s;
        cells[i] = '.';
        fish = s.fish.filter((f) => f !== i);
        if (s.cracks.includes(i)) cracks = s.cracks.filter((c) => c !== i);
        else if (s.cracks.length >= 4) {
          showToast('Four cracks at most');
          return s;
        } else cracks = [...s.cracks, i];
      } else if (tool === 'ice') {
        if (occupied) return s;
        cells[i] = '.';
      } else if (tool === 'fish') {
        if (occupied) return s;
        cells[i] = '.';
        if (s.fish.includes(i)) fish = s.fish.filter((f) => f !== i);
        else if (s.fish.length >= 4) {
          showToast('Four fish at most');
          return s;
        } else fish = [...s.fish, i];
      } else if (tool === 'seal') {
        if (i === den) return s;
        cells[i] = '.';
        start = i;
      } else if (tool === 'den') {
        if (i === start) return s;
        cells[i] = '.';
        den = i;
      }
      return { cells, start, den, fish, cracks };
    });
  };

  const onBoardClick = (e: RMouseEvent<HTMLDivElement>) => {
    const svg = e.currentTarget.querySelector('svg');
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    // viewBox is (-24,-24, W*100+48, H*100+48) with uniform scaling
    const vbw = W * 100 + 48;
    const vbh = H * 100 + 48;
    const scale = Math.min(r.width / vbw, r.height / vbh);
    const ox = r.left + (r.width - vbw * scale) / 2;
    const oy = r.top + (r.height - vbh * scale) / 2;
    const x = Math.floor(((e.clientX - ox) / scale - 24) / 100);
    const y = Math.floor(((e.clientY - oy) / scale - 24) / 100);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    paint(y * W + x);
  };

  const post = async () => {
    if (!result || result.par < 3) return;
    setPosting(true);
    try {
      const r = await postJSON<{ postId: `t3_${string}`; par: number }>(
        '/api/carve',
        {
          cells: level.cells,
          start: level.start,
          den: level.den,
          fish: level.fish,
          cracks: level.cracks,
          title,
        }
      );
      showToast(`Posted. Par ${r.par}. Let's see who finds it.`);
      navigateToPost(r.postId);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not post');
    } finally {
      setPosting(false);
    }
  };

  const changed = edits(st);
  const status =
    changed < 3
      ? {
          ok: false,
          text: `This is a sample floe. Change ${3 - changed} more tile${3 - changed === 1 ? '' : 's'} to make it yours.`,
        }
      : !result
        ? {
            ok: false,
            text: 'No way to finish yet. Every fish and the den must be reachable.',
          }
        : result.par < 3
          ? {
              ok: false,
              text: `Par ${result.par} is too easy. Add rocks to make it at least 3.`,
            }
          : direct && direct.par >= result.par
            ? {
                ok: false,
                text: 'Every fish sits on the easy path. Move one so it takes a detour.',
              }
          : {
              ok: true,
              text: `Solvable. Par ${result.par}${result.ways > 1 ? `, ${result.ways > 99 ? 'many' : result.ways} best lines` : ', one best line'}.`,
            };

  return (
    <div className="carve">
      <div className="tools" role="toolbar" aria-label="Tile to place">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={`chip sm${tool === t.id ? ' on' : ''}`}
            onClick={() => setTool(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="stage carve-stage" onClick={onBoardClick}>
        <Board
          level={level}
          pos={level.start}
          mask={0}
          trail={[]}
          slideMs={0}
          face={1}
          mood="idle"
        />
      </div>
      <p className={`carve-status${status.ok ? ' ok' : ''}`}>{status.text}</p>
      <input
        className="title-input"
        placeholder="Name your floe (optional)"
        maxLength={60}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="actions">
        <button className="btn" onClick={onClose}>
          Back
        </button>
        <button
          className="btn primary"
          disabled={!status.ok || posting}
          onClick={() => void post()}
        >
          {posting ? 'Posting...' : 'Post my floe'}
        </button>
      </div>
      <p className="muted small center-text">
        Pick a tile, tap the ice. Cracked ice breaks once the seal slides off
        it; tap a current again to turn it. The solver checks every change. Your floe is
        posted from your account for everyone to play.
      </p>
    </div>
  );
};
