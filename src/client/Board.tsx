import { memo } from 'react';
import type { Dir, Level } from '../shared/floe';

const T = 100; // tile size in svg units

// tiny deterministic noise so the ice does not look tiled
const n01 = (i: number, s = 1) => {
  const x = Math.sin(i * 12.9898 * s + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const bitCount = (n: number) => {
  let c = 0;
  for (let m = n; m; m >>= 1) c += m & 1;
  return c;
};

const xy = (lv: Level, i: number) => [(i % lv.w) * T, Math.floor(i / lv.w) * T] as const;

const Rock = ({ x, y, i }: { x: number; y: number; i: number }) => {
  const j = (k: number) => (n01(i, k) - 0.5) * 10;
  const p = `M${x + 14 + j(1)},${y + 78} L${x + 8 + j(2)},${y + 46} L${x + 26 + j(3)},${y + 18} L${x + 58 + j(4)},${y + 12} L${x + 86 + j(5)},${y + 34} L${x + 92 + j(6)},${y + 70} L${x + 72},${y + 88} L${x + 32},${y + 90} Z`;
  return (
    <g>
      <ellipse cx={x + 52} cy={y + 88} rx={40} ry={8} fill="#0b2a45" opacity={0.18} />
      <path d={p} fill="#5d6f80" stroke="#3f4e5c" strokeWidth={3} strokeLinejoin="round" />
      <path d={`M${x + 58 + j(4)},${y + 14} L${x + 86 + j(5)},${y + 36} L${x + 90 + j(6)},${y + 68} L${x + 70},${y + 84} Z`} fill="#4a5a69" opacity={0.7} />
      <path
        d={`M${x + 14 + j(2)},${y + 44} Q${x + 30},${y + 14} ${x + 58 + j(4)},${y + 14} Q${x + 80},${y + 22} ${x + 86 + j(5)},${y + 36} Q${x + 66},${y + 30} ${x + 52},${y + 38} Q${x + 34},${y + 30} ${x + 14 + j(2)},${y + 44} Z`}
        fill="#f7fbff"
      />
    </g>
  );
};

const Snow = ({ x, y }: { x: number; y: number }) => (
  <g>
    <ellipse cx={x + 50} cy={y + 70} rx={44} ry={20} fill="#b9d6ea" />
    <path d={`M${x + 8},${y + 70} Q${x + 14},${y + 34} ${x + 40},${y + 38} Q${x + 52},${y + 20} ${x + 70},${y + 36} Q${x + 92},${y + 40} ${x + 92},${y + 70} Z`} fill="#ffffff" />
    <path d={`M${x + 26},${y + 52} Q${x + 34},${y + 44} ${x + 44},${y + 48}`} stroke="#d4e7f4" strokeWidth={4} fill="none" strokeLinecap="round" />
    <circle cx={x + 72} cy={y + 46} r={3} fill="#d4e7f4" />
  </g>
);

// cracked ice: still holds, but it will give way once the seal slides off
const Crack = ({ x, y }: { x: number; y: number }) => (
  <g className="crack">
    <rect x={x + 3} y={y + 3} width={T - 6} height={T - 6} rx={14} fill="#cfe3f2" />
    <path
      d={`M${x + 50},${y + 50} L${x + 22},${y + 30} L${x + 14},${y + 12} M${x + 50},${y + 50} L${x + 80},${y + 36} L${x + 90},${y + 20} M${x + 50},${y + 50} L${x + 44},${y + 80} L${x + 30},${y + 90} M${x + 50},${y + 50} L${x + 76},${y + 74} L${x + 88},${y + 88} M${x + 22},${y + 30} L${x + 34},${y + 20} M${x + 44},${y + 80} L${x + 58},${y + 88}`}
      stroke="#6f9cc0"
      strokeWidth={4}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </g>
);

// a current: slide onto it and it turns you its way
const ROT: Record<string, number> = { '>': 0, v: 90, '<': 180, '^': -90 };
const Current = ({ x, y, rot }: { x: number; y: number; rot: number }) => (
  <g className="current">
    <rect x={x + 3} y={y + 3} width={T - 6} height={T - 6} rx={14} fill="#bfe9ef" stroke="#3fb6c9" strokeWidth={4} />
    <g transform={`rotate(${rot} ${x + 50} ${y + 50})`}>
      <g className="flow">
        <path d={`M${x + 22},${y + 32} L${x + 40},${y + 50} L${x + 22},${y + 68}`} stroke="#1b8aa0" strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d={`M${x + 50},${y + 32} L${x + 68},${y + 50} L${x + 50},${y + 68}`} stroke="#1b8aa0" strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.6} />
      </g>
    </g>
  </g>
);

// broken ice: open water that blocks like a rock
const Water = ({ x, y }: { x: number; y: number }) => (
  <g className="water">
    <path
      d={`M${x + 10},${y + 30} L${x + 30},${y + 8} L${x + 66},${y + 12} L${x + 92},${y + 34} L${x + 88},${y + 72} L${x + 64},${y + 92} L${x + 28},${y + 88} L${x + 8},${y + 64} Z`}
      fill="#14456e"
      stroke="#ffffff"
      strokeWidth={4}
      strokeLinejoin="round"
    />
    <path d={`M${x + 28},${y + 46} q10,-8 20,0 t20,0`} stroke="#5f9fd0" strokeWidth={4} fill="none" strokeLinecap="round" />
    <path d={`M${x + 36},${y + 64} q8,-6 16,0`} stroke="#3f7fb3" strokeWidth={3} fill="none" strokeLinecap="round" />
  </g>
);

const Burst = ({ x, y }: { x: number; y: number }) => (
  <g className="burst">
    {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
      <circle key={k} cx={x + 50 + Math.cos((k * Math.PI) / 4) * 30} cy={y + 50 + Math.sin((k * Math.PI) / 4) * 30} r={k % 2 ? 4 : 6} fill={k % 2 ? '#ffd36b' : '#ff7a3d'} />
    ))}
  </g>
);

