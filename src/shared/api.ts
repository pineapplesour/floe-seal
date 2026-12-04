import type { Level } from './floe';

export type PublicLevel = Omit<Level, 'par'> & { par: number };

export type Me = {
  solved: boolean;
  moves?: number;
  stars?: number;
  hinted?: boolean;
  streak: number;
  maxStreak: number;
  played: number;
  pars: number;
  commented?: boolean;
  flair?: boolean;
  subscribed?: boolean;
  route?: string;
};

export type Stats = {
  players: number;
  solvers: number;
  atPar: number;
  hist: Record<string, number>; // moves -> count
};

export type BoardRow = { user: string; moves: number; secs: number; hinted: boolean; route: string };

export type DayResponse = {
  day: string;
  no: number;
  today: string;
  isToday: boolean;
  level: PublicLevel;
  me: Me | null; // null when logged out
  username: string | null;
  stats: Stats;
  postId: string | null;
  subreddit: string;
  nextResetMs: number;
  kind: 'daily' | 'custom';
  author?: string;
  title?: string;
};

export type SolveRequest = { day: string; moves: string; secs: number; hinted: boolean; restarts: number };

export type SolveResponse = {
  ok: true;
  official: boolean; // first solve of the day counts
  moves: number;
  par: number;
  stars: number;
  me: Me;
  stats: Stats;
  heat: number[]; // per-cell visit counts from every recorded solve
  board: BoardRow[];
  rank: number | null;
  first: Record<string, number>;
};

export type ResultsResponse = {
  stats: Stats;
  heat: number[];
  board: BoardRow[];
  rank: number | null;
  first: Record<string, number>;
};

export type ArchiveEntry = { day: string; no: number; par: number; tier: number; solved: boolean; moves?: number; postId?: string };
export type ArchiveResponse = { days: ArchiveEntry[] };

export type ErrorResponse = { status: 'error'; message: string };

export type CustomEntry = { key: string; title: string; author: string; par: number; solvers: number; postId: string | null };
export type CustomsResponse = { floes: CustomEntry[] };
export type CarveRequest = { cells: string; start: number; den: number; fish: number[]; cracks?: number[]; title: string };
