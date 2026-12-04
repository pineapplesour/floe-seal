import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import type { MouseEvent as RMouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import type { DayResponse } from '../shared/api';
import { prettyDay, TIER_NAMES } from '../shared/floe';
import { Board } from './Board';
import { getJSON, starStr } from './net';

export const Splash = () => {
  const [d, setD] = useState<DayResponse | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    getJSON<DayResponse>('/api/day').then(setD, () => setErr(true));
  }, []);
  const play = (e: RMouseEvent) => requestExpandedMode(e.nativeEvent, 'game');
  const lv = d?.level;
  return (
    <div className="splash">
      <div className="splash-head">
        <span className="logo big">floe</span>
        <span className="sub">
          {d ? (d.kind === 'custom' ? `"${d.title}" · a floe by u/${d.author}` : `#${d.no} · ${prettyDay(d.day)}`) : 'the daily ice puzzle'}
        </span>
      </div>
      <div className="splash-board" onClick={play} role="button" aria-label="Play today's floe">
        {lv ? (
          <Board level={lv} pos={lv.start} mask={0} trail={[]} slideMs={0} face={1} mood="idle" small />
        ) : (
          <div className="loader" />
        )}
      </div>
      {d && lv && (
        <div className="splash-meta">
          {d.kind === 'daily' && (
            <span>
              <b>{TIER_NAMES[lv.tier]}</b> ice
            </span>
          )}
          <span>
            par <b>{lv.par}</b>
          </span>
          <span>
            <b>{lv.fish.length}</b> fish
          </span>
          <span>
            <b>{d.stats.solvers}</b> solved
          </span>
        </div>
      )}
      <p className="splash-rule">Slide the seal. Catch every fish. Rest in the den.</p>
      {err && <p className="muted small">Could not load today&apos;s ice.</p>}
      <button className="btn primary wide" onClick={play}>
        {d?.me?.solved
          ? `Solved in ${d.me.moves} ${starStr(d.me.stars ?? 1)} · see the tracks`
          : d?.kind === 'custom'
            ? 'Play this floe'
            : 'Play today'}
      </button>
      {d?.me && d.me.played > 0 && (
        <p className="splash-me">
          {d.me.streak > 0 ? (
            <>
              <b>{d.me.streak}-day streak</b> ·{' '}
            </>
          ) : null}
          {d.me.played} floe{d.me.played === 1 ? '' : 's'} solved · {d.me.pars} at par
        </p>
      )}
      <span className="splash-by">{d?.kind === 'custom' ? 'carved with Floe, the daily ice puzzle' : 'a daily puzzle by u/hbinpark_dev'}</span>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