const Fish = ({ x, y, got, i }: { x: number; y: number; got: boolean; i: number }) => (
  <g className={got ? 'fish got' : 'fish'} style={{ transformOrigin: `${x + 50}px ${y + 50}px`, animationDelay: `${(i % 3) * 0.4}s` }}>
    <ellipse cx={x + 50} cy={y + 78} rx={22} ry={5} fill="#0b2a45" opacity={0.12} />
    <path d={`M${x + 70},${y + 50} L${x + 88},${y + 36} L${x + 86},${y + 64} Z`} fill="#e5562a" />
    <ellipse cx={x + 46} cy={y + 50} rx={28} ry={16} fill="#ff7a3d" />
    <path d={`M${x + 34},${y + 38} Q${x + 46},${y + 30} ${x + 56},${y + 36}`} fill="#e5562a" />
    <circle cx={x + 30} cy={y + 46} r={4} fill="#1b2633" />
    <path d={`M${x + 42},${y + 44} q6,6 0,12`} stroke="#ffb48f" strokeWidth={3} fill="none" strokeLinecap="round" />
  </g>
);

const Den = ({ x, y, open, left }: { x: number; y: number; open: boolean; left: number }) => (
  <g className={open ? 'den open' : 'den'}>
    {open && <circle className="den-glow" cx={x + 50} cy={y + 56} r={44} fill="#ffd36b" />}
    <path d={`M${x + 6},${y + 86} Q${x + 6},${y + 14} ${x + 50},${y + 12} Q${x + 94},${y + 14} ${x + 94},${y + 86} Z`} fill="#ffffff" stroke="#b9d6ea" strokeWidth={3} />
    <path d={`M${x + 28},${y + 86} Q${x + 28},${y + 44} ${x + 50},${y + 42} Q${x + 72},${y + 44} ${x + 72},${y + 86} Z`} fill={open ? '#3b2a12' : '#1c3550'} />
    {open && <path d={`M${x + 34},${y + 86} Q${x + 36},${y + 56} ${x + 50},${y + 54} Q${x + 64},${y + 56} ${x + 66},${y + 86} Z`} fill="#ffb648" opacity={0.55} />}
    {!open && (
      <g>
        <path d={`M${x + 26},${y + 88} Q${x + 24},${y + 50} ${x + 50},${y + 46} Q${x + 76},${y + 50} ${x + 74},${y + 88} Z`} fill="#f4f9fd" stroke="#b9d6ea" strokeWidth={3} />
        <circle cx={x + 50} cy={y + 68} r={15} fill="#ff7a3d" stroke="#fff" strokeWidth={3} />
        <text x={x + 50} y={y + 75} textAnchor="middle" fontSize={20} fontWeight={900} fill="#1a0f07">
          {left}
        </text>
      </g>
    )}
    <path d={`M${x + 18},${y + 40} Q${x + 50},${y + 24} ${x + 82},${y + 40}`} stroke="#d4e7f4" strokeWidth={3} fill="none" />
  </g>
);

export const Seal = ({ face, mood }: { face: 1 | -1; mood: 'idle' | 'slide' | 'happy' }) => (
  <g transform={`scale(${face},1)`}>
    <ellipse cx={0} cy={34} rx={34} ry={7} fill="#0b2a45" opacity={0.16} />
    <path d="M-34,14 Q-40,-8 -20,-22 Q0,-34 22,-20 Q38,-8 34,14 Q30,30 0,30 Q-30,30 -34,14 Z" fill="#eef3f7" stroke="#9fb2c2" strokeWidth={3} />
    <path d="M-30,20 Q-44,22 -46,12 Q-38,10 -30,14 Z" fill="#cbd7e1" stroke="#9fb2c2" strokeWidth={2.5} />
    <path d="M14,24 Q22,36 30,30 Q28,22 20,20 Z" fill="#cbd7e1" stroke="#9fb2c2" strokeWidth={2.5} />
    <circle cx={-14} cy={-4} r={4} fill="#c3d0db" />
    <circle cx={-22} cy={6} r={3} fill="#c3d0db" />
    {mood === 'happy' ? (
      <>
        <path d="M2,-10 q5,-6 10,0" stroke="#1b2633" strokeWidth={3.5} fill="none" strokeLinecap="round" />
        <path d="M18,-10 q5,-6 10,0" stroke="#1b2633" strokeWidth={3.5} fill="none" strokeLinecap="round" />
      </>
    ) : (
      <>
        <circle cx={8} cy={-9} r={5.5} fill="#1b2633" />
        <circle cx={24} cy={-9} r={5.5} fill="#1b2633" />
        <circle cx={9.5} cy={-11} r={1.8} fill="#fff" />
        <circle cx={25.5} cy={-11} r={1.8} fill="#fff" />
      </>
    )}
    <ellipse cx={18} cy={0} rx={5} ry={3.5} fill="#3a2f2f" />
    <path d="M10,4 l-12,2 M10,6 l-11,6 M26,4 l12,2 M26,6 l11,6" stroke="#8a9aa8" strokeWidth={1.6} strokeLinecap="round" />
    {mood === 'slide' && <path d="M-40,-2 l-14,0 M-40,8 l-18,0 M-38,18 l-12,0" stroke="#ffffff" strokeWidth={3} strokeLinecap="round" opacity={0.9} />}
  </g>
);

export type BoardProps = {
  level: Level;
  pos: number;
  mask: number;
  trail: number[];
  slideMs: number;
  face: 1 | -1;
  mood: 'idle' | 'slide' | 'happy';
  heat?: number[] | null;
  hint?: Dir | null;
  ghosts?: boolean;
  small?: boolean;
  route?: number[] | null;
  stops?: number[] | null; // where each move of the route ends (step numbers)
  ghost?: { pos: number; ms: number; face: 1 | -1 } | null;
  quietMask?: number; // fish caught before this view, no burst
  hideSeal?: boolean;
  tucked?: boolean; // the seal has gone inside the den
};

const ARROW: Record<Dir, string> = {
  U: 'M0,-58 l-12,14 h24 Z',
  D: 'M0,58 l-12,-14 h24 Z',
  L: 'M-58,0 l14,-12 v24 Z',
  R: 'M58,0 l-14,-12 v24 Z',
};

const BoardInner = ({ level: lv, pos, mask, trail, slideMs, face, mood, heat, hint, ghosts, small, route, stops, ghost, quietMask = 0, hideSeal, tucked }: BoardProps) => {
  const W = lv.w * T;
  const H = lv.h * T;
  const [px, py] = xy(lv, pos);
  const full = (1 << lv.fish.length) - 1;
  const maxHeat = heat ? Math.max(1, ...heat) : 1;
  const pts = trail.map((i) => {
    const [x, y] = xy(lv, i);
    return `${x + 50},${y + 56}`;
  });
  return (
    <svg className={small ? 'board small' : 'board'} viewBox={`-24 -24 ${W + 48} ${H + 48}`} role="img" aria-label="Ice puzzle board">
      <defs>
        <linearGradient id="ice" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eaf6ff" />
          <stop offset="1" stopColor="#cfe6f7" />
        </linearGradient>
      </defs>
      {/* the floe itself, a slab of ice floating on dark water */}
      <rect x={-16} y={-10} width={W + 32} height={H + 30} rx={34} fill="#9cc6e3" />
      <rect x={-16} y={-16} width={W + 32} height={H + 28} rx={34} fill="url(#ice)" stroke="#ffffff" strokeWidth={4} />
      {Array.from({ length: lv.w * lv.h }, (_, i) => {
        const [x, y] = xy(lv, i);
        const v = n01(i);
        return (
          <g key={`t${i}`}>
            <rect x={x + 3} y={y + 3} width={T - 6} height={T - 6} rx={14} fill={v > 0.5 ? '#e3f1fb' : '#dbecf8'} />
            {v > 0.8 && !small && <circle cx={x + 30} cy={y + 30} r={5} fill="#ffffff" opacity={0.7} />}
          </g>
        );
      })}
      {heat &&
        heat.map((c, i) =>
          c / maxHeat >= 0.2 ? (
            <circle key={`h${i}`} cx={xy(lv, i)[0] + 50} cy={xy(lv, i)[1] + 50} r={14 + 26 * (c / maxHeat)} fill="#ff7a3d" opacity={0.12 + 0.3 * (c / maxHeat)} />
          ) : null
        )}
      {(lv.cracks ?? []).map((c, ci) => {
        const [x, y] = xy(lv, c);
        return mask & (1 << (lv.fish.length + ci)) ? <Water key={`w${c}`} x={x} y={y} /> : <Crack key={`c${c}`} x={x} y={y} />;
      })}
      {pts.length > 1 && <polyline className="trail" points={pts.join(' ')} fill="none" stroke="#7fb3d9" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 14" />}
      {[...lv.cells].map((c, i) => {
        const [x, y] = xy(lv, i);
        if (c === '#') return <Rock key={`r${i}`} x={x} y={y} i={i} />;
        if (c === 'o') return <Snow key={`s${i}`} x={x} y={y} />;
        if (c && ROT[c] !== undefined) return <Current key={`u${i}`} x={x} y={y} rot={ROT[c]!} />;
        return null;
      })}
      <Den x={xy(lv, lv.den)[0]} y={xy(lv, lv.den)[1]} open={(mask & full) === full} left={lv.fish.length - bitCount(mask & full)} />
      {lv.fish.map((f, i) => (
        <Fish key={`f${i}`} x={xy(lv, f)[0]} y={xy(lv, f)[1]} got={!!(mask & (1 << i))} i={i} />
      ))}
      {!small &&
        lv.fish.map((f, i) => (mask & (1 << i) && !(quietMask & (1 << i)) ? <Burst key={`b${i}`} x={xy(lv, f)[0]} y={xy(lv, f)[1]} /> : null))}
      {route && route.length > 1 && (
        <g className="route" key={route.join(",")} style={{ opacity: ghost ? 0.3 : 1, transition: "opacity .3s" }}>
          {route.slice(1).map((c, i) => {
            // light at the start, deep blue at the end
            const t = i / Math.max(1, route.length - 2);
            const a = xy(lv, route[i]!);
            const b = xy(lv, c);
            return (
              <line
                key={`rl${i}`}
                x1={a[0] + 50}
                y1={a[1] + 56}
                x2={b[0] + 50}
                y2={b[1] + 56}
                stroke={`hsl(${205 + 10 * t}, ${55 + 15 * t}%, ${70 - 38 * t}%)`}
                strokeWidth={9}
                strokeLinecap="round"
                pathLength={1}
                className="seg"
                style={{ animationDelay: `${i * 55}ms` }}
              />
            );
          })}
          {!small &&
            (stops ?? []).map((c, i) => {
              const [x, y] = xy(lv, c);
              const t = i / Math.max(1, (stops?.length ?? 1) - 1);
              return (
                <g key={`st${i}`} className="stop" style={{ animationDelay: `${((route.length - 1) * 55 * (i + 1)) / (stops?.length ?? 1)}ms` }}>
                  <circle cx={x + 50} cy={y + 56} r={21} fill={`hsl(${205 + 10 * t}, ${55 + 15 * t}%, ${62 - 34 * t}%)`} stroke="#fff" strokeWidth={3} />
                  <text x={x + 50} y={y + 65} textAnchor="middle" fontSize={25} fontWeight={900} fill="#fff">
                    {i + 1}
                  </text>
                </g>
              );
            })}
        </g>
      )}
      {ghost && (
        <g className="seal ghost" style={{ transform: `translate(${xy(lv, ghost.pos)[0] + 50}px, ${xy(lv, ghost.pos)[1] + 52}px)`, transitionDuration: `${ghost.ms}ms` }}>
          <Seal face={ghost.face} mood="slide" />
        </g>
      )}
      <g className="seal" style={{ transform: `translate(${px + 50}px, ${py + 52}px)`, transitionDuration: `${slideMs}ms`, opacity: hideSeal ? 0 : 1 }}>
        <g className={tucked ? 'tuck' : undefined}>
          <g className={mood === 'happy' ? 'seal-body hop' : 'seal-body'}>
            <Seal face={face} mood={mood} />
          </g>
        </g>
        {ghosts && (
          <g className="ghosts">
            {(['U', 'D', 'L', 'R'] as Dir[]).map((d) => (
              <path key={d} d={ARROW[d]} fill="#1d4e89" opacity={0.55} />
            ))}
          </g>
        )}
        {hint && <path className="hint" d={ARROW[hint]} fill="#ff7a3d" stroke="#fff" strokeWidth={3} />}
      </g>
    </svg>
  );
};

export const Board = memo(BoardInner);
